import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rate-limit";

/**
 * Natural neural voice synthesis for Flo.
 * - Uses OpenAI TTS (multilingual, great Russian & English) if OPENAI_API_KEY is set.
 * - Uses Groq Orpheus (`canopylabs/orpheus-v1-english`, warm voice `troy`) for English
 *   using the existing GROQ_API_KEY on Render.
 * - Returns 204 when no neural provider covers the requested language so the browser
 *   falls back cleanly to its upgraded natural speechSynthesis voice without console errors.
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

  const payload = body as { text?: unknown; lang?: unknown };
  const text = typeof payload?.text === "string" ? payload.text.trim().slice(0, 400) : "";
  const lang = typeof payload?.lang === "string" ? payload.lang.toLowerCase() : "en-us";
  if (!text) return new NextResponse(null, { status: 204 });

  // 1. Optional OpenAI multilingual neural TTS (supports Russian, English, etc.)
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (openaiKey) {
    try {
      const res = await fetch("https://api.openai.com/v1/audio/speech", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${openaiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: process.env.OPENAI_TTS_MODEL || "tts-1",
          voice: process.env.OPENAI_TTS_VOICE || "onyx",
          input: text,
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

  // 2. Groq Orpheus Neural TTS for English (uses existing GROQ_API_KEY)
  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey && lang.startsWith("en")) {
    try {
      const res = await fetch("https://api.groq.com/openai/v1/audio/speech", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${groqKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: process.env.GROQ_TTS_MODEL || "canopylabs/orpheus-v1-english",
          voice: process.env.GROQ_TTS_VOICE || "troy",
          input: text.slice(0, 195),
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
