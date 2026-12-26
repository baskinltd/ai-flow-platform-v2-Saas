import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { getQuotaState } from "@/lib/billing/usage";
import { getSettings } from "@/lib/settings/store";
import { houseCompanyId } from "@/lib/workspace/store";

const DALMATIAN_STYLE =
  "Read aloud in a gentle, warm, smiling, natural conversational voice in the exact language of the text below:";

/** Wraps raw 16-bit mono PCM (24 kHz from Gemini TTS) in a standard RIFF WAV header. */
function pcmToWav(pcm: Buffer, sampleRate = 24_000, channels = 1, bitsPerSample = 16): Buffer {
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function parseSampleRate(mimeType?: string): number {
  const match = mimeType?.match(/rate=(\d+)/i);
  const parsed = match ? Number(match[1]) : 24_000;
  return Number.isFinite(parsed) && parsed >= 8_000 && parsed <= 48_000 ? parsed : 24_000;
}

/**
 * Expressive multilingual neural voice synthesis for Flo:
 * 1. Google Gemini Native TTS (`gemini-2.5-flash-preview-tts`, voice `Puck`) when GEMINI_API_KEY is set
 *    — automatically speaks world languages with native pronunciation and Flo's lively character.
 * 2. OpenAI `gpt-4o-mini-tts` (multilingual with acting instructions) when OPENAI_API_KEY is set.
 * 3. Groq Orpheus (`canopylabs/orpheus-v1-english` with `[cheerful]` for English,
 *    `canopylabs/orpheus-arabic-saudi` for Arabic) via GROQ_API_KEY.
 * 4. Returns 204 when no neural provider covers the language so the browser falls back
 *    cleanly to the exact native BCP-47 speechSynthesis voice without errors.
 */
export async function POST(request: Request) {
  const limit = checkRateLimit(request, "tts", { limit: 40, windowMs: 60_000 });
  if (!limit.ok) {
    return new NextResponse(null, { status: 429, headers: { "Retry-After": String(limit.retryAfter) } });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Invalid request." }, { status: 400 });
  }

  const payload = body as { text?: unknown; lang?: unknown; companyId?: unknown; voice?: unknown };
  const text = typeof payload?.text === "string" ? payload.text.trim().slice(0, 400) : "";
  const lang = typeof payload?.lang === "string" ? payload.lang.toLowerCase() : "en-us";
  const companyId = typeof payload?.companyId === "string" ? payload.companyId.trim().slice(0, 80) : "";
  const requestedVoice =
    typeof payload?.voice === "string" && /^[A-Za-z]{2,24}$/.test(payload.voice.trim())
      ? payload.voice.trim()
      : "";
  if (!text) return new NextResponse(null, { status: 204 });

  // Allow studio neural voice whenever a Gemini key is available (50 replies/mo
  // free plan uses minimal quota), otherwise gate paid TTS behind studioVoice.
  const geminiKey = (
    process.env.GEMINI_API_KEY ||
    process.env.GeminiAPIKey ||
    process.env.GOOGLE_API_KEY
  )?.trim();
  const hasFreeGeminiTts = Boolean(geminiKey);
  if (companyId && !hasFreeGeminiTts) {
    const quota = await getQuotaState(companyId);
    if (!quota.studioVoice) {
      return new NextResponse(null, { status: 204 });
    }
  }

  // 1. Google Gemini Native TTS — gentle, warm multilingual studio voice (default: "Aoede")
  if (geminiKey) {
    try {
      const model = process.env.GEMINI_TTS_MODEL || "gemini-2.5-flash-preview-tts";
      let workspaceVoice = "";
      if (!requestedVoice) {
        const targetId = companyId || (await houseCompanyId().catch(() => "preview"));
        const wsSettings = await getSettings(targetId).catch(() => null);
        workspaceVoice = wsSettings?.ttsVoice || "";
      }
      const voiceName = requestedVoice || workspaceVoice || process.env.GEMINI_TTS_VOICE || "Aoede";
      for (let attempt = 0; attempt < 2; attempt++) {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: `${DALMATIAN_STYLE}\n${text}` }] }],
              generationConfig: {
                responseModalities: ["AUDIO"],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName },
                  },
                },
              },
            }),
            signal: AbortSignal.timeout(22_000),
          },
        );

        if (!res.ok) {
          const errSnippet = await res.text().catch(() => "");
          console.error("[tts/gemini] status:", res.status, "attempt:", attempt + 1, errSnippet.slice(0, 200));
          if (attempt === 0 && (res.status === 429 || res.status >= 500)) {
            await new Promise((r) => setTimeout(r, 550));
            continue;
          }
          break;
        }

        const data = (await res.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> };
          }>;
        };
        const inline = data.candidates?.[0]?.content?.parts?.find((part) => part.inlineData?.data)?.inlineData;
        if (inline?.data) {
          const raw = Buffer.from(inline.data, "base64");
          const isWavOrMp3 = inline.mimeType?.includes("wav") || inline.mimeType?.includes("mpeg");
          const audio = isWavOrMp3 ? raw : pcmToWav(raw, parseSampleRate(inline.mimeType));
          const contentType = inline.mimeType?.includes("mpeg") ? "audio/mpeg" : "audio/wav";
          return new NextResponse(new Uint8Array(audio), {
            status: 200,
            headers: {
              "Content-Type": contentType,
              "Cache-Control": "no-store",
            },
          });
        }
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 400));
        }
      }
    } catch {
      // fall through to next provider
    }
  }

  // 2. OpenAI gpt-4o-mini-tts — expressive multilingual neural TTS with acting direction
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (openaiKey) {
    try {
      const model = process.env.OPENAI_TTS_MODEL || "gpt-4o-mini-tts";
      const res = await fetch("https://api.openai.com/v1/audio/speech", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${openaiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          voice: process.env.OPENAI_TTS_VOICE || "nova",
          input: text,
          ...(model === "gpt-4o-mini-tts" ? { instructions: DALMATIAN_STYLE } : {}),
          response_format: "mp3",
        }),
        signal: AbortSignal.timeout(12_000),
      });
      if (res.ok) {
        const audio = await res.arrayBuffer();
        return new NextResponse(audio, {
          status: 200,
          headers: {
            "Content-Type": "audio/mpeg",
            "Cache-Control": "no-store",
          },
        });
      }
    } catch {
      // fall through
    }
  }

  // 3. Groq Orpheus Neural TTS (uses existing GROQ_API_KEY) for English & Arabic
  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey && (lang.startsWith("en") || lang.startsWith("ar"))) {
    try {
      const isArabic = lang.startsWith("ar");
      const model = isArabic
        ? "canopylabs/orpheus-arabic-saudi"
        : process.env.GROQ_TTS_MODEL || "canopylabs/orpheus-v1-english";
      const voice = isArabic ? "fahad" : process.env.GROQ_TTS_VOICE || "hannah";
      const input = text.slice(0, 195);

      const res = await fetch("https://api.groq.com/openai/v1/audio/speech", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${groqKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          voice,
          input,
          response_format: "wav",
        }),
        signal: AbortSignal.timeout(12_000),
      });
      if (res.ok) {
        const audio = await res.arrayBuffer();
        return new NextResponse(audio, {
          status: 200,
          headers: {
            "Content-Type": "audio/wav",
            "Cache-Control": "no-store",
          },
        });
      }
    } catch {
      // fall through to 204 browser fallback
    }
  }

  return new NextResponse(null, { status: 204 });
}
