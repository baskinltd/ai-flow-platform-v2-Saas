import { withFileLock, readJson, writeJson } from "@/lib/json-store";
import { safeRecord } from "@/lib/activity";
import { dataFile } from "@/lib/data-dir";

export type LeadStatus = "new" | "in_progress" | "converted" | "lost";
export const SOURCES = ["website", "facebook", "instagram", "whatsapp", "demo"] as const;
export type Source = (typeof SOURCES)[number];

export type Lead = {
  id: string;
  companyId: string;
  name: string;
  email: string;
  phone: string;
  source: Source;
  topic?: string;
  message: string;
  history?: string;
  status: LeadStatus;
  createdAt: string;
};

const FILE = dataFile("leads.json");

const readAll = () => readJson<Lead[]>(FILE, []);

const writeAll = (items: Lead[]) => writeJson(FILE, items);

export async function listLeads(companyId: string) {
  return (await readAll())
    .filter((lead) => lead.companyId === companyId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function saveLead(lead: Lead) {
  // saveLead
  return withFileLock(FILE, async () => {
  const all = await readAll();
  const index = all.findIndex((entry) => entry.id === lead.id);
  if (index === -1) all.unshift(lead);
  else all[index] = lead;
  await writeAll(all);
  return lead;
  });
}

export function setStatus(id: string, status: LeadStatus) {
  return updateLead(id, { status });
}

export function updateLead(
  id: string,
  patch: Partial<Pick<Lead, "name" | "phone" | "email" | "topic" | "message" | "history" | "status">>,
) {
  return withFileLock(FILE, async () => {
    const all = await readAll();
    const lead = all.find((entry) => entry.id === id);
    if (!lead) return null;
    if (typeof patch.name === "string") lead.name = patch.name.trim().slice(0, 120);
    if (typeof patch.phone === "string") lead.phone = patch.phone.trim().slice(0, 40);
    if (typeof patch.email === "string") lead.email = patch.email.trim().slice(0, 254);
    if (typeof patch.topic === "string") lead.topic = patch.topic.trim().slice(0, 300);
    if (typeof patch.message === "string") lead.message = patch.message.trim().slice(0, 2000);
    if (typeof patch.history === "string") lead.history = patch.history.slice(0, 4000);
    if (patch.status) lead.status = patch.status;
    await writeAll(all);
    return lead;
  });
}

const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/;
const PHONE = /(\+?\d[\d\s().-]{7,}\d)/;

/**
 * Pulls contact details out of what a visitor typed. A conversation that leaves
 * an email or a phone number is a lead, and losing it is the one failure the
 * product cannot afford.
 */
export function detectContact(text: string) {
  const email = text.match(EMAIL)?.[0] ?? "";
  const phone = text.match(PHONE)?.[0]?.trim() ?? "";
  return { email, phone, found: Boolean(email || phone) };
}

const NAME_PATTERNS = [
  /(?:my name is|i am|i'm|this is|call me)\s+([A-Za-zА-Яа-яЁёІіЇїЄє\u0590-\u05ff'-]{2,28}(?:\s+[A-Za-zА-Яа-яЁёІіЇїЄє\u0590-\u05ff'-]{2,28})?)/i,
  /(?:меня зовут|я\s+[-—]?\s*|имя[:\s]+)\s*([А-Яа-яЁёA-Za-z'-]{2,28}(?:\s+[А-Яа-яЁёA-Za-z'-]{2,28})?)/i,
];

const NOT_A_NAME = /^(yes|no|ok|okay|hi|hello|hey|thanks|thank you|english|russian|book|booking|appointment|pay|payment|stripe|today|tomorrow|да|нет|ок|привет|здравствуйте|спасибо|запись|прием|приём|оплата|завтра|сегодня)$/i;

export function detectName(text: string, askedForName = false): string {
  const clean = text.replace(EMAIL, "").replace(PHONE, "").replace(/[^\p{L}\s'-]/gu, " ").replace(/\s+/g, " ").trim();
  for (const re of NAME_PATTERNS) {
    const m = text.match(re);
    if (m?.[1]) {
      const candidate = m[1].trim().replace(/[.,!?]+$/, "");
      if (candidate.length >= 2 && !NOT_A_NAME.test(candidate)) return candidate.slice(0, 80);
    }
  }
  if (askedForName && clean.length >= 2 && clean.length <= 40) {
    const words = clean.split(/\s+/).filter(Boolean);
    if (words.length >= 1 && words.length <= 2 && words.every((w) => !NOT_A_NAME.test(w))) {
      return words.map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
    }
  }
  return "";
}

/** Same person, same conversation: update rather than pile up duplicates. */
export function captureLead(input: {
  companyId: string;
  email?: string;
  phone?: string;
  name?: string;
  topic?: string;
  history?: string;
  message: string;
  source: Source;
}) {
  // captureLead
  return withFileLock(FILE, async () => {
  const all = await readAll();
  const match = all.find(
    (lead) =>
      lead.companyId === input.companyId &&
      ((input.email && lead.email === input.email) || (input.phone && lead.phone === input.phone)),
  );

  if (match) {
    if (input.message && !match.message.includes(input.message)) {
      match.message = `${match.message}\n${input.message}`.slice(-2000);
    }
    if (input.name && (!match.name || match.name.startsWith("+"))) match.name = input.name.slice(0, 120);
    if (input.topic) match.topic = input.topic.slice(0, 300);
    if (input.history) match.history = input.history.slice(-4000);
    if (input.email && !match.email) match.email = input.email;
    if (input.phone && !match.phone) match.phone = input.phone;
    await writeAll(all);
    return { lead: match, isNew: false };
  }

  const lead: Lead = {
    id: crypto.randomUUID(),
    companyId: input.companyId,
    name: input.name?.slice(0, 120) ?? "",
    email: input.email?.slice(0, 254) ?? "",
    phone: input.phone?.slice(0, 40) ?? "",
    source: input.source,
    ...(input.topic ? { topic: input.topic.slice(0, 300) } : {}),
    message: input.message.slice(0, 2000),
    ...(input.history ? { history: input.history.slice(-4000) } : {}),
    status: "new",
    createdAt: new Date().toISOString(),
  };
  all.unshift(lead);
  await writeAll(all);

  safeRecord({
    companyId: input.companyId,
    kind: "lead.captured",
    level: "success",
    title: `New lead from ${input.source}`,
    detail: [lead.name, lead.email, lead.phone].filter(Boolean).join(" · ") || undefined,
  });

  return { lead, isNew: true };
  });
}
