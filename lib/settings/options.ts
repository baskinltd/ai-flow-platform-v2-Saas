/** Client safe. The store next door touches the filesystem and cannot be imported into a browser bundle. */
export const INDUSTRIES = [
  "Beauty and salon",
  "Dental and medical",
  "Auto service",
  "Fitness and wellness",
  "Home services",
  "Restaurant and cafe",
  "Retail",
  "Professional services",
  "Other",
] as const;

export const TONES = ["Friendly", "Direct", "Formal", "Warm"] as const;
export const GOALS = ["Capture leads", "Book appointments", "Answer questions", "Qualify and hand over"] as const;
export const VOICE_OPTIONS = [
  { id: "Aoede", label: "Aoede — Gentle, warm female (Recommended)" },
  { id: "Leda", label: "Leda — Soft, youthful friendly female" },
  { id: "Kore", label: "Kore — Clear, calm female" },
  { id: "Puck", label: "Puck — Playful, friendly male" },
  { id: "Charon", label: "Charon — Warm, confident male" },
  { id: "Fenrir", label: "Fenrir — Lively, energetic male" },
  { id: "Enceladus", label: "Enceladus — Soft, calm male" },
] as const;

/** Wall-clock opening times for one day, or null when the business is shut. */
export type DayHours = { open: string; close: string } | null;

export type OpeningHours = {
  mon: DayHours; tue: DayHours; wed: DayHours;
  thu: DayHours; fri: DayHours; sat: DayHours; sun: DayHours;
};

export const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type DayKey = (typeof DAY_KEYS)[number];

export const DEFAULT_HOURS: OpeningHours = {
  mon: { open: "09:00", close: "18:00" },
  tue: { open: "09:00", close: "18:00" },
  wed: { open: "09:00", close: "18:00" },
  thu: { open: "09:00", close: "18:00" },
  fri: { open: "09:00", close: "18:00" },
  sat: null,
  sun: null,
};

export type Settings = {
  companyId: string;
  companyName: string;
  industry: string;
  website: string;
  phone: string;
  assistantName: string;
  /** Studio Gemini neural voice name (e.g. Aoede, Leda, Kore, Puck). */
  ttsVoice?: string;
  tone: string;
  goal: string;
  welcome: string;
  leadQuestion: string;
  businessDescription: string;
  /** Everything the agent needs to offer a real time rather than a vague one. */
  openingHours: OpeningHours;
  slotMinutes: number;
  timezone: string;
  bookingEnabled: boolean;
  /** The content factory tops the queue up on its own when this is on. */
  contentAuto: boolean;
  contentPerWeek: number;
  /** Store's own Stripe Payment Link(s) so Flo can send checkout buttons directly in chat. */
  stripePaymentUrl?: string;
  paymentButtonLabel?: string;
  paymentCatalog?: string;
  /** When enabled, chat bookings hold the slot for 15 min and confirm only after Stripe payment. */
  requirePaymentBeforeBooking?: boolean;
  /** Deposit/booking price in whole currency units (e.g. 29 or 39) for automatic Stripe Checkout. */
  bookingDepositAmount?: number;
  bookingDepositCurrency?: string;
  updatedAt: string;
};
