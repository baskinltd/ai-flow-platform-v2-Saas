/**
 * The telephony leg, which is deliberately not connected yet.
 *
 * Everything around the call — the queue, the brief, the outcome, what it does
 * to the lead — works without a phone line and is useful on its own: whoever
 * picks up the handset already knows what this person asked and what was
 * answered. The provider is the last piece, not the first.
 *
 * When one is chosen it needs bidirectional media streaming over WebSocket, not
 * just the ability to place a call. A provider that can only dial and play a
 * recording cannot hold a conversation, and the difference is not obvious from
 * a pricing page.
 */

export type ProviderStatus = {
  provider: string | null;
  missing: string[];
  /** What the outbound leg still needs before a call can be placed. */
  needs: { name: string; done: boolean; note: string }[];
};

const TELEPHONY_KEYS = ["TELEPHONY_PROVIDER", "TELEPHONY_API_KEY", "TELEPHONY_NUMBER"];

function hasStudioVoice() {
  return Boolean(
    process.env.TTS_API_KEY?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GeminiAPIKey?.trim() ||
    process.env.GOOGLE_API_KEY?.trim(),
  );
}

export function isTelephonyReady() {
  return TELEPHONY_KEYS.every((key) => Boolean(process.env[key]?.trim())) && hasStudioVoice();
}

export function providerStatus(): ProviderStatus {
  const has = (key: string) => Boolean(process.env[key]?.trim());
  const voiceReady = hasStudioVoice();
  const missing = [
    ...TELEPHONY_KEYS.filter((key) => !has(key)),
    ...(voiceReady ? [] : ["GEMINI_API_KEY"]),
  ];

  return {
    provider: process.env.TELEPHONY_PROVIDER ?? null,
    missing,
    needs: [
      {
        name: "A number that can stream audio (Twilio / Vapi)",
        done: has("TELEPHONY_PROVIDER") && has("TELEPHONY_API_KEY") && has("TELEPHONY_NUMBER"),
        note: "Set TELEPHONY_PROVIDER, TELEPHONY_API_KEY, and TELEPHONY_NUMBER in Render to enable automated AI outbound calls. Direct 1-click calling from CRM works immediately.",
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
