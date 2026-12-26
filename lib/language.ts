import { isTranslitRussian } from "@/components/translit";

/**
 * High-confidence language detection for static fallbacks (such as busyReply).
 * Returns a known language name when clearly detected, or null when unknown.
 */
export function detectLanguageName(text: string): string | null {
  const sample = text.trim();
  if (!sample) return null;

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

  if (/[¿¡ñÑ]|\b(hola|gracias|buenos|precio|quiero|puedo|para|como|muy)\b/i.test(sample)) return "Spanish";
  if (/[œæçŒÆÇ]|\b(bonjour|merci|salut|prix|voudrais|avec|pour|vous|nous)\b/i.test(sample)) return "French";
  if (/[ß]|\b(hallo|danke|preis|bitte|nicht|oder|und|für|ist|sehr)\b/i.test(sample)) return "German";
  if (/\b(ciao|grazie|prezzo|vorrei|sono|questo|molto|anche|come)\b/i.test(sample)) return "Italian";
  if (/[ãõÃÕ]|\b(olá|obrigad[oa]|preço|você|não|muito|também)\b/i.test(sample)) return "Portuguese";
  if (/[ğışĞİŞ]|\b(merhaba|teşekkür|fiyat|nasıl|evet|için|çok)\b/i.test(sample)) return "Turkish";
  if (/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]|\b(cześć|dziękuję|cena|bardzo|jest|nie)\b/i.test(sample)) return "Polish";

  return null;
}

/**
 * Determines the language instruction for the LLM.
 *
 * Keeps explicit guards where models historically guessed wrong (e.g. Russian
 * written in Latin translit -> reply in Russian Cyrillic, Ukrainian Cyrillic vs
 * Russian Cyrillic), and otherwise instructs the model to reply natively in
 * WHATEVER language the customer used — supporting every language in the world
 * instead of forcing unlisted languages back to English.
 */
export function answerLanguage(text: string): string {
  const sample = text.trim();
  if (!sample) return "the exact same language the customer used";

  if (/[іїєґІЇЄҐ]/.test(sample)) return "Ukrainian";
  if (/[әғқңөұүһӘҒҚҢӨҰҮҺ]/.test(sample)) return "Kazakh";
  if (/[ўЎ]/.test(sample)) return "Belarusian";
  if (/[ђјљњћџЂЈЉЊЋЏ]/.test(sample)) return "Serbian";
  if (isTranslitRussian(sample)) return "Russian, written in Cyrillic";

  return "the exact same language and script the customer used in their latest message (never switch to English or a related language unless they wrote in English)";
}
