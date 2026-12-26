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
    "50 AI replies / month free forever",
    "All world languages + lead capture",
    "WordPress & Shopify plugin included",
    "Powered by AI FLOW badge",
  ],
  limits: { replies: 50, conversations: 25, posts: 0 },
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
      "2,000 AI replies / month",
      "No Powered by AI FLOW badge",
      "Studio neural voice + voice chat",
      "Lead capture & calendar booking",
    ],
    limits: { replies: 2000, conversations: 500, posts: 0 },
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
      "12,000 AI replies / month",
      "Messenger, Instagram & WhatsApp",
      "AI content factory (60 posts/mo)",
      "Shared lead workspace + no branding",
    ],
    limits: { replies: 12000, conversations: 3000, posts: 60 },
    branding: false,
    studioVoice: true,
    featured: true,
  },
] as const;

export function billingPlan(planId: string): BillingPlan | null {
  return BILLING_PLANS.find((plan) => plan.id === planId) ?? null;
}
