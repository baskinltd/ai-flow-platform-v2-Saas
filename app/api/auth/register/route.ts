import { NextResponse } from "next/server";
import { setSession } from "@/lib/session";
import { createAccount } from "@/lib/accounts/store";
import { workspaceFor } from "@/lib/workspace/store";
import { safeRecord } from "@/lib/activity";
import { adoptPreviewRecords } from "@/lib/workspace/adopt";
import { checkRateLimit } from "@/lib/rate-limit";
import { sendOnboardingEmail } from "@/lib/email/onboarding";
import { publicUrl } from "@/lib/public-url";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  const limit = checkRateLimit(request, "auth-register", { limit: 10, windowMs: 15 * 60_000 });
  if (!limit.ok) {
    return NextResponse.json(
      { message: "Too many registration attempts. Please try again shortly." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Invalid request." }, { status: 400 });
  }

  const data = body as Record<string, unknown>;
  const email = typeof data?.email === "string" ? data.email.trim().toLowerCase().slice(0, 254) : "";
  const password = typeof data?.password === "string" ? data.password.slice(0, 256) : "";

  if (!emailPattern.test(email)) {
    return NextResponse.json({ message: "That does not look like an email address." }, { status: 422 });
  }
  if (password.length < 8) {
    return NextResponse.json({ message: "Use at least 8 characters." }, { status: 422 });
  }

  const account = await createAccount(email, password);
  if (!account) {
    return NextResponse.json({ message: "There is already an account with that email. Sign in instead." }, { status: 409 });
  }

  const workspace = await workspaceFor(account.email);
  try {
    await setSession({ email: account.email, role: account.role, companyId: workspace.companyId });
  } catch {
    return NextResponse.json({ message: "Secure session is not configured." }, { status: 503 });
  }

  // the platform owner inherits everything the site collected before accounts
  const adopted = account.role === "admin" ? await adoptPreviewRecords(workspace.companyId) : 0;
  if (adopted) {
    safeRecord({
      companyId: workspace.companyId,
      kind: "account.adopted",
      level: "success",
      title: `Recovered ${adopted} records collected before sign-up`,
      detail: "Leads, conversations and activity from the site are now in this workspace.",
    });
  }

  safeRecord({
    companyId: workspace.companyId,
    kind: "account.created",
    level: "success",
    title: "Workspace created",
    detail: account.email,
  });

  // Automatically email widget install + Stripe + Google Calendar setup guide
  void sendOnboardingEmail({
    to: account.email,
    companyId: workspace.companyId,
    origin: publicUrl("/", request).origin,
  });

  return NextResponse.json({ ok: true, role: account.role, companyId: workspace.companyId, adopted });
}
