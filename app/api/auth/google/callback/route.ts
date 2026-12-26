import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { exchangeCode, profileFrom, saveGrant } from "@/lib/google/oauth";
import { setSession } from "@/lib/session";
import { workspaceFor } from "@/lib/workspace/store";
import { roleForEmail } from "@/lib/accounts/admin";
import { safeRecord } from "@/lib/activity";
import { publicUrl } from "@/lib/public-url";
import { sendOnboardingEmail } from "@/lib/email/onboarding";
import { workspaceByOwner } from "@/lib/workspace/store";

const STATE_COOKIE = "ai_flow_oauth_state";

function back(request: Request, path: string, reason?: string) {
  const target = publicUrl(path, request);
  if (reason) target.searchParams.set("reason", reason);
  return NextResponse.redirect(target);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const store = await cookies();
  const expected = store.get(STATE_COOKIE)?.value;
  store.delete(STATE_COOKIE);

  if (url.searchParams.get("error")) return back(request, "/login", "google-denied");

  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  if (!code || !state || !expected || state !== expected) {
    return back(request, "/login", "google-state");
  }

  const returnTo = state.split("|")[1] || "/dashboard";

  let stage = "exchange";
  try {
    const tokens = await exchangeCode(code);
    stage = "profile";
    const profile = await profileFrom(tokens.access_token);

    // Only the first consent returns a refresh token. Without one the calendar
    // cannot be written to later, so the user has to be sent back through.
    if (tokens.refresh_token) {
      stage = "grant";
      await saveGrant(profile.email, tokens.refresh_token);
    }

    // first sign in creates this customer's own workspace; platform admin always keeps admin role
    stage = "workspace";
    const existedBefore = Boolean(await workspaceByOwner(profile.email));
    const workspace = await workspaceFor(profile.email);
    stage = "session";
    const role = roleForEmail(profile.email);
    await setSession({ email: profile.email, role, companyId: workspace.companyId });

    if (!existedBefore) {
      void sendOnboardingEmail({
        to: profile.email,
        companyId: workspace.companyId,
        origin: publicUrl("/", request).origin,
      });
    }

    safeRecord({
      companyId: workspace.companyId,
      kind: "auth.google",
      level: "success",
      title: `Signed in as ${profile.email}`,
      detail: tokens.refresh_token ? "Google account and calendar connected" : "Signed in with Google",
    });

    return NextResponse.redirect(publicUrl(returnTo, request));
  } catch (err) {
    console.error("[auth/google/callback] failed at stage:", stage, err instanceof Error ? err.message : String(err));
    return back(request, "/login", `google-${stage}`);
  }
}
