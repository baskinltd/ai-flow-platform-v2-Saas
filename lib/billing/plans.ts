export type BillingPlan = {
  id: string;
  name: string;
  priceCents: number;
  currency: string;
  blurb: string;
  includes: readonly string[];
  limits: {
    replies: number;
    conversations: number;
    posts: number;
  };
  branding: boolean;
  studioVoice: boolean;
  featured?: boolean;
};

export const FREE_PLAN: BillingPlan = {
  id: "free",
  name: "Free Dalmatian",
  priceCents: 0,
  currency: "usd",
  blurb: "Install Flo free on WordPress, Shopify, or any site. Upgrade only when you grow.",
  includes: [
    "24/7 AI chat widget — free forever",
    "All world languages + lead capture",
    "WordPress & Shopify plugin included",
    "Powered by AI FLOW badge",
  ],
  limits: { replies: 200, conversations: 100, posts: 0 },
  branding: true,
  studioVoice: false,
};

export const BILLING_PLANS: readonly BillingPlan[] = [
  FREE_PLAN,
  {
    id: "website",
    name: "Website Agent",
    priceCents: 3900,
    currency: "usd",
    blurb: "Remove limits and branding — unlock Flo's studio neural voice and calendar booking.",
    includes: [
      "High-volume 24/7 AI chat & booking",
      "No Powered by AI FLOW badge",
      "Studio neural voice + voice chat",
      "Lead capture & calendar booking",
    ],
    limits: { replies: 4000, conversations: 1000, posts: 0 },
    branding: false,
    studioVoice: true,
  },
  {
    id: "connected",
    name: "Connected Sales",
    priceCents: 9900,
    currency: "usd",
    blurb: "Everything above, plus your social channels and the AI content factory.",
    includes: [
      "Full-scale AI sales across web & social",
      "Messenger, Instagram & WhatsApp",
      "AI content factory (60 posts/mo)",
      "Shared lead workspace + no branding",
    ],
    limits: { replies: 15000, conversations: 5000, posts: 60 },
    branding: false,
    studioVoice: true,
    featured: true,
  },
] as const;

export function billingPlan(planId: string): BillingPlan | null {
  return BILLING_PLANS.find((plan) => plan.id === planId) ?? null;
}
