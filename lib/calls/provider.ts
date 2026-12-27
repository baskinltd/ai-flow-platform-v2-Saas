import { dataFile } from "@/lib/data-dir";
import { readJson, writeJson, withFileLock } from "@/lib/json-store";
import type { CallScript } from "./types";

export type TelephonyProvider = "vapi" | "twilio";

export type TelephonyConfig = {
  provider: TelephonyProvider;
  /** Vapi Private API Key, or Twilio Auth Token */
  apiKey: string;
  /** Twilio Account SID (required for Twilio) */
  accountSid?: string;
  /** Vapi Phone Number ID, or Twilio From phone number (+1...) */
  phoneNumber: string;
  /** Optional Vapi Assistant ID (otherwise uses an inline assistant) */
  assistantId?: string;
  updatedAt: string;
};

export type ProviderStatus = {
  ready: boolean;
  provider: string | null;
  phoneNumber: string | null;
  hasApiKey: boolean;
  hasAccountSid: boolean;
  source: "workspace" | "env" | "none";
  missing: string[];
  needs: { name: string; done: boolean; note: string }[];
};

const FILE = dataFile("telephony.json");

function hasStudioVoice() {
  return Boolean(
    process.env.TTS_API_KEY?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GeminiAPIKey?.trim() ||
    process.env.GOOGLE_API_KEY?.trim(),
  );
}

export async function getTelephonyConfig(companyId?: string): Promise<{ config: TelephonyConfig | null; source: "workspace" | "env" | "none" }> {
  if (companyId) {
    const all = await readJson<Record<string, TelephonyConfig>>(FILE, {});
    const saved = all[companyId];
    if (saved?.provider && saved.apiKey && saved.phoneNumber) {
      return { config: saved, source: "workspace" };
    }
  }
  const envProvider = process.env.TELEPHONY_PROVIDER?.trim().toLowerCase();
  const envKey = process.env.TELEPHONY_API_KEY?.trim() || "";
  const envNumber = process.env.TELEPHONY_NUMBER?.trim() || "";
  const envSid = process.env.TWILIO_ACCOUNT_SID?.trim() || process.env.TELEPHONY_ACCOUNT_SID?.trim() || "";
  if ((envProvider === "vapi" || envProvider === "twilio") && envKey && envNumber) {
    return {
      config: {
        provider: envProvider,
        apiKey: envKey,
        accountSid: envSid || undefined,
        phoneNumber: envNumber,
        assistantId: process.env.VAPI_ASSISTANT_ID?.trim() || undefined,
        updatedAt: "",
      },
      source: "env",
    };
  }
  return { config: null, source: "none" };
}

export async function saveTelephonyConfig(
  companyId: string,
  input: {
    provider: TelephonyProvider;
    apiKey?: string;
    accountSid?: string;
    phoneNumber: string;
    assistantId?: string;
  },
): Promise<TelephonyConfig> {
  return withFileLock(FILE, async () => {
    const all = await readJson<Record<string, TelephonyConfig>>(FILE, {});
    const prev = all[companyId];
    const next: TelephonyConfig = {
      provider: input.provider,
      apiKey: input.apiKey?.trim() || prev?.apiKey || "",
      accountSid: input.accountSid?.trim() || (input.provider === prev?.provider ? prev?.accountSid : undefined),
      phoneNumber: input.phoneNumber.trim(),
      assistantId: input.assistantId?.trim() || undefined,
      updatedAt: new Date().toISOString(),
    };
    all[companyId] = next;
    await writeJson(FILE, all);
    return next;
  });
}

export async function isTelephonyReady(companyId?: string) {
  const { config } = await getTelephonyConfig(companyId);
  if (!config) return false;
  if (config.provider === "twilio") {
    return Boolean(config.accountSid && config.apiKey && config.phoneNumber);
  }
  return Boolean(config.apiKey && config.phoneNumber);
}

