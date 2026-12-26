import { NextResponse } from "next/server";
import { captureLead, detectContact, detectName } from "@/lib/leads/store";
import { appendTurn, recentTurns } from "@/lib/conversations/store";
import { getSettings } from "@/lib/settings/store";
import { ask, weigh, tidyText, ESCALATION_RULE, UNSURE, NoModelAvailable } from "@/lib/model";
import { safeRecord } from "@/lib/activity";
import { answerLanguage, detectLanguageName } from "@/lib/language";
import { busyReply } from "@/lib/busy";
import { houseCompanyId } from "@/lib/workspace/store";
import { HOUSE_ABOUT, HOUSE_PREFIX, seedHouseWorkspace } from "@/lib/workspace/seed";
import { freeSlots } from "@/lib/booking/slots";
import { confirmBooking, holdBookingForPayment, bookingLine, BOOK_MARK, ANY_MARK } from "@/lib/booking/confirm";
import { publicUrl } from "@/lib/public-url";
import { checkRateLimit } from "@/lib/rate-limit";
import { getQuotaState, recordReplyUsage } from "@/lib/billing/usage";

const PAY_MARK = /\[\[PAY:([^|\]]+)\|([^\]]+)\]\]/;

function extractAllowedPayUrls(settings: { stripePaymentUrl?: string; paymentCatalog?: string }, isHouse: boolean): string[] {
  const urls = new Set<string>();
  if (isHouse) urls.add("/billing");
  if (settings.stripePaymentUrl?.startsWith("https://")) {
    urls.add(settings.stripePaymentUrl.trim());
  }
  const catalogMatches = settings.paymentCatalog?.match(/https:\/\/[^\s)]+/g) ?? [];
  for (const raw of catalogMatches) {
    try {
      const parsed = new URL(raw.replace(/[.,;]+$/, ""));
      if (parsed.protocol === "https:") urls.add(parsed.toString());
    } catch {
      // ignore invalid URL
    }
  }
  return [...urls];
}

const PAY_INTENT = /\b(pay|payment|stripe|buy|checkout|subscribe|subscription|upgrade|billing|plan|plans|price|pricing|оплат|купит|подпис|тариф|цен[аыу])\b/i;

function resolvePaymentLink(
  rawText: string,
  userMessage: string,
  allowedUrls: string[],
  defaultLabel: string,
): { text: string; paymentLink?: { label: string; url: string } } {
  const marker = rawText.match(PAY_MARK);
  let paymentLink: { label: string; url: string } | undefined;

  if (marker) {
    const label = marker[1].trim().slice(0, 80) || defaultLabel;
    const candidate = marker[2].trim();
    if (allowedUrls.includes(candidate)) {
      paymentLink = { label, url: candidate };
    } else if (allowedUrls.length === 1) {
      paymentLink = { label, url: allowedUrls[0] };
    }
  }

  // Also detect if the model pasted one of the exact configured URLs directly
  if (!paymentLink) {
    for (const url of allowedUrls) {
      if (url.startsWith("https://") && rawText.includes(url)) {
        paymentLink = { label: defaultLabel, url };
        break;
      }
    }
  }

  // Safety net: if the user explicitly asked to pay/subscribe and the workspace has
  // a configured Stripe checkout link, always surface the clickable Stripe button.
  if (!paymentLink && allowedUrls.length > 0 && PAY_INTENT.test(userMessage)) {
    paymentLink = { label: defaultLabel, url: allowedUrls[0] };
  }

  const cleaned = rawText
    .replace(PAY_MARK, "")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/billing)\)/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { text: cleaned, paymentLink };
}

