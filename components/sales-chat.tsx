"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, ChatCircleDots, SpeakerHigh, SpeakerSlash, X } from "@phosphor-icons/react";
import type { Mood } from "./moods";
import { Mascot } from "./mascot";
import { hush, say, warmVoices } from "./speech";
import s from "./sales-chat.module.css";

type Message = { role: "agent" | "customer"; text: string };

const STORE = "ai_flow_chat_v1";
const OPENER = "Hey! I'm Flo, the AI FLOW assistant. Ask me about pricing, payment, WordPress & Shopify, or what happens to a lead at 2am.";

const QUICK_PROMPTS = [
  "What AI are you?",
  "Pricing & how to pay",
  "Works with WordPress & Shopify?",
  "Book a demo",
];

const PET_QUIPS = [
  "Woof! Tap any topic below or ask me anything.",
  "Always awake — even at 3am!",
  "Ready to plug into WordPress or Shopify in minutes.",
  "Good human! Want to see pricing or try a demo?",
];

type Remembered = { name?: string; messages: Message[] };

function load(): Remembered {
  try {
    const raw = localStorage.getItem(STORE);
    if (!raw) return { messages: [] };
    const parsed = JSON.parse(raw) as Remembered;
    return { name: parsed.name, messages: Array.isArray(parsed.messages) ? parsed.messages.slice(-30) : [] };
  } catch {
    return { messages: [] };
  }
}

/** Picks up a first name when the visitor offers one, so a return visit knows them. */
function nameFrom(text: string) {
  const match = text.match(/\b(?:my name is|i am|i'm|меня зовут|я)\s+([A-Za-zА-Яа-яЁё][\w'-]{1,20})/i);
  const found = match?.[1];
  if (!found) return undefined;
  return found[0].toUpperCase() + found.slice(1);
}

/** Kept in the browser so a returning visitor continues the same thread. */
function visitorId() {
  const key = "ai_flow_visitor";
  let id = localStorage.getItem(key);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(key, id);
  }
  return id;
}