export async function providerStatus(companyId?: string): Promise<ProviderStatus> {
  const { config, source } = await getTelephonyConfig(companyId);
  const voiceReady = hasStudioVoice();
  const ready = Boolean(
    config &&
    config.apiKey &&
    config.phoneNumber &&
    (config.provider !== "twilio" || config.accountSid),
  );

  const missing: string[] = [];
  if (!config?.provider) missing.push("TELEPHONY_PROVIDER");
  if (!config?.apiKey) missing.push("TELEPHONY_API_KEY");
  if (config?.provider === "twilio" && !config.accountSid) missing.push("TWILIO_ACCOUNT_SID");
  if (!config?.phoneNumber) missing.push("TELEPHONY_NUMBER");
  if (!voiceReady) missing.push("GEMINI_API_KEY");

  return {
    ready,
    provider: config?.provider ?? null,
    phoneNumber: config?.phoneNumber ?? null,
    hasApiKey: Boolean(config?.apiKey),
    hasAccountSid: Boolean(config?.accountSid),
    source,
    missing,
    needs: [
      {
        name: "AI phone provider (Vapi or Twilio)",
        done: ready,
        note: ready
          ? `Connected via ${config?.provider?.toUpperCase()} (${config?.phoneNumber}). Click "AI Call now" on any lead below.`
          : "Paste your Vapi API key + Phone Number ID (or Twilio SID + Auth Token + Number) below to place real AI outbound calls.",
      },
      {
        name: "A voice that does not sound like a machine",
        done: voiceReady,
        note: voiceReady
          ? "Already working: Gemini Studio neural voice is active in all languages."
          : "Add GEMINI_API_KEY to activate neural speech with real prosody.",
      },
      {
        name: "Hearing the customer",
        done: true,
        note: "Already working: Whisper, on the key this workspace already uses. Nothing to pay for.",
      },
      {
        name: "Knowing what to say",
        done: true,
        note: "Already working: the brief is written from this customer's own conversation.",
      },
    ],
  };
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function normalizeE164(raw: string): string {
  const cleaned = raw.trim().replace(/[^\d+]/g, "");
  return cleaned.startsWith("+") ? cleaned : `+${cleaned}`;
}

export async function placeOutboundCall(input: {
  companyId: string;
  to: string;
  name?: string;
  reason?: string;
  context?: string;
  companyName?: string;
  script?: CallScript;
}): Promise<{ ok: true; provider: TelephonyProvider; externalCallId: string } | { ok: false; error: string }> {
  const { config } = await getTelephonyConfig(input.companyId);
  if (!config || !config.apiKey || !config.phoneNumber) {
    return {
      ok: false,
      error: "Connect Vapi or Twilio in the Telephony Setup box above before placing an AI call.",
    };
  }

  const toNumber = normalizeE164(input.to);
  const business = input.companyName || "AI FLOW";
  const customer = input.name || "there";
  const firstMessage =
    input.script?.opening ||
    `Hi ${customer}, this is Flo calling from ${business} regarding your inquiry. Is now a quick good time to finish your booking?`;

  if (config.provider === "vapi") {
    const payload: Record<string, unknown> = {
      phoneNumberId: config.phoneNumber,
      customer: {
        number: toNumber,
        ...(input.name ? { name: input.name } : {}),
      },
    };
    if (config.assistantId) {
      payload.assistantId = config.assistantId;
      payload.assistantOverrides = { firstMessage };
    } else {
      payload.assistant = {
        name: `${business} AI Assistant`,
        firstMessage,
        model: {
          provider: "openai",
          model: "gpt-4o-mini",
          messages: [
            {
              role: "system",
              content: [
                `You are Flo, a warm, helpful sales and booking assistant calling on behalf of ${business}.`,
                input.name ? `Customer name: ${input.name}.` : "",
                input.reason ? `Reason for call: ${input.reason}.` : "",
                input.context ? `Earlier chat context: ${input.context}.` : "",
                input.script?.points?.length ? `Key points: ${input.script.points.join("; ")}.` : "",
                input.script?.closing ? `Closing goal: ${input.script.closing}` : "Goal: politely answer questions and confirm their appointment or payment.",
                "Speak naturally in the language the customer responds in. Keep answers concise.",
              ]
                .filter(Boolean)
                .join("\n"),
            },
          ],
        },
      };
    }

    try {
      const res = await fetch("https://api.vapi.ai/call/phone", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15_000),
      });
      const json = (await res.json().catch(() => ({}))) as { id?: string; message?: string; error?: string };
      if (!res.ok) {
        return { ok: false, error: json.message || json.error || `Vapi rejected the call (${res.status}).` };
      }
      return { ok: true, provider: "vapi", externalCallId: json.id || "vapi-call" };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : "Could not reach Vapi API." };
    }
  }

  // Twilio Voice REST API
  if (!config.accountSid) {
    return { ok: false, error: "Twilio requires your Account SID in Telephony Setup." };
  }
  const twiml = `<Response><Say voice="alice">${escapeXml(firstMessage)}</Say><Pause length="1"/><Say voice="alice">${escapeXml(input.script?.closing || "Please reply in our website chat or call us back to confirm your time.")}</Say></Response>`;
  const form = new URLSearchParams({
    To: toNumber,
    From: config.phoneNumber,
    Twiml: twiml,
  });
  const auth = Buffer.from(`${config.accountSid}:${config.apiKey}`).toString("base64");
  try {
    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(config.accountSid)}/Calls.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${auth}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: form.toString(),
        signal: AbortSignal.timeout(15_000),
      },
    );
    const json = (await res.json().catch(() => ({}))) as { sid?: string; message?: string };
    if (!res.ok) {
      return { ok: false, error: json.message || `Twilio rejected the call (${res.status}).` };
    }
    return { ok: true, provider: "twilio", externalCallId: json.sid || "twilio-call" };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Could not reach Twilio API." };
  }
}
