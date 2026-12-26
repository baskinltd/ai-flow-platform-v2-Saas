export * from "./options";
import { INDUSTRIES, TONES, GOALS, DEFAULT_HOURS, type Settings } from "./options";
import { dataFile } from "@/lib/data-dir";
import { readJson, writeJson, withFileLock } from "@/lib/json-store";

const FILE = dataFile("settings.json");

export function defaults(companyId: string): Settings {
  return {
    companyId,
    companyName: "",
    industry: INDUSTRIES[0],
    website: "",
    phone: "",
    assistantName: "Flo",
    ttsVoice: "Aoede",
    tone: TONES[0],
    goal: GOALS[0],
    welcome: "Hi. What can I help you with today?",
    leadQuestion: "What is the best phone number or email to reach you?",
    businessDescription: "",
    openingHours: DEFAULT_HOURS,
    slotMinutes: 60,
    timezone: "Europe/London",
    bookingEnabled: true,
    contentAuto: false,
    contentPerWeek: 7,
    stripePaymentUrl: "",
    paymentButtonLabel: "Pay securely with Stripe",
    paymentCatalog: "",
    requirePaymentBeforeBooking: false,
    bookingDepositAmount: 0,
    bookingDepositCurrency: "usd",
    updatedAt: new Date().toISOString(),
  };
}

const readAll = () => readJson<Record<string, Settings>>(FILE, {});

/** Older records predate opening hours, so read through the defaults. */
export async function getSettings(companyId: string) {
  const stored = (await readAll())[companyId];
  return stored ? { ...defaults(companyId), ...stored } : defaults(companyId);
}

export async function saveSettings(settings: Settings) {
  return withFileLock(FILE, async () => {
    const all = await readAll();
    all[settings.companyId] = { ...settings, updatedAt: new Date().toISOString() };
    await writeJson(FILE, all);
    return all[settings.companyId];
  });
}
