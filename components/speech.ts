"use client";

import { isTranslitRussian, toCyrillic } from "./translit";

/** Scripts that identify a language on sight. */
const SCRIPTS: [RegExp, string][] = [
  [/[Ѐ-ӿ]/, "ru-RU"],
  [/[\u0370-\u03ff]/, "el-GR"],
  [/[\u0590-\u05ff]/, "he-IL"],
  [/[\u0600-\u06ff]/, "ar-SA"],
  [/[\u0900-\u097f]/, "hi-IN"],
  [/[\u0e00-\u0e7f]/, "th-TH"],
  [/[\uac00-\ud7af]/, "ko-KR"],
  [/[\u3040-\u30ff]/, "ja-JP"],
  [/[\u4e00-\u9fff]/, "zh-CN"],
];

/** Latin languages, told apart by the words only they use. */
const LATIN: [RegExp, string][] = [
  [/\b(el|la|los|las|que|para|con|una|pero|como|muy|está|más|gracias)\b/gi, "es-ES"],
  [/\b(le|les|des|une|pour|avec|vous|nous|est|être|merci|c'est|dans)\b/gi, "fr-FR"],
  [/\b(der|die|das|und|nicht|mit|für|ist|sie|auch|aber|danke|sehr)\b/gi, "de-DE"],
  [/\b(il|lo|gli|che|per|con|una|sono|questo|grazie|molto|anche)\b/gi, "it-IT"],
  [/\b(o|os|as|não|para|com|uma|muito|obrigad[oa]|você|está)\b/gi, "pt-PT"],
  [/\b(nie|jest|się|dla|tego|bardzo|dziękuję|czy|jak)\b/gi, "pl-PL"],
  [/\b(bir|için|çok|ve|bu|ne|nasıl|teşekkür)\b/gi, "tr-TR"],
];

/**
 * The language of a piece of text, and cleaned text ready to be spoken aloud.
 */
export function langOf(text: string): { lang: string; speak: string } {
  const cleaned = text
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[*_`#✓]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  for (const [pattern, lang] of SCRIPTS) {
    if (pattern.test(cleaned)) return { lang, speak: cleaned };
  }
  if (isTranslitRussian(cleaned)) return { lang: "ru-RU", speak: toCyrillic(cleaned) };

  let best = { lang: "en-US", hits: 0 };
  for (const [pattern, lang] of LATIN) {
    const hits = (cleaned.match(pattern) ?? []).length;
    if (hits > best.hits) best = { lang, hits };
  }
  return { lang: best.lang, speak: cleaned };
}

let cache: SpeechSynthesisVoice[] = [];
let activeRun = 0;
let activeAudio: HTMLAudioElement | null = null;
let activeUrl: string | null = null;
let activeAbort: AbortController | null = null;

/** getVoices() is empty on first call in every browser but Safari. */
export function warmVoices() {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  const read = () => {
    cache = window.speechSynthesis.getVoices();
  };
  read();
  window.speechSynthesis.addEventListener("voiceschanged", read);
}

const NOVELTY =
  /albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|jester|junior|organ|ralph|superstar|trinoids|whisper|wobble|zarvox|hysterical|pipe|grandma|grandpa|rocko|shelley|sandy|eddy|flo|reed|fred|kathy|princess|bruce|agnes|victoria/i;

/** Warm, calm, natural conversational voices (prioritizing natural assistant tone). */
const FAVOURED: Record<string, RegExp> = {
  en: /daniel|evan|nathan|andrew|brian|guy|ava|samantha|allison|serena|aria|natural|neural/i,
  ru: /dmitry|yuri|pavel|milena|svetlana|katya|dariya|google|natural|neural/i,
};

function pickVoice(lang: string) {
  if (typeof window === "undefined" || !window.speechSynthesis) return null;
  if (!cache.length) cache = window.speechSynthesis.getVoices();
  const tag = lang.toLowerCase();
  const root = tag.slice(0, 2);
  const norm = (v: SpeechSynthesisVoice) => v.lang.replace("_", "-").toLowerCase();

  const family = cache.filter((v) => norm(v).startsWith(root) && !NOVELTY.test(v.name));
  if (!family.length) return null;

  const favoured = FAVOURED[root];
  const score = (v: SpeechSynthesisVoice) => {
    let n = 0;
    if (/natural|neural|online/i.test(v.name)) n += 10;
    if (/premium|enhanced/i.test(v.name)) n += 8;
    if (favoured?.test(v.name)) n += 7;
    if (!v.localService) n += 5;
    if (/google|microsoft/i.test(v.name)) n += 4;
    if (norm(v) === tag) n += 2;
    if (v.default) n += 1;
    return n;
  };

  return [...family].sort((a, b) => score(b) - score(a))[0] ?? null;
}

function chunk(text: string, maxLen = 180) {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?…])\s+/)
    .flatMap((piece) => (piece.length <= maxLen ? [piece] : piece.match(new RegExp(`.{1,${maxLen}}(\\s|$)`, "g")) ?? [piece]))
    .map((piece) => piece.trim())
    .filter(Boolean);
}

export type Speaking = { onStart?: () => void; onEnd?: () => void };

function cleanupAudio() {
  if (activeAbort) {
    activeAbort.abort();
    activeAbort = null;
  }
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.src = "";
    activeAudio = null;
  }
  if (activeUrl) {
    URL.revokeObjectURL(activeUrl);
    activeUrl = null;
  }
}

export function hush() {
  activeRun += 1;
  cleanupAudio();
  if (typeof window !== "undefined") window.speechSynthesis?.cancel();
}

function speakChunkBrowser(speak: string, lang: string, runId: number): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !window.speechSynthesis || runId !== activeRun) {
      resolve();
      return;
    }
    const voice = pickVoice(lang);
    const utterance = new SpeechSynthesisUtterance(speak);
    utterance.lang = lang;
    if (voice) utterance.voice = voice;
    // Calm, human conversational delivery (no synthetic high pitch).
    utterance.rate = 0.98;
    utterance.pitch = 1.0;
    utterance.onend = () => resolve();
    utterance.onerror = () => resolve();
    window.speechSynthesis.speak(utterance);
  });
}

async function fetchNeuralChunk(speak: string, lang: string, signal: AbortSignal): Promise<Blob | null> {
  try {
    const res = await fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: speak, lang }),
      signal,
    });
    if (res.status !== 200) return null;
    const blob = await res.blob();
    return blob.size > 0 ? blob : null;
  } catch {
    return null;
  }
}

function playBlob(blob: Blob, runId: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (runId !== activeRun) {
      resolve(false);
      return;
    }
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    activeUrl = url;
    activeAudio = audio;

    const finish = (ok: boolean) => {
      if (activeAudio === audio) activeAudio = null;
      if (activeUrl === url) {
        URL.revokeObjectURL(url);
        activeUrl = null;
      }
      resolve(ok);
    };

    audio.onended = () => finish(true);
    audio.onerror = () => finish(false);
    void audio.play().catch(() => finish(false));
  });
}

/**
 * Speaks `text` aloud using studio-quality neural TTS (/api/tts) when available,
 * seamlessly falling back to a calm, natural browser voice (rate 0.98, pitch 1.0).
 */
export function say(text: string, { onStart, onEnd }: Speaking = {}) {
  if (typeof window === "undefined") return false;

  hush();
  const runId = activeRun;
  const parts = chunk(text, 185);
  if (!parts.length) return false;

  const controller = new AbortController();
  activeAbort = controller;

  void (async () => {
    let started = false;
    const markStart = () => {
      if (!started && runId === activeRun) {
        started = true;
        onStart?.();
      }
    };

    try {
      for (const part of parts) {
        if (runId !== activeRun) return;
        const { lang, speak } = langOf(part);
        if (!speak) continue;

        const neural = await fetchNeuralChunk(speak, lang, controller.signal);
        if (runId !== activeRun) return;

        if (neural) {
          markStart();
          const played = await playBlob(neural, runId);
          if (played) continue;
        }

        if (runId !== activeRun) return;
        markStart();
        await speakChunkBrowser(speak, lang, runId);
      }
    } finally {
      if (runId === activeRun) {
        cleanupAudio();
        onEnd?.();
      }
    }
  })();

  return true;
}
