"use client";

import { isTranslitRussian, toCyrillic } from "./translit";

/**
 * Script-level detection for the FULL message (never switched mid-reply!).
 */
const SCRIPTS: [RegExp, string][] = [
  [/[іїєґІЇЄҐ]/, "uk-UA"],
  [/[әғқңөұүһӘҒҚҢӨҰҮҺ]/, "kk-KZ"],
  [/[ўЎ]/, "be-BY"],
  [/[ђјљњћџЂЈЉЊЋЏ]/, "sr-RS"],
  [/[\u0400-\u04ff]/, "ru-RU"],

  [/[پچژگک]/, "fa-IR"],
  [/[ٹڈڑںے]/, "ur-PK"],
  [/[\u0600-\u06ff]/, "ar-SA"],

  [/[\u0530-\u058f]/, "hy-AM"],
  [/[\u10a0-\u10ff]/, "ka-GE"],
  [/[\u0370-\u03ff]/, "el-GR"],
  [/[\u0590-\u05ff]/, "he-IL"],
  [/[\u0900-\u097f]/, "hi-IN"],
  [/[\u0980-\u09ff]/, "bn-IN"],
  [/[\u0a00-\u0a7f]/, "pa-IN"],
  [/[\u0a80-\u0aff]/, "gu-IN"],
  [/[\u0b80-\u0bff]/, "ta-IN"],
  [/[\u0c00-\u0c7f]/, "te-IN"],
  [/[\u0c80-\u0cff]/, "kn-IN"],
  [/[\u0d00-\u0d7f]/, "ml-IN"],
  [/[\u0d80-\u0dff]/, "si-LK"],
  [/[\u0e00-\u0e7f]/, "th-TH"],
  [/[\u0e80-\u0eff]/, "lo-LA"],
  [/[\u1000-\u109f]/, "my-MM"],
  [/[\u1780-\u17ff]/, "km-KH"],
  [/[\u1200-\u137f]/, "am-ET"],
  [/[\uac00-\ud7af]/, "ko-KR"],
  [/[\u3040-\u30ff]/, "ja-JP"],
  [/[\u4e00-\u9fff]/, "zh-CN"],
];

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

