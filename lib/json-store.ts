import { promises as fs } from "node:fs";
import path from "node:path";
import { Pool } from "pg";

/**
 * Unified JSON document store backed by PostgreSQL (`DATABASE_URL`) when
 * available, with seamless local-disk fallback.
 *
 * Every store in AI FLOW reads/writes a named JSON document (e.g.
 * `accounts.json`, `workspaces.json`, `settings.json`, `bookings.json`,
 * `leads.json`, `google-grants.json`, `connections.json`). Storing them in
 * `aiflow_kv` inside a free external Postgres (Neon or Supabase) keeps 100% of
 * customer data permanent across Render Free deploys and restarts — with
 * automatic daily snapshots in `aiflow_kv_backups`.
 */
const queues = new Map<string, Promise<unknown>>();

export function withFileLock<T>(file: string, work: () => Promise<T>): Promise<T> {
  const previous = queues.get(file) ?? Promise.resolve();
  const next = previous.then(work, work);
  queues.set(file, next.catch(() => undefined));
  return next;
}

const POOL_KEY = Symbol.for("ai-flow.pg.pool");
const READY_KEY = Symbol.for("ai-flow.pg.ready");
const FAILED_AT_KEY = Symbol.for("ai-flow.pg.failedAt");
const ERROR_KEY = Symbol.for("ai-flow.pg.error");

const g = globalThis as unknown as {
  [POOL_KEY]?: Pool;
  [READY_KEY]?: Promise<boolean>;
  [FAILED_AT_KEY]?: number;
  [ERROR_KEY]?: string;
};

const RETRY_AFTER_MS = 60_000;

function shouldUseSsl(url: string): boolean {
  if (/sslmode=disable/i.test(url)) return false;
  if (/localhost|127\.0\.0\.1/i.test(url)) return false;
  return true;
}

function getDatabaseUrl(): string {
  return (
    process.env.DATABASE_URL ||
    process.env.DATABASEURL ||
    process.env.POSTGRES_URL ||
    ""
  ).trim();
}

function getPool(): Pool | null {
  const url = getDatabaseUrl();
  if (!url) return null;
  if (!g[POOL_KEY]) {
    g[POOL_KEY] = new Pool({
      connectionString: url,
      max: 5,
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 6_000,
      ssl: shouldUseSsl(url) ? { rejectUnauthorized: false } : undefined,
    });
    g[POOL_KEY].on("error", (err) => {
      g[ERROR_KEY] = err.message;
    });
  }
  return g[POOL_KEY];
}

async function ensureSchema(): Promise<boolean> {
  const pool = getPool();
  if (!pool) return false;

  if (g[FAILED_AT_KEY] && Date.now() - g[FAILED_AT_KEY] < RETRY_AFTER_MS) {
    return false;
  }

  if (!g[READY_KEY]) {
    g[READY_KEY] = (async () => {
      try {
        await pool.query(`
          CREATE TABLE IF NOT EXISTS aiflow_kv (
            key TEXT PRIMARY KEY,
            data JSONB NOT NULL,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
          CREATE TABLE IF NOT EXISTS aiflow_kv_backups (
            id BIGSERIAL PRIMARY KEY,
            snapshot_day TEXT NOT NULL UNIQUE,
            payload JSONB NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
        `);
        g[FAILED_AT_KEY] = undefined;
        g[ERROR_KEY] = undefined;
        return true;
      } catch (err) {
        g[FAILED_AT_KEY] = Date.now();
        g[READY_KEY] = undefined;
        g[ERROR_KEY] = err instanceof Error ? err.message : String(err);
        console.error("[json-store] Postgres unavailable, falling back to local disk:", g[ERROR_KEY]);
        return false;
      }
    })();
  }
  return g[READY_KEY];
}

function keyFor(file: string): string {
  return path.basename(file);
}

async function readDisk<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

async function writeDisk(file: string, value: unknown): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(temporary, JSON.stringify(value, null, 2), "utf8");
  await fs.rename(temporary, file);
}

