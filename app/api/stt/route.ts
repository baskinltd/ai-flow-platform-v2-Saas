import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rate-limit";

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB audio cap

/**
 * Transcribes short voice messages from the chat microphone using Groq Whisper
 * (whisper-large-v3-turbo), so voice input works reliably in every browser
 * including Firefox and Safari — not just Chrome's webkitSpeechRecognition.
 */
export async function POST(request: Request) {
  const limit = checkRateLimit(request, "stt", { limit: 20, windowMs: 60_000 });
  if (!limit.ok) {
    return NextResponse.json(
      { message: "Too many voice requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }

  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (!groqKey) {
    return NextResponse.json({ message: "Voice transcription is not configured." }, { status: 503 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ message: "Invalid audio upload." }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ message: "No audio recorded." }, { status: 422 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ message: "Voice clip is too long." }, { status: 413 });
  }

  const upstream = new FormData();
  upstream.append("file", file, file.name || "voice.webm");
  upstream.append("model", process.env.GROQ_STT_MODEL || "whisper-large-v3-turbo");
  upstream.append("response_format", "json");
  upstream.append("temperature", "0");

  try {
    const response = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${groqKey}` },
      body: upstream,
      signal: AbortSignal.timeout(15_000),
    });

    if (!response.ok) {
      return NextResponse.json({ message: "Could not transcribe audio right now." }, { status: 502 });
    }

    const data = (await response.json()) as { text?: string };
    const text = (data.text || "").trim().slice(0, 600);
    return NextResponse.json({ text });
  } catch {
    return NextResponse.json({ message: "Voice transcription timed out." }, { status: 504 });
  }
}