const LIMIT_MESSAGES: Record<string, string> = {
  Russian: "Лимит бесплатных AI-ответов на этот месяц исчерпан. Оставьте ваш телефон или email — команда свяжется с вами, а владелец сайта может снять лимит в AI FLOW.",
  "Russian, written in Cyrillic": "Лимит бесплатных AI-ответов на этот месяц исчерпан. Оставьте ваш телефон или email — команда свяжется с вами, а владелец сайта может снять лимит в AI FLOW.",
  Ukrainian: "Місячний ліміт безкоштовних AI-відповідей вичерпано. Залиште телефон або email, і команда зв’яжеться з вами.",
  Spanish: "Se alcanzó el límite mensual gratuito de respuestas de IA. Deja tu teléfono o correo y el equipo te responderá pronto.",
  French: "La limite mensuelle gratuite de réponses IA est atteinte. Laissez votre téléphone ou e-mail et l'équipe vous recontactera.",
  German: "Das kostenlose Monatslimit für KI-Antworten wurde erreicht. Hinterlassen Sie Telefon oder E-Mail, das Team meldet sich bald.",
  Italian: "Il limite mensile gratuito di risposte IA è stato raggiunto. Lascia telefono o email e il team ti ricontatterà presto.",
  English: "This site has reached its free monthly AI reply limit. Leave your phone number or email and the team will get right back to you.",
};

/** One short line, in the customer's own language, when a person has to take over. */
async function handover(question: string, leadQuestion: string) {
  const fallback = leadQuestion || "What is the best phone number or email to reach you?";
  try {
    const written = await ask({
      system: [
        "Write one short reply to a customer whose question the assistant cannot answer.",
        "Say a colleague will come back to them, then ask for a phone number or an email.",
        "Two sentences at most. Reply in the same language the customer used. No apology, no preamble.",
      ].join("\n"),
      user: question,
      temperature: 0.3,
      maxTokens: 400,
      weight: "light",
    });
    return tidyText(written.text.replaceAll(UNSURE, "")).slice(0, 400) || fallback;
  } catch {
    return fallback;
  }
}

