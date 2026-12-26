/**
 * One way to ask a model anything, over a resilient multi-provider, multi-model
 * free-first ladder.
 *
 * Each provider can supply a cascade of fallback models (e.g. multiple free
 * Groq models with independent daily quotas + multiple OpenRouter `:free`
 * models + optional free tiers from Gemini, Cerebras, Mistral, SambaNova, and
 * GitHub Models). When a specific provider:model hits a 429 rate or daily
 * limit, it enters a cooldown so the next request jumps straight to a healthy
 * free model with zero latency wasted.
 */

export type Weight = "light" | "heavy";

export type Ask = {
  system: string;
  user: string;
  temperature?: number;
  maxTokens?: number;
  /** "light" is enough for opening hours and prices. "heavy" earns the big model. */
  weight?: Weight;
};

export type Answer = {
  text: string;
  via: string;
  model: string;
  weight: Weight;
  /** True when every rung admitted it could not answer from what it was given. */
  unsure?: boolean;
};

const REASONING_OPENERS =
  /^\s*(<think>|okay,? (the|so)\b|the user (is |just |wants|asked)|let me (think|see|check)|first,? (i|let)|we need to|i need to (figure|work out|determine))/i;

export function leaksReasoning(text: string) {
  return text.includes("<think>") || REASONING_OPENERS.test(text);
}

export const UNSURE = "[[UNSURE]]";

export const ESCALATION_RULE =
  `If the answer is not in the information above, reply with exactly ${UNSURE} and nothing else. Never guess.`;

class Escalate extends Error {
  constructor(readonly from: string) {
    super(`${from} was unsure`);
  }
}

class RateLimitError extends Error {
  constructor(
    message: string,
    readonly cooldownMs: number,
  ) {
    super(message);
  }
}

export class NoModelAvailable extends Error {
  constructor(public readonly tried: string[]) {
    super(`No model answered. Tried: ${tried.join(" | ")}`);
    this.name = "NoModelAvailable";
  }
}

/* ── routing ─────────────────────────────────────────────────────────── */

const HARD_SIGNS = [
  /(сравн|разниц|почему|как именно|интеграц|подробн|отлича)/i,
  /(счёт|счет|договор|скидк|индивидуальн|под ключ|интегрир)/i,
  /\b(compare|difference|why|explain|integrat|custom|breakdown)/i,
];

/** Sorted locally, so routing costs no latency of its own. */
export function weigh(text: string): Weight {
  const trimmed = text.trim();
  if (trimmed.length > 180) return "heavy";
  if (trimmed.split(/[.!?]/).filter((part) => part.trim()).length > 2) return "heavy";
  if (HARD_SIGNS.some((sign) => sign.test(trimmed))) return "heavy";
  return "light";
}