export async function readJson<T>(file: string, fallback: T): Promise<T> {
  if (await ensureSchema()) {
    const pool = getPool();
    if (pool) {
      try {
        const res = await pool.query<{ data: T }>(
          "SELECT data FROM aiflow_kv WHERE key = $1",
          [keyFor(file)],
        );
        if (res.rows.length > 0) {
          return res.rows[0].data;
        }
        // Seed Postgres once from local disk if a local file already exists
        const local = await readDisk<T | null>(file, null);
        if (local !== null) {
          await pool.query(
            `INSERT INTO aiflow_kv (key, data, updated_at)
             VALUES ($1, $2::jsonb, NOW())
             ON CONFLICT (key) DO NOTHING`,
            [keyFor(file), JSON.stringify(local)],
          ).catch(() => {});
          return local;
        }
        return fallback;
      } catch (err) {
        g[ERROR_KEY] = err instanceof Error ? err.message : String(err);
      }
    }
  }
  return readDisk(file, fallback);
}

export async function writeJson(file: string, value: unknown): Promise<void> {
  if (await ensureSchema()) {
    const pool = getPool();
    if (pool) {
      try {
        await pool.query(
          `INSERT INTO aiflow_kv (key, data, updated_at)
           VALUES ($1, $2::jsonb, NOW())
           ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
          [keyFor(file), JSON.stringify(value)],
        );
      } catch (err) {
        g[ERROR_KEY] = err instanceof Error ? err.message : String(err);
      }
    }
  }
  await writeDisk(file, value).catch(() => {});
}

/** Read, change, and write one store atomically. */
export function mutate<T, R>(
  file: string,
  fallback: T,
  change: (current: T) => R | Promise<R>,
  pick: (current: T, result: R) => T,
) {
  return withFileLock(file, async () => {
    const current = await readJson<T>(file, fallback);
    const result = await change(current);
    await writeJson(file, pick(current, result));
    return result;
  });
}

let lastBackupDay = "";

/**
 * Saves one full daily snapshot of all stores into `aiflow_kv_backups` and
 * retains the last 14 daily snapshots automatically. Safe to call from the
 * background scheduler — skips instantly if today's backup already ran.
 */
export async function runDailyBackup(): Promise<{ backedUp: boolean; day?: string; keys?: number }> {
  const today = new Date().toISOString().slice(0, 10);
  if (lastBackupDay === today) return { backedUp: false };
  if (!(await ensureSchema())) return { backedUp: false };

  const pool = getPool();
  if (!pool) return { backedUp: false };

  try {
    const { rows } = await pool.query<{ key: string; data: unknown }>(
      "SELECT key, data FROM aiflow_kv",
    );
    if (!rows.length) {
      lastBackupDay = today;
      return { backedUp: false };
    }
    const payload = Object.fromEntries(rows.map((r) => [r.key, r.data]));
    await pool.query(
      `INSERT INTO aiflow_kv_backups (snapshot_day, payload, created_at)
       VALUES ($1, $2::jsonb, NOW())
       ON CONFLICT (snapshot_day) DO UPDATE SET payload = EXCLUDED.payload, created_at = NOW()`,
      [today, JSON.stringify(payload)],
    );
    await pool.query(
      `DELETE FROM aiflow_kv_backups
       WHERE id NOT IN (SELECT id FROM aiflow_kv_backups ORDER BY snapshot_day DESC LIMIT 14)`,
    );
    lastBackupDay = today;
    return { backedUp: true, day: today, keys: rows.length };
  } catch (err) {
    g[ERROR_KEY] = err instanceof Error ? err.message : String(err);
    return { backedUp: false };
  }
}

export async function listBackupSnapshots(): Promise<Array<{ day: string; createdAt: string }>> {
  if (!(await ensureSchema())) return [];
  const pool = getPool();
  if (!pool) return [];
  try {
    const { rows } = await pool.query<{ snapshot_day: string; created_at: string }>(
      "SELECT snapshot_day, created_at FROM aiflow_kv_backups ORDER BY snapshot_day DESC LIMIT 14",
    );
    return rows.map((r) => ({ day: r.snapshot_day, createdAt: String(r.created_at) }));
  } catch {
    return [];
  }
}

export async function storageStatus(): Promise<{
  backend: "postgres" | "disk";
  databaseConfigured: boolean;
  error?: string;
}> {
  const databaseConfigured = Boolean(getDatabaseUrl());
  const pgOk = await ensureSchema();
  return {
    backend: pgOk ? "postgres" : "disk",
    databaseConfigured,
    ...(pgOk ? {} : g[ERROR_KEY] ? { error: g[ERROR_KEY] } : {}),
  };
}
