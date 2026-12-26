import { isTranslitRussian } from "@/components/translit";

const EXPLICIT_LANGUAGE_REQUEST: Array<[RegExp, string]> = [
  [/^\s*(english|in english|speak english|по-английски|на английском)\s*[!?.]*$/i, "English"],
  [/^\s*(russian|in russian|speak russian|русский|по-русски|на русском)\s*[!?.]*$/i, "Russian"],
  [/^\s*(ukrainian|українськ|на украинском|по-украински)\s*[!?.]*$/i, "Ukrainian"],
  [/^\s*(spanish|español|en español|по-испански|на испанском)\s*[!?.]*$/i, "Spanish"],
  [/^\s*(french|français|en français|по-французски|на французском)\s*[!?.]*$/i, "French"],
  [/^\s*(german|deutsch|auf deutsch|по-немецки|на немецком)\s*[!?.]*$/i, "German"],
  [/^\s*(italian|italiano|in italiano)\s*[!?.]*$/i, "Italian"],
  [/^\s*(portuguese|português|em português)\s*[!?.]*$/i, "Portuguese"],
  [/^\s*(turkish|türkçe)\s*[!?.]*$/i, "Turkish"],
  [/^\s*(polish|po polsku|polski)\s*[!?.]*$/i, "Polish"],
  [/^\s*(thai|ภาษาไทย)\s*[!?.]*$/i, "Thai"],
];

/**
 * High-confidence language detection for static fallbacks and conversation
 * language locking. Returns a known language name when clearly detected, or
 * null for short/neutral messages (dates, times, numbers, emails, "ok").
 */
export function detectLanguageName(text: string): string | null {
  const sample = text.trim();
  if (!sample) return null;

  for (const [pattern, lang] of EXPLICIT_LANGUAGE_REQUEST) {
    if (pattern.test(sample)) return lang;
  }

  if (/[іїєґІЇЄҐ]/.test(sample)) return "Ukrainian";
  if (/[әғқңөұүһӘҒҚҢӨҰҮҺ]/.test(sample)) return "Kazakh";
  if (/[ўЎ]/.test(sample)) return "Belarusian";
  if (/[ђјљњћџЂЈЉЊЋЏ]/.test(sample)) return "Serbian";
  if (/[\u0400-\u04FF]/.test(sample)) return "Russian";
  if (isTranslitRussian(sample)) return "Russian, written in Cyrillic";

  if (/[\u0590-\u05ff]/.test(sample)) return "Hebrew";
  if (/[پچژگک]/.test(sample)) return "Persian";
  if (/[\u0600-\u06ff]/.test(sample)) return "Arabic";
  if (/[\u0370-\u03ff]/.test(sample)) return "Greek";
  if (/[\u0900-\u097f]/.test(sample)) return "Hindi";
  if (/[\u0e00-\u0e7f]/.test(sample)) return "Thai";
  if (/[\uac00-\ud7af]/.test(sample)) return "Korean";
  if (/[\u3040-\u30ff]/.test(sample)) return "Japanese";
  if (/[\u4e00-\u9fff]/.test(sample)) return "Chinese";

  if (/[¿¡ñÑ]|\b(hola|gracias|buenos|precio|quiero|puedo|para|como|muy|claro|cita|lunes|martes|miércoles|jueves|viernes)\b/i.test(sample)) return "Spanish";
  if (/[œæçŒÆÇ]|\b(bonjour|merci|salut|prix|voudrais|avec|pour|vous|nous)\b/i.test(sample)) return "French";
  if (/[ß]|\b(hallo|danke|preis|bitte|nicht|oder|und|für|ist|sehr)\b/i.test(sample)) return "German";
  if (/\b(ciao|grazie|prezzo|vorrei|sono|questo|molto|anche|come)\b/i.test(sample)) return "Italian";
  if (/[ãõÃÕ]|\b(olá|obrigad[oa]|preço|você|não|muito|também)\b/i.test(sample)) return "Portuguese";
  if (/[ğışĞİŞ]|\b(merhaba|teşekkür|fiyat|nasıl|evet|için|çok)\b/i.test(sample)) return "Turkish";
  if (/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]|\b(cześć|dziękuję|cena|bardzo|jest|nie)\b/i.test(sample)) return "Polish";

  if (/\b(the|and|for|you|your|can|could|would|please|hello|hi|hey|book|appointment|price|pricing|pay|link|send|help|what|how|when|where|today|tomorrow|thanks|thank)\b/i.test(sample)) {
    return "English";
  }

  return null;
}

/** True when a message carries little/no language signal (e.g. "28 dec", "10:00", "ok", emails, phone numbers). */
function isShortOrNeutral(text: string): boolean {
  const cleaned = text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, " ")
    .replace(/\+?\d[\d\s\-().]{2,}/g, " ")
    .trim();
  if (!cleaned) return true;
  const words = cleaned.split(/\s+/).filter(Boolean);
  return words.length <= 2 && cleaned.length <= 18;
}

function explicitLanguageCommand(text: string): string | null {
  for (const [pattern, lang] of EXPLICIT_LANGUAGE_REQUEST) {
    if (pattern.test(text)) return lang;
  }
  return null;
}

const STRONG_ENGLISH_WORDS =
  /\b(the|and|for|you|your|can|could|would|please|hello|hi|hey|book|appointment|price|pricing|pay|link|send|help|what|how|when|where|today|tomorrow|thanks|thank|want|need|with|from|this|that)\b/gi;

function establishedLanguage(history: Array<{ role: string; text: string }>): string | null {
  const customerTurns = history.filter((t) => t.role === "customer").reverse();
  for (const turn of customerTurns) {
    const lang = detectLanguageName(turn.text);
    if (lang) return lang;
  }
  const agentTurns = history.filter((t) => t.role === "agent" && !t.text.startsWith("[")).reverse();
  for (const turn of agentTurns) {
    const lang = detectLanguageName(turn.text);
    if (lang) return lang;
  }
  return null;
}

/**
 * Determines the exact language instruction for the LLM, locking the active
 * conversation language across short replies, dates, numbers, and Russian
 * Latin translit so the assistant never randomly jumps to English or Spanish.
 */
export function answerLanguage(
  text: string,
  history: Array<{ role: string; text: string }> = [],
): string {
  const sample = text.trim();
  if (!sample) return "the exact same language the customer used";

  const explicit = explicitLanguageCommand(sample);
  if (explicit) return explicit;

  const detectedNow = detectLanguageName(sample);
  const priorLang = history.length > 0 ? establishedLanguage(history) : null;

  // If the conversation is already in Russian (or another non-English language),
  // keep that language when the user writes in Latin translit or a short message
  // with only 1-2 English-looking words (like "pay link", "booking 28 dec", "ok").
  if (priorLang && priorLang !== "English") {
    if (!detectedNow) return priorLang;
    if (detectedNow === "English") {
      const englishHits = sample.match(STRONG_ENGLISH_WORDS)?.length ?? 0;
      if (englishHits < 3 || isShortOrNeutral(sample)) {
        return priorLang;
      }
    }
  }

  if (detectedNow) return detectedNow;
  if (priorLang) return priorLang;

  return "the exact same language as the customer's latest message (and if that message is just a date, time, number, or short confirmation, stay strictly in the same language as the previous turns in the conversation)";
}
