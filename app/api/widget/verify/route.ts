import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { dataFile } from "@/lib/data-dir";
import { readJson } from "@/lib/json-store";

const FILE = dataFile("widget-installs.json");

export async function GET() {
  const session = await getSession();
  const companyId = session?.companyId;
  if (!companyId) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const all = await readJson<Record<string, { hosts: string[]; lastSeen: string }>>(FILE, {});
  const entry = all[companyId];
  return NextResponse.json({
    installed: Boolean(entry?.hosts?.length),
    hosts: entry?.hosts ?? [],
    lastSeen: entry?.lastSeen ?? null,
  });
}
