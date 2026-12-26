import { dataFile } from "@/lib/data-dir";
import { readJson, writeJson, withFileLock } from "@/lib/json-store";

export type Workspace = {
  companyId: string;
  ownerEmail: string;
  name: string;
  createdAt: string;
};

const FILE = dataFile("workspaces.json");

const readAll = () => readJson<Record<string, Workspace>>(FILE, {});

const CONSUMER_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.co.il",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "mail.ru",
  "inbox.ru",
  "list.ru",
  "bk.ru",
  "yandex.ru",
  "yandex.com",
  "proton.me",
  "protonmail.com",
  "aol.com",
  "gmx.com",
  "walla.co.il",
  "ukr.net",
  "rambler.ru",
]);

/** Stable, readable, and safe to paste into a widget snippet. */
function slugFor(email: string, existing: Record<string, Workspace>) {
  const [rawLocal = "", rawDomain = ""] = email.trim().toLowerCase().split("@");
  const isConsumer = !rawDomain || CONSUMER_EMAIL_DOMAINS.has(rawDomain);
  const rawBase = isConsumer ? rawLocal : rawDomain.split(".")[0] || rawLocal;
  const clean = normalizeCompanySlug(rawBase).slice(0, 32) || "workspace";
  if (clean.length >= 2 && !RESERVED_IDS.has(clean) && !existing[clean]) {
    return clean;
  }
  return `${clean.slice(0, 24)}-${crypto.randomUUID().slice(0, 6)}`;
}

/**
 * Every account that signs in gets its own workspace on first sight, so leads,
 * bookings and the widget snippet are never shared between customers.
 */
export async function workspaceFor(email: string): Promise<Workspace> {
  const all = await readAll();
  const existing = Object.values(all).find((workspace) => workspace.ownerEmail === email);
  if (existing) return existing;

  const workspace: Workspace = {
    companyId: slugFor(email, all),
    ownerEmail: email,
    name: email.split("@")[0],
    createdAt: new Date().toISOString(),
  };
  all[workspace.companyId] = workspace;
  await writeJson(FILE, all);
  return workspace;
}

/**
 * The workspace that owns aiflow.forum itself.
 *
 * Leads from our own landing page and demo form used to be filed under a
 * literal "preview", which no account owns — so they were invisible to the one
 * person who needed to see them. They belong to whoever runs the platform,
 * which is the first account created.
 */
export async function houseCompanyId() {
  const all = Object.values(await readAll());
  if (!all.length) return "preview";
  const oldest = all.sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
  return oldest.companyId;
}

export async function workspaceById(companyId: string) {
  return (await readAll())[companyId] ?? null;
}

export async function workspaceByOwner(email: string) {
  const clean = email.trim().toLowerCase();
  return Object.values(await readAll()).find((w) => w.ownerEmail.toLowerCase() === clean) ?? null;
}

const RESERVED_IDS = new Set([
  "preview",
  "admin",
  "api",
  "login",
  "billing",
  "install",
  "settings",
  "dashboard",
  "calendar",
  "embed",
  "widget",
  "demo",
  "system",
]);

const CYRILLIC_MAP: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z",
  и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r",
  с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "shch",
  ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
  і: "i", ї: "yi", є: "ye", ґ: "g",
};

/** Turns a business name like "AI FLOW" or "Салон Красоты" into a clean URL-safe Company ID. */
export function normalizeCompanySlug(input: string): string {
  const transliterated = input
    .trim()
    .toLowerCase()
    .split("")
    .map((ch) => CYRILLIC_MAP[ch] ?? ch)
    .join("");
  return transliterated
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

async function migrateRecordStore(fileName: string, oldId: string, newId: string) {
  const file = dataFile(fileName);
  await withFileLock(file, async () => {
    const raw = await readJson<unknown>(file, null);
    if (raw === null) return;
    if (Array.isArray(raw)) {
      let changed = false;
      const next = raw.map((item) => {
        if (item && typeof item === "object" && (item as Record<string, unknown>).companyId === oldId) {
          changed = true;
          return { ...(item as Record<string, unknown>), companyId: newId };
        }
        return item;
      });
      if (changed) await writeJson(file, next);
    } else if (raw && typeof raw === "object") {
      const map = raw as Record<string, unknown>;
      let changed = false;
      const next: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(map)) {
        if (k === oldId) {
          const updated =
            v && typeof v === "object" && "companyId" in (v as Record<string, unknown>)
              ? { ...(v as Record<string, unknown>), companyId: newId }
              : v;
          next[newId] = updated;
          changed = true;
        } else if (k.startsWith(`${oldId}:`)) {
          const suffix = k.slice(oldId.length);
          const updated =
            v && typeof v === "object" && "companyId" in (v as Record<string, unknown>)
              ? { ...(v as Record<string, unknown>), companyId: newId }
              : v;
          next[`${newId}${suffix}`] = updated;
          changed = true;
        } else {
          next[k] = v;
        }
      }
      if (changed) await writeJson(file, next);
    }
  });
}

export async function renameWorkspace(
  ownerEmail: string,
  desiredName: string,
): Promise<{ ok: true; workspace: Workspace; previousId: string } | { ok: false; error: string; status: number }> {
  const cleanDisplay = desiredName.trim().slice(0, 80);
  const newId = normalizeCompanySlug(cleanDisplay);
  if (newId.length < 2) {
    return {
      ok: false,
      error: "Enter at least 2 letters or numbers (for example: ai-flow or bella-salon).",
      status: 422,
    };
  }
  if (RESERVED_IDS.has(newId)) {
    return { ok: false, error: `"${newId}" is reserved. Please pick your business name.`, status: 422 };
  }

  const all = await readAll();
  const current = Object.values(all).find((w) => w.ownerEmail === ownerEmail);
  if (!current) {
    return { ok: false, error: "Workspace not found. Please sign in again.", status: 404 };
  }
  if (current.companyId === newId) {
    const updated = { ...current, name: cleanDisplay || current.name };
    all[newId] = updated;
    await writeJson(FILE, all);
    return { ok: true, workspace: updated, previousId: current.companyId };
  }
  if (all[newId] && all[newId].ownerEmail !== ownerEmail) {
    return { ok: false, error: `Company ID "${newId}" is already taken. Try adding your city or brand suffix.`, status: 409 };
  }

  const oldId = current.companyId;
  const updated: Workspace = {
    ...current,
    companyId: newId,
    name: cleanDisplay || current.name,
  };
  delete all[oldId];
  all[newId] = updated;
  await writeJson(FILE, all);

  // Keep every existing store linked seamlessly under the renamed Company ID.
  await Promise.all(
    [
      "settings.json",
      "bookings.json",
      "leads.json",
      "conversations.json",
      "activity.json",
      "connections.json",
      "content.json",
      "subscriptions.json",
      "usage.json",
      "widget-installs.json",
      "sequence.json",
      "calls.json",
    ].map((file) => migrateRecordStore(file, oldId, newId)),
  );

  return { ok: true, workspace: updated, previousId: oldId };
}