export async function POST(request: Request) {
  const limit = checkRateLimit(request, "chat", { limit: 30, windowMs: 60_000 });
  if (!limit.ok) {
    return NextResponse.json(
      { message: "Too many messages in a short time. Please wait a moment and try again." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 4_000) return NextResponse.json({ message: "Message is too large." }, { status: 413 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Invalid request." }, { status: 400 });
  }

  const payload = body as { message?: unknown; companyId?: unknown; visitorId?: unknown };
  const message = typeof payload?.message === "string" ? payload.message.trim().slice(0, 600) : "";
  // no company id means the widget on our own site, which belongs to the house
  const isHouse = !(typeof payload?.companyId === "string" && payload.companyId);
  const companyId = isHouse ? await houseCompanyId() : (payload.companyId as string).slice(0, 80);
  const visitorId = typeof payload?.visitorId === "string" ? payload.visitorId.slice(0, 80) : "anonymous";

  if (message.length < 2) return NextResponse.json({ message: "Enter a question and try again." }, { status: 422 });

  const now = new Date().toISOString();
  await appendTurn({ companyId, visitorId, turn: { role: "customer", text: message, at: now } }).catch(() => {});

  // a visitor who leaves contact details is a lead, whatever the agent answers next
  const contact = detectContact(message);
  if (contact.found) {
    const captured = await captureLead({
      companyId,
      email: contact.email || undefined,
      phone: contact.phone || undefined,
      message,
      source: "website",
    }).catch(() => null);
    if (captured) {
      await appendTurn({
        companyId,
        visitorId,
        turn: { role: "agent", text: "[contact captured]", at: now },
        leadId: captured.lead.id,
      }).catch(() => {});
    }
  }

  if (isHouse) {
    await seedHouseWorkspace().catch(() => false);
  }

  // Enforce smart monthly reply quota for non-house workspaces after capturing
  // any contact details above, so a business never misses a lead.
  const quota = await getQuotaState(companyId, { isHouse });
  if (quota.limitReached) {
    const langName = detectLanguageName(message);
    const reply = (langName && LIMIT_MESSAGES[langName]) || LIMIT_MESSAGES.English;
    safeRecord({
      companyId,
      kind: "billing.limit_reached",
      level: "warn",
      title: `Monthly ${quota.plan.name} limit reached (${quota.repliesUsed}/${quota.repliesLimit})`,
      detail: "Upgrade in Billing to unlock unlimited-feel capacity, studio voice, and remove branding.",
    });
    return NextResponse.json({
      reply,
      limitReached: true,
      plan: quota.plan.id,
      upgradeUrl: "/billing",
    });
  }

  const rawSettings = await getSettings(companyId);
  const needsHouseFallback =
    isHouse &&
    (!rawSettings.businessDescription ||
      (rawSettings.businessDescription.startsWith(HOUSE_PREFIX) &&
        rawSettings.businessDescription !== HOUSE_ABOUT));
  const settings = needsHouseFallback
    ? {
        ...rawSettings,
        companyName: rawSettings.companyName || "AI FLOW",
        assistantName: rawSettings.assistantName || "Flo",
        businessDescription: HOUSE_ABOUT,
      }
    : rawSettings;

  // everything before this message, so the agent stops repeating itself
  const history = await recentTurns(companyId, visitorId, 10).catch(() => []);

  // Contact details given three turns ago are still given. Reading only the
  // current message is why the agent asked Anna for a phone number she had
  // already typed, and why the booking was saved without her name.
  const known = history
    .filter((turn) => turn.role === "customer")
    .map((turn) => detectContact(turn.text))
    .reduce(
      (all, one) => ({
        email: all.email || one.email,
        phone: all.phone || one.phone,
        found: all.found || one.found,
      }),
      { email: contact.email, phone: contact.phone, found: contact.found },
    );

  // Extract the customer's name, visit topic/service, and readable chat transcript
  // so CRM /leads always shows WHO the client is and WHAT they want (never a bare phone number).
  let detectedCustomerName = "";
  for (let i = 0; i < history.length; i++) {
    const t = history[i];
    if (t.role !== "customer") continue;
    const prevAgent = i > 0 && history[i - 1].role === "agent" ? history[i - 1].text : "";
    const askedName = /name|зовут|имя|как к вам/i.test(prevAgent);
    const n = detectName(t.text, askedName);
    if (n) detectedCustomerName = n;
  }
  const topicParts = history
    .filter((t) => t.role === "customer")
    .map((t) => t.text.trim())
    .filter((txt) => {
      const stripped = txt.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "").replace(/\+?\d[\d\s().-]{7,}\d/g, "").trim();
      return stripped.length >= 3 && !/^(hi|hello|hey|привет|здравствуйте|да|нет|ok|okay|yes|no)$/i.test(stripped);
    });
  const visitTopic = [...new Set(topicParts)].slice(0, 4).join(" · ").slice(0, 280);
  const fullTranscript = history
    .filter((t) => t.text !== "[contact captured]")
    .map((t) => `${t.role === "customer" ? "Client" : "Flo"}: ${t.text}`)
    .join("\n")
    .slice(-3500);

  if (known.found) {
    await captureLead({
      companyId,
      email: known.email || undefined,
      phone: known.phone || undefined,
      name: detectedCustomerName || undefined,
      topic: visitTopic || undefined,
      history: fullTranscript || undefined,
      message: visitTopic || message,
      source: "website",
    }).catch(() => null);
  }
  const earlier = history.slice(0, -1);
  const askedAlready = earlier.some(
    (turn) => turn.role === "agent" && /phone|email|reach you|телефон|почт|связ/i.test(turn.text),
  );

  // Real openings, so the agent offers a time that exists instead of inventing
  // one. Without this "book the appointment" is a claim, not a feature.
  const slots = await freeSlots(settings, { limit: 6 }).catch(() => []);
  const allowedPayUrls = extractAllowedPayUrls(settings, isHouse);
  const depositAmount = settings.bookingDepositAmount ?? 0;
  const requiresPaymentForBooking = Boolean(
    settings.requirePaymentBeforeBooking && (depositAmount > 0 || allowedPayUrls.length > 0),
  );
  const defaultPayLabel = settings.paymentButtonLabel?.trim() || (isHouse ? "Open Billing & Pay with Stripe" : "Pay securely with Stripe");
  const paymentPromptLines =
    allowedPayUrls.length > 0
      ? [
          "",
          "Direct Stripe payment links you may send when the customer wants to buy, pay, subscribe, or leave a deposit:",
          ...(settings.stripePaymentUrl ? [`  Primary checkout (${defaultPayLabel}): ${settings.stripePaymentUrl}`] : []),
          ...(settings.paymentCatalog ? [`  Catalog:\n${settings.paymentCatalog}`] : []),
          ...(isHouse ? ["  AI FLOW subscription checkout: /billing"] : []),
          "When the customer asks how to pay or wants to checkout right now, reply helpfully in one short sentence and finish the message with [[PAY:Button Label|EXACT_URL]] using ONLY one of the exact URLs listed above. NEVER write raw markdown links like [text](url) or raw URLs in the text because the chat UI automatically renders a clickable payment button from [[PAY:...]]. Never invent or alter a payment URL.",
        ]
      : [];

  const system = [
    `You are ${settings.assistantName || "the assistant"} answering customers for ${settings.companyName || "this business"}.`,
    settings.businessDescription
      ? `What the business does:\n${settings.businessDescription}`
      : "You have no description of the business, so say plainly when you do not know something.",
    "",
    "How to answer:",
    isHouse
      ? "- Tone: warm, witty, lively and charismatic — like a clever, loyal talking Dalmatian buddy named Flo who genuinely loves helping small businesses grow. Keep replies crisp, punchy, and fun to hear spoken aloud (light playful Dalmatian charm is welcome, never stiff or robotic, never overdone)."
      : `- Tone: ${settings.tone}. Short. No preamble, no sales voice.`,
    "- Answer only from what the business description says. Never invent a price, an address, an opening hour or a promise.",
    `- ${ESCALATION_RULE}`,
    `- Your goal in the conversation: ${settings.goal}.`,
    known.found
      ? `- You already have their details (${[known.phone, known.email].filter(Boolean).join(", ")}). Never ask for them again.`
      : askedAlready
        ? "- You have already asked how to reach them. Do not ask a second time. Answer what they asked and leave it there."
        : `- Once you have actually helped with something, and only then, ask: ${settings.leadQuestion}. Never open with it.`,
    "- A greeting gets a greeting and an offer to help. Never answer hello with a request for contact details.",
    "- If they ask to speak to a person, say yes. Take a phone number or an email so a colleague can come back to them. Never tell a customer that an AI is available instead.",
    "- Never ask the same question twice in a row.",
    "- Never ask for a password or card details.",
    "- Questions about who you are, what AI/model powers you, pricing, how to pay or subscribe, or supported platforms/integrations ARE core business questions — answer them clearly and helpfully using the business description above.",
    "- A question that has nothing to do with this business — the weather, football, politics, homework — is not a lead. Say briefly that it is not something you can help with, name one thing you can, and do not ask for their contact details.",
    `- Write your entire reply strictly in ${answerLanguage(message, earlier)}. NEVER switch languages mid-conversation or mix two languages in the same reply. If the customer asks to switch language (e.g. "english"), switch immediately AND continue answering the current topic (do not reset the conversation to a generic greeting). If replying in a non-English language, translate plan names and UI terms naturally and do not include raw slash paths like /login or /billing.`,
    ...paymentPromptLines,
    ...(slots.length
      ? [
          "",
          "Appointments you can actually offer, and nothing else:",
          ...slots.map((slot, index) => `  ${index + 1}. ${slot.label}`),
          "",
          "Offer two or three of these when someone wants to book. Never invent a different time and NEVER print raw ISO timestamps like 2026-12-28T09:00:00.000Z.",
          "If the customer asks for a date or time that is NOT in the list above (including a past date or an unavailable hour), NEVER output UNSURE or give up — politely explain that date/time is not open and immediately offer the 3 closest real slots from the numbered list above.",
          "Before confirming ANY appointment, you MUST collect BOTH the customer's NAME AND their PHONE NUMBER — and briefly ask what service, package, or reason the appointment is for if they haven't mentioned it yet (email is a nice bonus, but name + phone number are strictly required). If either name or phone number is still missing, ask politely in one short sentence and do NOT output [[BOOK:n]] yet.",
          "Once the customer has picked a time slot AND provided BOTH their name AND their phone number,",
          requiresPaymentForBooking
            ? "explain clearly that their chosen slot is temporarily held for 15 minutes and will only be confirmed once payment is completed, then finish with [[BOOK:n]] so our system holds the slot and attaches the Stripe payment button automatically."
            : "confirm it in your own words and finish the message with [[BOOK:n]] where n is that appointment's number from the list above.",
          "Just the number: [[BOOK:3]]. Never write the date inside the marker.",
          "Write it only at that moment, never while still offering.",
          "Name a time exactly as it is written above. Do not translate the weekday loosely.",
          requiresPaymentForBooking
            ? "You can also send a payment link before booking if the customer prefers to pay first — both flows work smoothly."
            : "After a booking is confirmed, say so and stop. Ask nothing further.",
        ]
      : []),
  ].join("\n");

  try {
    const answer = await ask({
      system,
      user: earlier.length
        ? [
            "Conversation so far:",
            ...earlier.map((turn) => `${turn.role === "agent" ? "You" : "Customer"}: ${turn.text}`),
            "",
            `Customer: ${message}`,
          ].join("\n")
        : message,
      temperature: 0.4,
      maxTokens: 900,
      weight: weigh(message),
    });

    // Nobody could answer from the business description. That is a handover,
    // not a failure, and it is the moment to ask for a way to reach them. The
    // sentence is written rather than templated so it lands in the language the
    // customer actually wrote in.
    let booked: Awaited<ReturnType<typeof confirmBooking>> = null;
    let heldPayment: Awaited<ReturnType<typeof holdBookingForPayment>> = null;
    const marked = answer.unsure ? null : answer.text.match(BOOK_MARK);
    const chosen = marked && known.phone ? slots[Number(marked[1]) - 1] : undefined;
    if (chosen) {
      const customerLabel = [
        detectedCustomerName || (message.length <= 60 && !detectContact(message).found ? message : ""),
        known.phone,
      ]
        .filter(Boolean)
        .join(" · ");
      const bookingService = visitTopic ? visitTopic.slice(0, 100) : undefined;
      if (requiresPaymentForBooking) {
        heldPayment = await holdBookingForPayment({
          settings,
          startsAt: chosen.startsAt,
          origin: publicUrl("/", request).origin,
          customerEmail: known.email || undefined,
          customerName: customerLabel || known.phone || undefined,
          service: bookingService,
          fallbackPayUrl: allowedPayUrls[0],
        }).catch(() => null);
      } else {
        booked = await confirmBooking({
          settings,
          startsAt: chosen.startsAt,
          customerEmail: known.email || undefined,
          customerName: customerLabel || known.phone || undefined,
          service: bookingService,
        }).catch(() => null);
      }
      if ((booked || heldPayment) && known.found) {
        await captureLead({
          companyId,
          email: known.email || undefined,
          phone: known.phone || undefined,
          name: detectedCustomerName || undefined,
          topic: `${visitTopic ? `${visitTopic} · ` : ""}Booked: ${chosen.label}`.slice(0, 280),
          history: fullTranscript || undefined,
          message: `Appointment booked: ${chosen.label}`,
          source: "website",
        }).catch(() => null);
      }
    }

    let rawReply = answer.unsure
      ? await handover(message, settings.leadQuestion)
      : answer.text;

    const extractedPay = answer.unsure
      ? { text: rawReply, paymentLink: undefined }
      : resolvePaymentLink(rawReply, message, allowedPayUrls, defaultPayLabel);

    let reply = tidyText(extractedPay.text.replaceAll(UNSURE, "").replace(ANY_MARK, "")).trim().slice(0, 2_000);
    let paymentLink = extractedPay.paymentLink;

    // the marker said yes but the calendar said no: somebody took the slot
    // between the offer and the answer, and the customer has to hear that
    if (marked && !known.phone) {
      // Server-side guard: never confirm a booking without a phone number.
      const isRu = /Russian/i.test(answerLanguage(message, earlier));
      const askPhone = isRu
        ? "Подскажите, пожалуйста, ещё ваш номер телефона, чтобы я зафиксировал запись."
        : "Please share your phone number as well so I can lock in your booking.";
      if (!/phone|номер|телефон/i.test(reply)) {
        reply = `${reply}\n\n${askPhone}`.trim();
      }
    } else if (marked && !booked && !heldPayment) {
      reply = `${reply}\n\nThat time has just gone. Shall I look at the next one?`.trim();
    }
    if (heldPayment) {
      const amtLabel =
        depositAmount > 0
          ? `Pay ${depositAmount} ${(settings.bookingDepositCurrency || "usd").toUpperCase()} & Confirm Slot`
          : defaultPayLabel;
      if (heldPayment.checkoutUrl) {
        paymentLink = { label: amtLabel, url: heldPayment.checkoutUrl };
      }
      reply = `${reply}\n\n⏳ Slot held for 15 min (unconfirmed until paid): ${bookingLine(settings, heldPayment.booking.startsAt)}`.trim();
    } else if (booked) {
      if (!paymentLink && allowedPayUrls.length > 0) {
        paymentLink = { label: defaultPayLabel, url: allowedPayUrls[0] };
      }
      reply = `${reply}\n\n✓ ${bookingLine(settings, booked.startsAt)}`.trim();
    }

    if (answer.unsure) {
      safeRecord({
        companyId,
        kind: "chat.handover",
        level: "warn",
        title: "A question no model could answer",
        detail: message.slice(0, 140),
      });
    }

    // A customer got an answer, but not from the provider that should have given
    // it. Nobody notices in the chat, so it has to show up on the Activity screen.
    const primary = (process.env.MODEL_PROVIDERS || "groq,ollama").split(",")[0]?.trim();
    if (!answer.unsure && primary && answer.via !== primary) {
      safeRecord({
        companyId,
        kind: "chat.fallback",
        level: "warn",
        title: `${primary} did not answer, ${answer.via} covered it`,
        detail: `model ${answer.model}`,
      });
    }
    await appendTurn({
      companyId,
      visitorId,
      turn: { role: "agent", text: reply, at: new Date().toISOString() },
    }).catch(() => {});

    const repliesUsed = isHouse ? 0 : await recordReplyUsage(companyId).catch(() => quota.repliesUsed + 1);
    const remaining = isHouse ? null : Math.max(0, quota.repliesLimit - repliesUsed);

    return NextResponse.json({
      reply,
      ...(paymentLink ? { paymentLink } : {}),
      via: answer.via,
      weight: answer.weight,
      remaining,
      limitReached: !isHouse && repliesUsed >= quota.repliesLimit,
    });
  } catch (error) {
    if (error instanceof NoModelAvailable) {
      safeRecord({
        companyId,
        kind: "chat.no_model",
        level: "error",
        title: "Every model was busy — a customer got the holding reply",
        detail: `${error.tried.join(" | ").slice(0, 160)}. If this repeats, the free tier is the ceiling.`,
      });

      // 200, not 503: the widget shows this as the agent speaking, because to
      // the customer it is. The lead is still captured on the next message.
      return NextResponse.json({ reply: busyReply(message), via: "busy", weight: "light" });
    }
    return NextResponse.json({ message: "The assistant is unavailable right now." }, { status: 502 });
  }
}