function cleanMarkup(text: string): string {
  return text
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\/(?:login|billing|install|dashboard|settings|calendar)\b/gi, "")
    .replace(/[*_`#✓→🐾💳]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Smooths common English product terms when spoken by a Russian voice so the
 * synthesizer never stumbles or switches accents mid-sentence.
 */
function smoothForLang(text: string, lang: string): string {
  if (!lang.toLowerCase().startsWith("ru")) return text;
  return text
    .replace(/\bAI\s*FLOW\b/gi, "Эй Ай Флоу")
    .replace(/\bWordPress\b/gi, "Вордпресс")
    .replace(/\bShopify\b/gi, "Шопифай")
    .replace(/\bStripe\b/gi, "Страйп")
    .replace(/\bWhatsApp\b/gi, "Вотсап")
    .replace(/\bInstagram\b/gi, "Инстаграм")
    .replace(/\bFacebook\b/gi, "Фейсбук")
    .replace(/\bMessenger\b/gi, "Мессенджер")
    .replace(/\bFlo\b/g, "Фло")
    .replace(/\$(\d+)\s*\/\s*(?:mo|month|мес)/gi, "$1 долларов в месяц")
    .replace(/\$(\d+)/g, "$1 долларов");
}

/**
 * Detects ONE locked BCP-47 language for the entire message so speech never
 * flips languages or voices halfway through a reply.
 */
export function langOf(text: string): { lang: string; speak: string } {
  const cleaned = cleanMarkup(text);

  for (const [pattern, lang] of SCRIPTS) {
    if (pattern.test(cleaned)) {
      return { lang, speak: smoothForLang(cleaned, lang) };
    }
  }
  if (isTranslitRussian(cleaned)) {
    const cyr = toCyrillic(cleaned);
    return { lang: "ru-RU", speak: smoothForLang(cyr, "ru-RU") };
  }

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
 * Tiny playful Dalmatian audio cue synthesized via Web Audio API.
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
      gain.gain.exponentialRampToValueAtTime(0.055, start + 0.015);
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

/**
 * Consistent soft, warm male voices ranked first across languages so Flo never
 * jumps between male and female personas.
 */
const SOFT_MALE: Record<string, RegExp> = {
  en: /daniel|andrew|brian|evan|nathan|guy|arthur|aaron|oliver|ryan|christopher/i,
  ru: /yuri|dmitry|pavel|maxim|aleksandr|sergey/i,
  uk: /ostap|dmytro/i,
  es: /alvaro|jorge|diego|carlos|tomas/i,
  fr: /henri|thomas|nicolas|remy/i,
  de: /conrad|markus|florian|stefan|martin/i,
  it: /diego|luca|giuseppe/i,
  pt: /antonio|fabio|duarte|felipe/i,
  pl: /marek|adam/i,
  tr: /ahmet|cem/i,
  ar: /hamed|tarik|maged|shakir/i,
  he: /avri/i,
  hi: /madhur|rishi/i,
  zh: /yunxi|yunjian|yunyang/i,
  ja: /keita|otoya/i,
  ko: /injoon|hyunsu/i,
};

function pickVoice(lang: string): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !window.speechSynthesis) return null;
  if (!cache.length) cache = window.speechSynthesis.getVoices();
  const tag = lang.toLowerCase();
  const root = tag.slice(0, 2);
  const norm = (v: SpeechSynthesisVoice) => v.lang.replace("_", "-").toLowerCase();

  const family = cache.filter((v) => norm(v).startsWith(root) && !NOVELTY.test(v.name));
  if (!family.length) return null;

  const male = SOFT_MALE[root];
  const score = (v: SpeechSynthesisVoice) => {
    let n = 0;
    // Strongly prefer a consistent warm male voice so gender never jumps
    if (male?.test(v.name)) n += 20;
    if (/natural|neural|online/i.test(v.name)) n += 12;
    if (/premium|enhanced/i.test(v.name)) n += 10;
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

function speakChunkBrowser(
  speak: string,
  lang: string,
  voice: SpeechSynthesisVoice | null,
  runId: number,
): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !window.speechSynthesis || runId !== activeRun) {
      resolve();
      return;
    }
    const utterance = new SpeechSynthesisUtterance(speak);
    utterance.lang = lang;
    if (voice) utterance.voice = voice;
    // Soft, smooth, calm conversational tone — never rushed or squeaky.
    utterance.rate = 0.96;
    utterance.pitch = 0.98;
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
 * Speaks `text` aloud with ONE locked language and ONE consistent soft voice
 * across the entire reply — never switching languages or male/female voices mid-answer.
 */
export function say(text: string, { onStart, onEnd, companyId }: Speaking = {}) {
  if (typeof window === "undefined") return false;

  hush();
  const runId = activeRun;

  // Lock language & voice ONCE for the entire reply so it never flips mid-sentence!
  const { lang, speak } = langOf(text);
  const parts = chunk(speak, 180);
  if (!parts.length) return false;

  const lockedBrowserVoice = pickVoice(lang);
  const controller = new AbortController();
  activeAbort = controller;

  void (async () => {
    let started = false;
    let neuralAvailable = true;

    const markStart = () => {
      if (!started && runId === activeRun) {
        started = true;
        onStart?.();
      }
    };

    try {
      for (const part of parts) {
        if (runId !== activeRun) return;
        if (!part) continue;

        if (neuralAvailable) {
          const neural = await fetchNeuralChunk(part, lang, controller.signal, companyId);
          if (runId !== activeRun) return;

          if (neural) {
            markStart();
            const played = await playBlob(neural, runId);
            if (played) continue;
          }
          // Lock to the single browser voice for the rest of this reply so two voices never mix
          neuralAvailable = false;
        }

        if (runId !== activeRun) return;
        markStart();
        await speakChunkBrowser(part, lang, lockedBrowserVoice, runId);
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
