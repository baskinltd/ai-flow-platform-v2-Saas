import { isEmailReady, sendEmail } from "./send";
import { safeRecord } from "@/lib/activity";

const BRAND = {
  bg: "#091412",
  surface: "#11211d",
  line: "#22403a",
  text: "#eaf3ef",
  muted: "#93a8a1",
  accent: "#b6f24a",
  accent2: "#3ecfb2",
  ink: "#06140f",
};

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function onboardingEmailHtml(input: {
  companyId: string;
  origin: string;
  recipientEmail: string;
}) {
  const origin = input.origin.replace(/\/$/, "");
  const cid = escapeHtml(input.companyId);
  const snippet = escapeHtml(
    `<script src="${origin}/widget.js" data-company-id="${input.companyId}" defer></script>`,
  );

  return `<!doctype html>
<html><body style="margin:0;padding:0;background:${BRAND.bg}">
<table width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.bg};padding:28px 12px">
<tr><td align="center">
<table width="580" cellpadding="0" cellspacing="0" style="max-width:580px;width:100%;font-family:Helvetica,Arial,sans-serif;color:${BRAND.text}">

  <tr><td style="padding:8px 24px 20px">
    <span style="display:inline-block;background:${BRAND.accent};color:${BRAND.ink};border-radius:9px;padding:7px 10px;font-weight:800;font-size:12px">AI</span>
    <span style="font-weight:700;font-size:18px;color:${BRAND.text};margin-left:8px">AI FLOW</span>
  </td></tr>

  <tr><td style="background:${BRAND.surface};border:1px solid ${BRAND.line};border-radius:16px;padding:28px">
    <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:${BRAND.text}">
      Welcome to AI FLOW — your 4-step launch guide
    </h1>
    <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:${BRAND.muted}">
      Your workspace is live (Company ID: <code style="color:${BRAND.accent}">${cid}</code>). Here is everything you need to put Flo on your website and start taking paid appointments in under 5 minutes:
    </p>

    <h2 style="margin:20px 0 8px;font-size:16px;color:${BRAND.accent}">1. Install the Dalmatian Flo widget (2 clicks)</h2>
    <p style="margin:0 0 10px;font-size:14px;line-height:1.6;color:${BRAND.text}">
      <b>WordPress:</b> Download <a href="${origin}/downloads/ai-flow-wordpress-plugin.zip" style="color:${BRAND.accent2}">ai-flow-wordpress-plugin.zip</a> → Plugins → Add New → Upload Plugin → Activate (works automatically!).<br/>
      <b>Shopify / Any website:</b> Paste this single line before <code>&lt;/body&gt;</code>:
    </p>
    <div style="background:${BRAND.bg};border:1px solid ${BRAND.line};border-radius:10px;padding:12px 14px;font-family:monospace;font-size:12px;color:${BRAND.accent};word-break:break-all;margin-bottom:14px">
      ${snippet}
    </div>
    <p style="margin:0 0 16px;font-size:13px;color:${BRAND.muted}">
      Tip: You can rename your Company ID to your business name anytime on <a href="${origin}/install" style="color:${BRAND.accent2}">${origin}/install</a>.
    </p>

    <h2 style="margin:20px 0 8px;font-size:16px;color:${BRAND.accent}">2. Connect your own Stripe account (payments go directly to you)</h2>
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:${BRAND.text}">
      Every business connects its own Stripe account so customer payments go straight to your bank account with zero middleman:<br/>
      1. Sign up free at <a href="https://stripe.com" style="color:${BRAND.accent2}">stripe.com</a> and create a Payment Link in <b>Stripe Dashboard → Payment Links</b>.<br/>
      2. Open <a href="${origin}/settings" style="color:${BRAND.accent2}">${origin}/settings</a> → <b>Stripe payments in chat</b> and paste your Payment Link.<br/>
      3. Turn on <b>"Hold slot &amp; require Stripe payment to confirm appointment"</b> if you want clients to pay before their booking is confirmed.
    </p>

    <h2 style="margin:20px 0 8px;font-size:16px;color:${BRAND.accent}">3. Connect Google Calendar &amp; your business hours</h2>
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:${BRAND.text}">
      Open <a href="${origin}/calendar" style="color:${BRAND.accent2}">${origin}/calendar</a> and click <b>Connect</b> so Flo checks your busy events in real time and writes confirmed bookings straight to your calendar.
    </p>

    <h2 style="margin:20px 0 8px;font-size:16px;color:${BRAND.accent}">4. Describe your business &amp; prices</h2>
    <p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:${BRAND.text}">
      Fill in your services, prices, and FAQ in <a href="${origin}/settings" style="color:${BRAND.accent2}">${origin}/settings</a> — Flo instantly answers in every world language using your exact pricing.
    </p>

    <a href="${origin}/install" style="display:inline-block;background:${BRAND.accent};color:${BRAND.ink};text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:999px">
      Open your AI FLOW setup →
    </a>
  </td></tr>

  <tr><td style="padding:18px 24px 0;font-size:12px;color:${BRAND.muted}">
    Sent to ${escapeHtml(input.recipientEmail)} by AI FLOW (${origin}). Need help? Reply to this email.
  </td></tr>

</table>
</td></tr>
</table>
</body></html>`;
}

/**
 * Sends the 4-step launch & Stripe setup email automatically when a new
 * workspace is created. Safe fire-and-forget: never blocks sign-up if
 * RESEND_API_KEY / EMAIL_FROM is not configured yet.
 */
export async function sendOnboardingEmail(input: {
  to: string;
  companyId: string;
  origin: string;
}) {
  if (!isEmailReady()) return false;
  try {
    await sendEmail({
      to: input.to,
      subject: "Welcome to AI FLOW — install your widget & connect Stripe in 5 minutes",
      html: onboardingEmailHtml({
        companyId: input.companyId,
        origin: input.origin,
        recipientEmail: input.to,
      }),
    });
    safeRecord({
      companyId: input.companyId,
      kind: "email.onboarding",
      level: "success",
      title: `Setup instructions emailed to ${input.to}`,
      detail: "Widget install, Stripe setup, and Google Calendar guide sent automatically.",
    });
    return true;
  } catch {
    return false;
  }
}
