"use client";

import { isTranslitRussian, toCyrillic } from "./translit";

/**
 * Script-level detection covering major world writing systems, ordered with
 * specific regional distinctions before shared script blocks.
 */
const SCRIPTS: [RegExp, string][] = [
  // Distinct Cyrillic languages before generic Russian
  [/[іїєґІЇЄҐ]/, "uk-UA"],
  [/[әғқңөұүһӘҒҚҢӨҰҮҺ]/, "kk-KZ"],
  [/[ўЎ]/, "be-BY"],
  [/[ђјљњћџЂЈЉЊЋЏ]/, "sr-RS"],
  [/[\u0400-\u04ff]/, "ru-RU"],

  // Persian & Urdu letters before generic Arabic
  [/[پچژگک]/, "fa-IR"],
  [/[ٹڈڑںے]/, "ur-PK"],
  [/[\u0600-\u06ff]/, "ar-SA"],

  // Other distinct scripts around the world
  [/[\u0530-\u058f]/, "hy-AM"], // Armenian
  [/[\u10a0-\u10ff]/, "ka-GE"], // Georgian
  [/[\u0370-\u03ff]/, "el-GR"], // Greek
  [/[\u0590-\u05ff]/, "he-IL"], // Hebrew
  [/[\u0900-\u097f]/, "hi-IN"], // Hindi / Devanagari
  [/[\u0980-\u09ff]/, "bn-IN"], // Bengali
  [/[\u0a00-\u0a7f]/, "pa-IN"], // Punjabi (Gurmukhi)
  [/[\u0a80-\u0aff]/, "gu-IN"], // Gujarati
  [/[\u0b80-\u0bff]/, "ta-IN"], // Tamil
  [/[\u0c00-\u0c7f]/, "te-IN"], // Telugu
  [/[\u0c80-\u0cff]/, "kn-IN"], // Kannada
  [/[\u0d00-\u0d7f]/, "ml-IN"], // Malayalam
  [/[\u0d80-\u0dff]/, "si-LK"], // Sinhala
  [/[\u0e00-\u0e7f]/, "th-TH"], // Thai
  [/[\u0e80-\u0eff]/, "lo-LA"], // Lao
  [/[\u1000-\u109f]/, "my-MM"], // Myanmar
  [/[\u1780-\u17ff]/, "km-KH"], // Khmer
  [/[\u1200-\u137f]/, "am-ET"], // Amharic / Ethiopic
  [/[\uac00-\ud7af]/, "ko-KR"], // Korean
  [/[\u3040-\u30ff]/, "ja-JP"], // Japanese (Kana)
  [/[\u4e00-\u9fff]/, "zh-CN"], // Chinese
];

/** Latin-script languages distinguished by diacritics and high-frequency words. */
const LATIN: [RegExp, string][] = [
  [/[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/gi, "vi-VN"],
  [/[ğışçöüĞİŞÇÖÜ]|\b(bir|için|çok|ve|bu|ne|nasıl|teşekkür|merhaba|evet)\b/gi, "tr-TR"],
  [/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]|\b(nie|jest|się|dla|tego|bardzo|dziękuję|cześć|tak)\b/gi, "pl-PL"],
  [/[őűŐŰ]|\b(hogy|nem|egy|van|vagy|köszönöm|szia|igen|mert|szeretném)\b/gi, "hu-HU"],
  [/[ăâîșțĂÂÎȘȚ]|\b(este|sunt|pentru|mulțumesc|bună|salut|care|poate)\b/gi, "ro-RO"],
  [/[ěščřžůĚŠČŘŽŮ]|\b(jsem|jsou|pro|děkuji|ahoj|dobrý|můžu|jak)\b/gi, "cs-CZ"],
  [/[ãõÃÕ]|\b(não|você|para|com|uma|muito|obrigad[oa]|olá|está|também)\b/gi, "pt-BR"],
  [/[¿¡ñÑ]|\b(el|la|los|las|que|para|con|una|pero|como|muy|está|más|gracias|hola)\b/gi, "es-ES"],
  [/[œæçŒÆÇ]|\b(le|les|des|une|pour|avec|vous|nous|est|être|merci|bonjour|salut)\b/gi, "fr-FR"],
  [/[ßäöüÄÖÜ]|\b(der|die|das|und|nicht|mit|für|ist|sie|auch|aber|danke|hallo|sehr)\b/gi, "de-DE"],
  [/\b(il|lo|gli|che|per|con|una|sono|questo|grazie|ciao|molto|anche|vorrei)\b/gi, "it-IT"],
  [/\b(het|een|van|niet|voor|met|zijn|ook|maar|dank|hallo|graag|kan|jij|wij)\b/gi, "nl-NL"],
  [/[åÅ]|\b(och|att|det|som|för|inte|med|har|tack|hej|kan|vill)\b/gi, "sv-SE"],
  [/\b(og|det|som|ikke|for|med|har|takk|hei|kan|vil|hvordan)\b/gi, "nb-NO"],
  [/\b(ja|on|ei|että|kun|mutta|kiitos|hei|moi|voi|miten)\b/gi, "fi-FI"],
  [/\b(yang|dan|untuk|dengan|tidak|ini|itu|bisa|terima|kasih|halo|saya)\b/gi, "id-ID"],
  [/\b(ang|ng|sa|mga|ako|ikaw|hindi|oo|salamat|kamusta|pwede)\b/gi, "tl-PH"],
  [/\b(habari|asante|ndiyo|hapana|karibu|tafadhali|sana|kwa|na)\b/gi, "sw-KE"],
];

