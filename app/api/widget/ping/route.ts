import { NextResponse } from "next/server";
import { dataFile } from "@/lib/data-dir";
import { readJson, withFileLock, writeJson } from "@/lib/json-store";
import { checkRateLimit } from "@/lib/rate-limit";

const FILE = dataFile("widget-installs.json");

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

type InstallMap = Record<string, { hosts: string[]; lastSeen: string }>;

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(request: Request) {
  const limit = checkRateLimit(request, "widget-ping", { limit: 60, windowMs: 60_000 });
  if (!limit.ok) {
    return NextResponse.json({ ok: false }, { status: 429, headers: CORS_HEADERS });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400, headers: CORS_HEADERS });
  }

  const data = body as { companyId?: unknown; host?: unknown };
  const companyId =
    typeof data?.companyId === "string"
      ? data.companyId.trim().replace(/[^A-Za-z0-9._-]/g, "").slice(0, 80)
      : "";
  const host =
    typeof data?.host === "string"
      ? data.host.trim().toLowerCase().replace(/[^a-z0-9.:-]/g, "").slice(0, 120)
      : "";

  if (!companyId || companyId === "preview" || companyId === "your-id" || !host) {
    return NextResponse.json({ ok: true, ignored: true }, { headers: CORS_HEADERS });
  }

  await withFileLock(FILE, async () => {
    const all = await readJson<InstallMap>(FILE, {});
    const existing = all[companyId] ?? { hosts: [], lastSeen: "" };
    const hosts = existing.hosts.includes(host)
      ? existing.hosts
      : [...existing.hosts.slice(-9), host];
    all[companyId] = { hosts, lastSeen: new Date().toISOString() };
    await writeJson(FILE, all);
  });

  return NextResponse.json({ ok: true }, { headers: CORS_HEADERS });
}
