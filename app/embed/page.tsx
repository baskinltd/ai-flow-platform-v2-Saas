import type { Metadata } from "next";
import { headers } from "next/headers";
import { getSettings } from "@/lib/settings/store";
import { getQuotaState } from "@/lib/billing/usage";
import { publicOriginFromHeaders } from "@/lib/public-url";
import { EmbedChat } from "./embed-chat";
import "./embed.css";

export const metadata: Metadata = {
  title: "Chat",
  robots: { index: false, follow: false },
};

export default async function EmbedPage({
  searchParams,
}: {
  searchParams: Promise<{ company?: string; site?: string }>;
}) {
  const { company, site } = await searchParams;
  const companyId = company?.slice(0, 80) || "preview";
  const siteName = (site || "").replace(/[<>]/g, "").trim().slice(0, 60);
  const [settings, quota, hdrs] = await Promise.all([
    getSettings(companyId),
    getQuotaState(companyId),
    headers(),
  ]);
  const origin = publicOriginFromHeaders(hdrs);
  const defaultWelcome = siteName
    ? `Hi! I'm Flo, the AI assistant for ${siteName}. Type or tap the mic in any language — how can I help today?`
    : "Hi! I'm Flo. Type or tap the mic in any language — how can I help today?";

  return (
    <EmbedChat
      companyId={companyId}
      assistantName={settings.assistantName || "Flo"}
      welcome={settings.welcome || defaultWelcome}
      showBranding={quota.showBranding}
      initialLimitReached={quota.limitReached}
      poweredByUrl={`${origin}/?utm_source=widget&utm_medium=powered_by&utm_campaign=${encodeURIComponent(companyId)}`}
      upgradeUrl={`${origin}/billing`}
    />
  );
}
