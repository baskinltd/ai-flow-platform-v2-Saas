import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { getSettings } from "@/lib/settings/store";
import { listLeads } from "@/lib/leads/store";
import { listBookings } from "@/lib/booking/store";
import { listPosts } from "@/lib/content/store";
import { listBackupSnapshots, runDailyBackup, storageStatus } from "@/lib/json-store";
import { isPlatformAdmin } from "@/lib/accounts/admin";

/**
 * Per-workspace CRM backup export + storage/snapshot status.
 * Every customer can download ONLY their own isolated sub-account data
 * (settings, leads, bookings, content). Platform admin also sees Postgres
 * daily snapshot history and can trigger an immediate snapshot via POST.
 */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session?.companyId) {
    return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  }

  const companyId = session.companyId;
  const [settings, leads, bookings, posts, storage] = await Promise.all([
    getSettings(companyId),
    listLeads(companyId),
    listBookings(companyId),
    listPosts(companyId),
    storageStatus(),
  ]);

  const admin = isPlatformAdmin(session.email);
  const snapshots = admin ? await listBackupSnapshots() : undefined;

  const payload = {
    exportedAt: new Date().toISOString(),
    companyId,
    ownerEmail: session.email,
    role: admin ? "admin" : session.role,
    storage: {
      backend: storage.backend,
      databaseConfigured: storage.databaseConfigured,
      ...(admin && storage.error ? { error: storage.error } : {}),
    },
    ...(snapshots ? { dailySnapshots: snapshots } : {}),
    data: {
      settings,
      leads,
      bookings,
      posts,
    },
  };

  const url = new URL(request.url);
  if (url.searchParams.get("download") === "1") {
    const filename = `aiflow-backup-${companyId}-${new Date().toISOString().slice(0, 10)}.json`;
    return new NextResponse(JSON.stringify(payload, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  }

  return NextResponse.json(payload);
}

export async function POST() {
  const session = await getSession();
  if (!session || !isPlatformAdmin(session.email)) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }
  const result = await runDailyBackup();
  const storage = await storageStatus();
  return NextResponse.json({ ok: true, result, storage });
}
