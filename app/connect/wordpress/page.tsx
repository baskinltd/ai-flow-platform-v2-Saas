import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";

export const metadata: Metadata = {
  title: "Connect WordPress | AI FLOW",
  robots: { index: false, follow: false },
};

function safeWpReturnUrl(raw: string | undefined): URL | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    if (!parsed.pathname.endsWith("/wp-admin/options-general.php")) return null;
    return parsed;
  } catch {
    return null;
  }
}

export default async function ConnectWordPressPage({
  searchParams,
}: {
  searchParams: Promise<{ return_url?: string; nonce?: string; site?: string }>;
}) {
  const params = await searchParams;
  const returnUrl = safeWpReturnUrl(params.return_url);
  const nonce = (params.nonce || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
  const site = (params.site || returnUrl?.host || "your WordPress site").slice(0, 100);

  const session = await getSession();
  if (!session) {
    const self = new URLSearchParams();
    if (params.return_url) self.set("return_url", params.return_url);
    if (nonce) self.set("nonce", nonce);
    if (params.site) self.set("site", params.site);
    redirect(`/login?returnTo=${encodeURIComponent(`/connect/wordpress?${self.toString()}`)}`);
  }

  const companyId = session.companyId || "preview";
  let targetHref: string | null = null;
  if (returnUrl) {
    const out = new URL(returnUrl.toString());
    out.searchParams.set("page", "ai-flow-widget");
    out.searchParams.set("ai_flow_connect", "1");
    out.searchParams.set("ai_flow_company_id", companyId);
    if (nonce) out.searchParams.set("ai_flow_nonce", nonce);
    targetHref = out.toString();
  }

  return (
    <main
      style={{
        minHeight: "100dvh",
        display: "grid",
        placeItems: "center",
        padding: "24px",
        background: "#07110e",
        color: "#eef6f3",
        fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
      }}
    >
      <section
        style={{
          width: "min(480px, 100%)",
          padding: "28px",
          borderRadius: "18px",
          border: "1px solid rgba(255,255,255,0.12)",
          background: "#0d1a16",
          boxShadow: "0 24px 64px rgba(0,0,0,0.45)",
        }}
      >
        <p style={{ margin: "0 0 8px", fontSize: "13px", color: "#3ecfb2", fontWeight: 600 }}>
          AI FLOW · WordPress 1-Click Connect
        </p>
        <h1 style={{ margin: "0 0 12px", fontSize: "24px", lineHeight: 1.25 }}>
          Connect {site}
        </h1>
        <p style={{ margin: "0 0 20px", fontSize: "15px", lineHeight: 1.55, color: "rgba(238,246,243,0.78)" }}>
          Signed in as <b>{session.email}</b>. Your WordPress plugin will automatically link to workspace{" "}
          <code style={{ padding: "2px 6px", borderRadius: "6px", background: "rgba(255,255,255,0.08)" }}>
            {companyId}
          </code>{" "}
          so all leads, chats, and Stripe links sync automatically.
        </p>

        {targetHref ? (
          <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
            <a
              href={targetHref}
              className="btn"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "12px 20px",
                borderRadius: "999px",
                background: "linear-gradient(103deg,#c3f53c 4%,#3ecfb2 96%)",
                color: "#06140f",
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              Connect &amp; return to WordPress
            </a>
            <Link
              href="/dashboard"
              style={{
                display: "inline-flex",
                alignItems: "center",
                padding: "12px 16px",
                color: "rgba(238,246,243,0.72)",
                textDecoration: "none",
              }}
            >
              Cancel
            </Link>
          </div>
        ) : (
          <p style={{ margin: 0, color: "#fca5a5", fontSize: "14px" }}>
            Invalid WordPress return URL. Please start the connection again from your WordPress admin under{" "}
            <b>Settings → AI FLOW</b>.
          </p>
        )}
      </section>
    </main>
  );
}