export function tidyText(text: string) {
  text = text.replace(/[\u202f\u2009\u00a0]/g, " ");
  return text
    .replace(/[—–]/g, "-")
    .replace(/‑/g, "-")
    .replace(/ /g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/* ── per-model rate-limit cooldown ───────────────────────────────────── */

const cooldowns = new Map<string, number>();

function isCoolingDown(key: string) {
  const until = cooldowns.get(key);
  if (!until) return false;
  if (Date.now() >= until) {
    cooldowns.delete(key);
    return false;
  }
  return true;
}

function markCooldown(key: string, ms: number) {
  cooldowns.set(key, Date.now() + ms);
}

function dedupe(items: Array<string | undefined | null>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const item = (raw || "").trim();
    if (!item || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

/* ── providers ───────────────────────────────────────────────────────── */

type Provider = {
  id: string;
  ready: () => boolean;
  models: () => { light: string; heavy: string; fallbacks?: string[] };
  run: (ask: Ask, model: string) => Promise<string>;
};

const GROQ_REASONING_MODELS = /gpt-oss|qwen3|deepseek-r1/i;

/** Anything that speaks the OpenAI chat shape: Groq, OpenRouter, Gemini, Cerebras, Mistral, SambaNova, GitHub, Together. */
function openAiCompatible(id: string, config: {
  url: string;
  key?: string;
  light?: string;
  heavy?: string;
  fallbacks?: string[];
  timeoutMs?: number;
  headers?: Record<string, string>;
}): Provider {
  return {
    id,
    ready: () => Boolean(config.key && config.url && (config.heavy || config.light || config.fallbacks?.length)),
    models: () => ({
      light: config.light || config.heavy || config.fallbacks?.[0] || "",
      heavy: config.heavy || config.light || config.fallbacks?.[0] || "",
      fallbacks: config.fallbacks,
    }),
    async run(ask, model) {
      const body: Record<string, unknown> = {
        model,
        temperature: ask.temperature ?? 0.8,
        max_tokens: Math.max(ask.maxTokens ?? 1800, 600),
        messages: [
          { role: "system", content: ask.system },
          { role: "user", content: ask.user },
        ],
      };

      if (id === "openrouter") {
        body.reasoning = { exclude: true };
      } else if (id === "groq" && GROQ_REASONING_MODELS.test(model)) {
        body.reasoning_format = "hidden";
      }

      const send = () =>
        fetch(config.url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.key}`,
            "Content-Type": "application/json",
            ...config.headers,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(config.timeoutMs ?? 25_000),
        });

      let response = await send();
      // Only wait briefly on transient 503; on 429 move immediately to next free model/provider.
      if (response.status === 503) {
        await new Promise((wake) => setTimeout(wake, 700));
        response = await send();
      }

      const payload = await response.json().catch(() => null);
      if (response.status === 429) {
        const msg = String(payload?.error?.message ?? `${id} 429`);
        const isDaily = /per day|daily|quota|rpd|tpd/i.test(msg);
        throw new RateLimitError(msg, isDaily ? 10 * 60_000 : 60_000);
      }
      if (!response.ok) throw new Error(payload?.error?.message ?? `${id} ${response.status}`);

      const choice = payload?.choices?.[0];
      const text = choice?.message?.content;
      if (!text || !text.trim()) throw new Error(`${id} returned an empty answer`);
      if (leaksReasoning(text)) throw new Error(`${id} leaked its reasoning`);
      if (choice?.finish_reason === "length" && text.length < 40) {
        throw new Error(`${id} ran out of room before answering`);
      }
      return text;
    },
  };
}

/** Anthropic speaks its own shape: system is a top level field, not a message. */
const anthropic: Provider = {
  id: "anthropic",
  ready: () => Boolean(process.env.ANTHROPIC_API_KEY),
  models: () => ({
    light: process.env.ANTHROPIC_LIGHT_MODEL || "claude-haiku-4-5-20251001",
    heavy: process.env.ANTHROPIC_MODEL || "claude-sonnet-5",
  }),
  async run(ask, model) {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": process.env.ANTHROPIC_API_KEY as string,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        max_tokens: Math.max(ask.maxTokens ?? 1800, 400),
        temperature: ask.temperature ?? 0.8,
        system: ask.system,
        messages: [{ role: "user", content: ask.user }],
      }),
      signal: AbortSignal.timeout(45_000),
    });

    const payload = await response.json().catch(() => null);
    if (response.status === 429) {
      throw new RateLimitError(payload?.error?.message ?? "anthropic 429", 60_000);
    }
    if (!response.ok) throw new Error(payload?.error?.message ?? `anthropic ${response.status}`);
    const text = (payload?.content ?? [])
      .filter((block: { type: string }) => block.type === "text")
      .map((block: { text: string }) => block.text)
      .join("");
    if (!text.trim()) throw new Error("anthropic returned an empty answer");
    return text;
  },
};

const OLLAMA_URL = process.env.OLLAMA_URL || "http://127.0.0.1:11434";
let localModelCache: { at: number; name: string | null } | null = null;

async function firstLocalModel(): Promise<string | null> {
  if (localModelCache && Date.now() - localModelCache.at < 30_000) return localModelCache.name;
  try {
    const response = await fetch(`${OLLAMA_URL}/api/tags`, { signal: AbortSignal.timeout(2_500) });
    const payload = response.ok ? ((await response.json()) as { models?: { name: string }[] }) : null;
    const name = payload?.models?.[0]?.name ?? null;
    localModelCache = { at: Date.now(), name };
    return name;
  } catch {
    localModelCache = { at: Date.now(), name: null };
    return null;
  }
}

const ollama: Provider = {
  id: "ollama",
  ready: () => Boolean(process.env.OLLAMA_URL || process.env.OLLAMA_MODEL),
  models: () => {
    const name = process.env.OLLAMA_MODEL || "";
    return { light: name, heavy: name };
  },
  async run(ask, model) {
    const name = model || (await firstLocalModel());
    if (!name) throw new Error("no local model pulled");

    const response = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: name,
        stream: false,
        options: { temperature: ask.temperature ?? 0.8, num_predict: ask.maxTokens ?? 1800 },
        messages: [
          { role: "system", content: ask.system },
          { role: "user", content: ask.user },
        ],
      }),
      signal: AbortSignal.timeout(120_000),
    });

    const payload = await response.json().catch(() => null);
    if (!response.ok) throw new Error(payload?.error ?? `ollama ${response.status}`);
    const text = payload?.message?.content;
    if (!text || !text.trim()) throw new Error("ollama returned an empty answer");
    return text;
  },
};

function registry(): Record<string, Provider> {
  return {
    // Groq free tier grants separate daily quotas per model (1,000 to 14,400 RPD each).
    groq: openAiCompatible("groq", {
      url: "https://api.groq.com/openai/v1/chat/completions",
      key: process.env.GROQ_API_KEY,
      light: process.env.GROQ_LIGHT_MODEL || "llama-3.3-70b-versatile",
      heavy: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
      fallbacks: [
        "llama-3.3-70b-versatile",
        "llama-3.1-8b-instant",
        "meta-llama/llama-4-scout-17b-16e-instruct",
        "openai/gpt-oss-20b",
        "qwen/qwen3-32b",
      ],
    }),
    // OpenRouter free models pool ($0). Never falls back to a paid model automatically.
    openrouter: openAiCompatible("openrouter", {
      url: "https://openrouter.ai/api/v1/chat/completions",
      key: process.env.OPENROUTER_API_KEY,
      light: process.env.OPENROUTER_LIGHT_MODEL || "google/gemma-4-26b-a4b-it:free",
      heavy: process.env.OPENROUTER_MODEL || "meta-llama/llama-3.3-70b-instruct:free",
      fallbacks: [
        "openrouter/free",
        "google/gemma-4-26b-a4b-it:free",
        "meta-llama/llama-3.3-70b-instruct:free",
        "mistralai/mistral-small-3.1-24b-instruct:free",
        "openai/gpt-oss-20b:free",
      ],
      headers: {
        "HTTP-Referer": process.env.PUBLIC_SITE_URL || "https://www.aiflow.today",
        "X-Title": "AI FLOW",
      },
    }),
    // Google AI Studio free tier (OpenAI-compatible endpoint).
    gemini: openAiCompatible("gemini", {
      url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      key: process.env.GEMINI_API_KEY || process.env.GeminiAPIKey || process.env.GOOGLE_AI_API_KEY,
      light: process.env.GEMINI_LIGHT_MODEL || "gemini-2.5-flash-lite",
      heavy: process.env.GEMINI_MODEL || "gemini-2.5-flash",
      fallbacks: ["gemini-2.5-flash-lite", "gemini-2.5-flash", "gemini-2.0-flash"],
    }),
    // Cerebras Cloud free tier (up to 14,400 RPD on Llama 3.1/3.3).
    cerebras: openAiCompatible("cerebras", {
      url: "https://api.cerebras.ai/v1/chat/completions",
      key: process.env.CEREBRAS_API_KEY,
      light: process.env.CEREBRAS_LIGHT_MODEL || "llama3.1-8b",
      heavy: process.env.CEREBRAS_MODEL || "llama-3.3-70b",
      fallbacks: ["llama-3.3-70b", "llama3.1-8b"],
    }),
    // Mistral La Plateforme free Experiment tier.
    mistral: openAiCompatible("mistral", {
      url: "https://api.mistral.ai/v1/chat/completions",
      key: process.env.MISTRAL_API_KEY,
      light: process.env.MISTRAL_LIGHT_MODEL || "mistral-small-latest",
      heavy: process.env.MISTRAL_MODEL || "mistral-small-latest",
      fallbacks: ["mistral-small-latest", "open-mistral-nemo"],
    }),
    // SambaNova Cloud free tier.
    sambanova: openAiCompatible("sambanova", {
      url: "https://api.sambanova.ai/v1/chat/completions",
      key: process.env.SAMBANOVA_API_KEY,
      light: process.env.SAMBANOVA_LIGHT_MODEL || "Meta-Llama-3.1-8B-Instruct",
      heavy: process.env.SAMBANOVA_MODEL || "Meta-Llama-3.3-70B-Instruct",
      fallbacks: ["Meta-Llama-3.3-70B-Instruct", "Meta-Llama-3.1-8B-Instruct"],
    }),
    // GitHub Models free tier (uses a GitHub PAT with models:read).
    github: openAiCompatible("github", {
      url: "https://models.inference.ai.azure.com/chat/completions",
      key: process.env.GITHUB_MODELS_TOKEN,
      light: process.env.GITHUB_LIGHT_MODEL || "gpt-4o-mini",
      heavy: process.env.GITHUB_MODEL || "gpt-4o-mini",
      fallbacks: ["gpt-4o-mini", "Llama-3.3-70B-Instruct"],
    }),
    together: openAiCompatible("together", {
      url: "https://api.together.xyz/v1/chat/completions",
      key: process.env.TOGETHER_API_KEY,
      light: process.env.TOGETHER_LIGHT_MODEL,
      heavy: process.env.TOGETHER_MODEL,
    }),
    anthropic,
    custom: openAiCompatible("custom", {
      url: process.env.CUSTOM_MODEL_URL || "",
      key: process.env.CUSTOM_MODEL_KEY,
      light: process.env.CUSTOM_LIGHT_MODEL,
      heavy: process.env.CUSTOM_MODEL,
    }),
    ollama,
  };
}

const FREE_BACKUP_PROVIDERS = ["groq", "openrouter", "gemini", "cerebras", "mistral", "sambanova", "github"];

function order(): string[] {
  const configured = (process.env.MODEL_PROVIDERS || "groq,openrouter,gemini,cerebras,mistral,sambanova,github")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  const known = registry();
  // Always append any other configured free backup provider even if MODEL_PROVIDERS only lists groq,openrouter.
  return dedupe([...configured, ...FREE_BACKUP_PROVIDERS]).filter((id) => id in known);
}

export async function ask(request: Ask): Promise<Answer> {
  const weight = request.weight ?? "light";
  const known = registry();
  const tried: string[] = [];
  const unsureFrom: string[] = [];

  const lightOnly = (process.env.MODEL_LIGHT_ONLY || "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);

  for (const id of order()) {
    const provider = known[id];
    if (!provider.ready()) {
      tried.push(`${id}: not configured`);
      continue;
    }
    if (weight === "heavy" && lightOnly.includes(id)) {
      tried.push(`${id}: skipped, heavy question`);
      continue;
    }

    const spec = provider.models();
    const candidates = dedupe([
      weight === "light" ? spec.light : spec.heavy,
      weight === "light" ? spec.heavy : spec.light,
      ...(spec.fallbacks ?? []),
    ]);

    for (const model of candidates) {
      const slot = `${id}:${model}`;
      if (isCoolingDown(slot)) {
        tried.push(`${slot}: cooling down`);
        continue;
      }
      try {
        const text = await provider.run(request, model);
        if (text.includes(UNSURE)) throw new Escalate(slot);
        return { text, via: id, model: model || "auto", weight };
      } catch (error) {
        if (error instanceof Escalate) {
          tried.push(`${slot}: unsure, escalated`);
          unsureFrom.push(id);
          // Escalate to the next provider rather than retrying smaller siblings on the same provider.
          break;
        }
        if (error instanceof RateLimitError) {
          markCooldown(slot, error.cooldownMs);
          tried.push(`${slot}: rate limited (${Math.round(error.cooldownMs / 1000)}s cooldown)`);
          continue;
        }
        tried.push(`${slot}: ${error instanceof Error ? error.message.slice(0, 90) : "failed"}`);
      }
    }
  }

  if (unsureFrom.length) {
    return {
      text: "",
      via: unsureFrom[unsureFrom.length - 1],
      model: "unsure",
      weight,
      unsure: true,
    };
  }

  throw new NoModelAvailable(tried);
}

/** What the workspace can show about which brains are reachable. */
export async function modelStatus() {
  const known = registry();
  const local = await firstLocalModel();
  return {
    order: order(),
    providers: order().map((id) => ({
      id,
      configured: id === "ollama" ? Boolean(local) : known[id].ready(),
      light: id === "ollama" ? local : known[id].models().light,
      heavy: id === "ollama" ? local : known[id].models().heavy,
    })),
  };
}
