import { NextResponse } from "next/server";
import { getSession, setSession } from "@/lib/session";
import { renameWorkspace } from "@/lib/workspace/store";
import { getSettings, saveSettings } from "@/lib/settings/store";
import { safeRecord } from "@/lib/activity";

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Sign in first to customize your Company ID." }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as { name?: unknown };
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!name) {
    return NextResponse.json({ error: "Enter your business name or desired Company ID." }, { status: 422 });
  }

  const result = await renameWorkspace(session.email, name);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  // Refresh signed session cookie with the new companyId immediately.
  await setSession({
    email: session.email,
    role: session.role,
    companyId: result.workspace.companyId,
  });

  // Also save the display name as companyName in Settings if not yet customized.
  const currentSettings = await getSettings(result.workspace.companyId);
  if (!currentSettings.companyName || currentSettings.companyName === result.previousId) {
    await saveSettings({ ...currentSettings, companyName: result.workspace.name }).catch(() => {});
  }

  safeRecord({
    companyId: result.workspace.companyId,
    kind: "workspace.renamed",
    level: "success",
    title: `Company ID updated to ${result.workspace.companyId}`,
    detail: `Renamed from ${result.previousId}`,
  });

  return NextResponse.json({
    ok: true,
    companyId: result.workspace.companyId,
    name: result.workspace.name,
  });
}
