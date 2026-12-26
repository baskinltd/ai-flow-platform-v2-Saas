import { readJson, withFileLock, writeJson } from "@/lib/json-store";
import { dataFile } from "@/lib/data-dir";
import { billingPlan, FREE_PLAN, type BillingPlan } from "./plans";
import { subscriptionFor } from "./store";

type UsageRecord = {
  companyId: string;
  month: string;
  replies: number;
  updatedAt: string;
};

const FILE = dataFile("usage.json");

export function currentMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

export async function monthlyRepliesUsed(companyId: string, month = currentMonth()): Promise<number> {
  const all = await readJson<UsageRecord[]>(FILE, []);
  return all.find((entry) => entry.companyId === companyId && entry.month === month)?.replies ?? 0;
}

export async function recordReplyUsage(companyId: string, month = currentMonth()): Promise<number> {
  return withFileLock(FILE, async () => {
    const all = await readJson<UsageRecord[]>(FILE, []);
    const index = all.findIndex((entry) => entry.companyId === companyId && entry.month === month);
    const now = new Date().toISOString();
    if (index === -1) {
      all.push({ companyId, month, replies: 1, updatedAt: now });
      await writeJson(FILE, all);
      return 1;
    }
    const next = all[index].replies + 1;
    all[index] = { ...all[index], replies: next, updatedAt: now };
    await writeJson(FILE, all);
    return next;
  });
}

export type QuotaState = {
  plan: BillingPlan;
  isPaid: boolean;
  isHouse: boolean;
  month: string;
  repliesUsed: number;
  repliesLimit: number;
  remaining: number;
  limitReached: boolean;
  showBranding: boolean;
  studioVoice: boolean;
};

export async function getQuotaState(companyId: string, { isHouse = false }: { isHouse?: boolean } = {}): Promise<QuotaState> {
  const month = currentMonth();
  if (isHouse) {
    return {
      plan: billingPlan("connected") ?? FREE_PLAN,
      isPaid: true,
      isHouse: true,
      month,
      repliesUsed: 0,
      repliesLimit: Number.MAX_SAFE_INTEGER,
      remaining: Number.MAX_SAFE_INTEGER,
      limitReached: false,
      showBranding: false,
      studioVoice: true,
    };
  }

  const [subscription, used] = await Promise.all([
    subscriptionFor(companyId),
    monthlyRepliesUsed(companyId, month),
  ]);

  const activePaid =
    subscription && (subscription.status === "active" || subscription.status === "trialing")
      ? billingPlan(subscription.planId)
      : null;

  const plan = activePaid && activePaid.priceCents > 0 ? activePaid : FREE_PLAN;
  const isPaid = plan.priceCents > 0;
  const repliesLimit = plan.limits.replies;
  const remaining = Math.max(0, repliesLimit - used);

  return {
    plan,
    isPaid,
    isHouse: false,
    month,
    repliesUsed: used,
    repliesLimit,
    remaining,
    limitReached: used >= repliesLimit,
    showBranding: plan.branding,
    studioVoice: plan.studioVoice,
  };
}