export function SalesChat() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [name, setName] = useState<string | undefined>();
  const [draft, setDraft] = useState("");
  const [typing, setTyping] = useState("");
  const [loading, setLoading] = useState(false);
  const [voice, setVoice] = useState(true);
  const [teaser, setTeaser] = useState<string | null>(null);
  const [quip, setQuip] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [talking, setTalking] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const revealTimer = useRef<number | null>(null);
  const quipTimer = useRef<number | null>(null);
  const petIndex = useRef(0);

  const mood: Mood =
    quip
      ? "happy"
      : talking || typing
        ? "speaking"
        : loading
          ? "thinking"
          : draft.trim().length > 0 || open
            ? "listening"
            : "idle";

  const statusLine = quip
    ? quip
    : loading
      ? "Thinking…"
      : talking || typing
        ? "Speaking…"
        : draft.trim().length > 0
          ? "Listening…"
          : name
            ? `Talking with ${name} · Tap Flo to pet`
            : "Online · Tap Flo to say hi";

  const lastAgent = [...messages].reverse().find((m) => m.role === "agent")?.text;
  const said = open ? quip || typing || (talking ? lastAgent : null) : null;

  // restore the previous visit
  useEffect(() => {
    const saved = load();
    setName(saved.name);
    setMessages(saved.messages.length ? saved.messages : [{ role: "agent", text: OPENER }]);
    setVoice(localStorage.getItem(`${STORE}_voice`) !== "off");
    warmVoices();
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(STORE, JSON.stringify({ name, messages: messages.slice(-30) }));
  }, [messages, name, ready]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [messages, typing]);

  // a nudge from the corner, once, only if the chat is still shut
  useEffect(() => {
    if (!ready || open) return;
    const seen = sessionStorage.getItem(`${STORE}_teaser`);
    if (seen) return;
    const timer = window.setTimeout(() => {
      setTeaser(name ? `Good to see you again, ${name}.` : "Got a customer question? Try me.");
      sessionStorage.setItem(`${STORE}_teaser`, "1");
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [ready, open, name]);

  const speak = useCallback(
    (text: string) => {
      if (!voice) return;
      setTalking(false);
      say(text, { onStart: () => setTalking(true), onEnd: () => setTalking(false) });
    },
    [voice],
  );

  /** Reveals the reply the way a person types it, then commits it to the log. */
  const reveal = useCallback(
    (text: string) => {
      speak(text);
      let index = 0;
      const step = () => {
        index += 1;
        setTyping(text.slice(0, index));
        if (index < text.length) {
          revealTimer.current = window.setTimeout(step, 16);
        } else {
          revealTimer.current = null;
          setTyping("");
          setMessages((current) => [...current, { role: "agent", text }]);
        }
      };
      step();
    },
    [speak],
  );

  useEffect(() => () => {
    if (revealTimer.current) window.clearTimeout(revealTimer.current);
    if (quipTimer.current) window.clearTimeout(quipTimer.current);
    hush();
  }, []);

  // He greets out loud when the panel opens. Speech needs a user gesture and
  // the click on the launcher is one, so this is the only moment it is allowed.
  const greeted = useRef(false);
  useEffect(() => {
    if (!open || !ready || !voice || greeted.current) return;
    greeted.current = true;
    const last = [...messages].reverse().find((m) => m.role === "agent");
    if (last) speak(last.text);
  }, [open, ready, voice, messages, speak]);

  const sendText = useCallback(
    async (raw: string) => {
      const message = raw.trim().slice(0, 600);
      if (!message || loading) return;

      const spotted = nameFrom(message);
      if (spotted && !name) setName(spotted);

      setQuip(null);
      setMessages((current) => [...current, { role: "customer", text: message }]);
      setDraft("");
      setLoading(true);

      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message, visitorId: visitorId() }),
        });
        const data = (await response.json()) as { reply?: string; message?: string };
        reveal(
          response.ok && data.reply
            ? data.reply
            : data.message || "I cannot reach my brain right now. Book a demo and a person will pick this up.",
        );
      } catch {
        reveal("I cannot reach my brain right now. Book a demo and a person will pick this up.");
      } finally {
        setLoading(false);
        requestAnimationFrame(() => inputRef.current?.focus());
      }
    },
    [loading, name, reveal],
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await sendText(draft);
  }

  function petFlo() {
    const next = PET_QUIPS[petIndex.current % PET_QUIPS.length];
    petIndex.current += 1;
    setQuip(next);
    if (quipTimer.current) window.clearTimeout(quipTimer.current);
    quipTimer.current = window.setTimeout(() => setQuip(null), 3200);
  }

  function toggleVoice() {
    setVoice((current) => {
      const next = !current;
      localStorage.setItem(`${STORE}_voice`, next ? "on" : "off");
      if (!next) { hush(); setTalking(false); }
      return next;
    });
  }

  function launch() {
    setTeaser(null);
    setQuip(null);
    setOpen((value) => {
      if (value) { hush(); setTalking(false); }
      return !value;
    });
    setTimeout(() => inputRef.current?.focus(), 0);
  }

  return (
    <div className={s.root}>
      {open && (
        <section className={s.panel} aria-label="AI FLOW assistant">
          <header className={s.head}>
            <Mascot
              variant="avatar"
              size={46}
              mood={mood}
              open={open}
              onClick={petFlo}
              label="Pet Flo"
            />
            <div className={s.who}>
              <b>Flo</b>
              <small>{statusLine}</small>
            </div>
            <button type="button" onClick={toggleVoice} aria-label={voice ? "Turn the voice off" : "Turn the voice on"}>
              {voice ? <SpeakerHigh weight="fill" /> : <SpeakerSlash weight="fill" />}
            </button>
            <button type="button" onClick={launch} aria-label="Close chat"><X weight="bold" /></button>
          </header>

          <div className={s.log} ref={scroller} aria-live="polite">
            {messages.map((message, index) => (
              <p key={`${message.role}-${index}`} data-role={message.role}>{message.text}</p>
            ))}
            {typing && <p data-role="agent">{typing}<i className={s.caret} /></p>}
            {loading && !typing && (
              <p data-role="agent" className={s.dots}><span /><span /><span /></p>
            )}
          </div>

          {!loading && !typing && (
            <div className={s.chips} aria-label="Quick questions">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className={s.chip}
                  onClick={() => void sendText(prompt)}
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          <form className={s.form} onSubmit={submit}>
            <label htmlFor="flo-message" className="sr-only">Your message</label>
            <input
              ref={inputRef}
              id="flo-message"
              name="message"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Ask Flo anything…"
              autoComplete="off"
              maxLength={600}
            />
            <button type="submit" disabled={loading || !draft.trim()} aria-label="Send message"><ArrowUp weight="bold" /></button>
          </form>

          <small className={s.disclaimer}>Do not share passwords or card details.</small>
        </section>
      )}

      {teaser && !open && (
        <button type="button" className={s.teaser} onClick={launch}>
          {teaser}
        </button>
      )}

      {/* Full interactive Flo: stands above the launcher when closed; on wide
          desktop screens when open, steps cleanly to the bottom-left beside the
          panel (never near the top header!) where clicking pets him. Hidden
          while open on <1024px where the interactive Flo portrait lives inside
          the chat header. */}
      <Mascot
        className={s.flo}
        mood={mood}
        size={136}
        open={open}
        onClick={open ? petFlo : launch}
        label={open ? "Pet Flo" : "Chat with Flo"}
        decorative={!open}
      />

      {said && open && (
        <p className={s.bubble} data-open="true" aria-hidden="true">{said}</p>
      )}

      <button
        className={s.launcher}
        type="button"
        aria-expanded={open}
        aria-label={open ? "Close the chat" : "Chat with Flo"}
        onClick={launch}
      >
        {open ? <X weight="bold" /> : <ChatCircleDots weight="fill" />}
      </button>
    </div>
  );
}