/**
 * Detects the BCP-47 language code of a piece of text across 45+ world
 * languages/scripts and cleans markup so it sounds natural when spoken aloud.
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
let audioCtx: AudioContext | null = null;

/**
 * Tiny playful Dalmatian audio cue synthesized via Web Audio API (zero external files).
 * Gives Flo a friendly, subtle animated-buddy chime when petted or greeting.
 */
export function playFloCue(kind: "pet" | "open" = "pet") {
  if (typeof window === "undefined") return;
  const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) return;

  try {
    if (!audioCtx) audioCtx = new AudioCtor();
    if (audioCtx.state === "suspended") void audioCtx.resume();

    const now = audioCtx.currentTime;
    const notes = kind === "pet" ? [520, 740, 920] : [440, 620];
    notes.forEach((freq, i) => {
      if (!audioCtx) return;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "triangle";
      const start = now + i * 0.065;
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.12, start + 0.055);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.065, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.09);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(start);
      osc.stop(start + 0.1);
    });
  } catch {
    // ignore audio context restrictions
  }
}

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

/** Expressive, warm conversational voices across major world languages. */
const FAVOURED: Record<string, RegExp> = {
  en: /andrew|brian|daniel|evan|nathan|ava|samantha|allison|serena|aria|google|natural|neural/i,
  ru: /dmitry|yuri|pavel|milena|katya|svetlana|dariya|google|natural|neural/i,
  uk: /ostap|polina|lesya|google|natural|neural/i,
  es: /alvaro|elvira|monica|jorge|paulina|google|natural|neural/i,
  fr: /henri|denise|thomas|amelie|audrey|google|natural|neural/i,
  de: /conrad|katja|anna|markus|google|natural|neural/i,
  it: /diego|elsa|alice|luca|google|natural|neural/i,
  pt: /antonio|francisca|luciana|joana|google|natural|neural/i,
  pl: /marek|zofia|zosia|google|natural|neural/i,
  tr: /ahmet|emel|yelda|google|natural|neural/i,
  ar: /hamed|zariyah|maged|tarik|google|natural|neural/i,
  he: /avri|hila|carmit|google|natural|neural/i,
  hi: /madhur|swara|lekha|google|natural|neural/i,
  zh: /yunxi|xiaoxiao|tingting|sinji|google|natural|neural/i,
  ja: /keita|nanami|kyoko|otoya|google|natural|neural/i,
  ko: /injoon|sunhi|yuna|google|natural|neural/i,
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
    if (/natural|neural|online/i.test(v.name)) n += 12;
    if (/premium|enhanced/i.test(v.name)) n += 9;
    if (favoured?.test(v.name)) n += 7;
    if (!v.localService) n += 6;
    if (/google|microsoft/i.test(v.name)) n += 5;
    if (norm(v) === tag) n += 2;
    if (v.default) n += 1;
    return n;
  };

  return [...family].sort((a, b) => score(b) - score(a))[0] ?? null;
}

function chunk(text: string, maxLen = 185) {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?…。！？])\s*/)
    .flatMap((piece) => (piece.length <= maxLen ? [piece] : piece.match(new RegExp(`.{1,${maxLen}}(\\s|$)`, "g")) ?? [piece]))
    .map((piece) => piece.trim())
    .filter(Boolean);
}

export type Speaking = { onStart?: () => void; onEnd?: () => void; companyId?: string };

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
    // Lively, friendly, upbeat Dalmatian buddy cadence without sounding synthetic.
    utterance.rate = 1.05;
    utterance.pitch = 1.07;
    utterance.onend = () => resolve();
    utterance.onerror = () => resolve();
    window.speechSynthesis.speak(utterance);
  });
}

async function fetchNeuralChunk(
  speak: string,
  lang: string,
  signal: AbortSignal,
  companyId?: string,
): Promise<Blob | null> {
  try {
    const res = await fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: speak, lang, ...(companyId ? { companyId } : {}) }),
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
 * Speaks `text` aloud in any world language using expressive neural TTS
 * (/api/tts — Gemini Puck, OpenAI gpt-4o-mini-tts, or Groq Orpheus),
 * seamlessly falling back to the exact native BCP-47 browser voice.
 */
export function say(text: string, { onStart, onEnd, companyId }: Speaking = {}) {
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

        const neural = await fetchNeuralChunk(speak, lang, controller.signal, companyId);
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
