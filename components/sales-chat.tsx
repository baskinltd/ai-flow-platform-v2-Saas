"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, ChatCircleDots, CreditCard, Microphone, SpeakerHigh, SpeakerSlash, Stop, X } from "@phosphor-icons/react";
import type { Mood } from "./moods";
import { Mascot } from "./mascot";
import { hush, playFloCue, playPawTap, say, warmVoices } from "./speech";
import s from "./sales-chat.module.css";

type PaymentLink = { label: string; url: string };
type Message = { role: "agent" | "customer"; text: string; paymentLink?: PaymentLink };

const STORE = "ai_flow_chat_v1";

const OPENERS: Record<string, string> = {
  ru: "Привет! Я Фло — твой далматинец из AI FLOW. Пиши или жми на микрофон на любом языке мира — расскажу про тарифы, оплату, WordPress и Shopify!",
  uk: "Привіт! Я Фло — твій далматинець із AI FLOW. Пиши або натискай мікрофон будь-якою мовою світу!",
  es: "¡Hola! Soy Flo, tu dálmata de AI FLOW. Escribe o toca el micrófono en cualquier idioma del mundo — pregúntame sobre precios, WordPress o Shopify.",
  fr: "Salut ! Je suis Flo, ton dalmatien AI FLOW. Écris ou appuie sur le micro dans n'importe quelle langue du monde !",
  de: "Hi! Ich bin Flo, dein AI FLOW Dalmatiner. Schreib mir oder tippe aufs Mikrofon — ich spreche jede Sprache der Welt!",
  it: "Ciao! Sono Flo, il tuo dalmata di AI FLOW. Scrivi o tocca il microfono in qualsiasi lingua del mondo!",
  pt: "Oi! Eu sou o Flo, seu dálmata da AI FLOW. Escreva ou toque no microfone em qualquer idioma do mundo!",
  tr: "Merhaba! Ben Flo, AI FLOW dalmaçyalın. Dünyadaki herhangi bir dilde yazabilir veya mikrofona basıp konuşabilirsin!",
  pl: "Cześć! Jestem Flo, Twój dalmatyńczyk AI FLOW. Pisz lub mów przez mikrofon w dowolnym języku świata!",
  ar: "مرحباً! أنا فلو من AI FLOW. اكتب أو اضغط على الميكروفون وتحدث معي بأي لغة في العالم!",
  he: "היי! אני פלו מ-AI FLOW. אפשר לכתוב או ללחוץ על המיקרופון ולדבר איתי בכל שפה בעולם!",
  zh: "你好！我是 AI FLOW 的斑点狗 Flo。用世界上任何语言打字或按麦克风和我聊天吧！",
  ja: "こんにちは！AI FLOWのダルメシアン、Floです。世界中のどの言語でもチャットや音声で話しかけてください！",
  ko: "안녕하세요! AI FLOW의 달마시안 Flo예요. 전 세계 어떤 언어로든 채팅하거나 마이크로 말해보세요!",
  en: "Hey! I'm Flo, your AI FLOW Dalmatian. Type or tap the mic in ANY language in the world — ask about pricing, payment, WordPress & Shopify, or a 2am lead!",
};

function defaultOpener() {
  if (typeof navigator === "undefined") return OPENERS.en;
  const root = (navigator.language || "en").slice(0, 2).toLowerCase();
  return OPENERS[root] || OPENERS.en;
}

const QUICK_PROMPTS = [
  "What AI are you?",
  "Pricing & how to pay",
  "Works with WordPress & Shopify?",
  "Book a demo",
];

const PET_QUIPS = [
  "Woof! Tap the mic and talk to me anytime.",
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

function preferredAudioMime() {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || "";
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
  const [tapping, setTapping] = useState(false);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [micNote, setMicNote] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const revealTimer = useRef<number | null>(null);
  const quipTimer = useRef<number | null>(null);
  const recordTimer = useRef<number | null>(null);
  const nudgeTimers = useRef<number[]>([]);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const petIndex = useRef(0);

  const mood: Mood =
    quip
      ? "happy"
      : recording
        ? "listening"
        : talking || typing
          ? "speaking"
          : loading || transcribing
            ? "thinking"
            : draft.trim().length > 0 || open
              ? "listening"
              : "idle";

  const statusLine = recording
    ? "Listening to you… tap Stop to send"
    : transcribing
      ? "Understanding your voice…"
      : quip
        ? quip
        : micNote
          ? micNote
          : loading
            ? "Thinking…"
            : talking || typing
              ? "Speaking…"
              : draft.trim().length > 0
                ? "Listening…"
                : name
                  ? `Talking with ${name} · Mic ready`
                  : "Online · Tap mic to talk or pet Flo";

  const lastAgent = [...messages].reverse().find((m) => m.role === "agent")?.text;
  const said = open ? quip || typing || (talking ? lastAgent : null) : null;

  // restore the previous visit
  useEffect(() => {
    const saved = load();
    setName(saved.name);
    setMessages(saved.messages.length ? saved.messages : [{ role: "agent", text: defaultOpener() }]);
    setVoice(localStorage.getItem(`${STORE}_voice`) !== "off");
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
      setTeaser(name ? `Good to see you again, ${name}.` : "Got a question? Talk or chat with Flo.");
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

  // When the chat is open and the visitor goes quiet, Flo gently scratches/taps
  // the glass with a spotted paw + synchronized tap sound to invite conversation.
  useEffect(() => {
    if (!open || loading || typing || talking || recording || transcribing) {
      setTapping(false);
      return;
    }
    let tapReset: number | null = null;
    let repeat: number | null = null;
    const triggerTap = () => {
      setTapping(true);
      if (voice) playPawTap();
      const lastText = messages[messages.length - 1]?.text || "";
      const isRu = /[\u0400-\u04ff]/.test(lastText) || (typeof navigator !== "undefined" && /^ru/i.test(navigator.language));
      setQuip(isRu ? "Тук-тук! Я тут, помочь с выбором? 🐾" : "Tap-tap! Still here if you need help 🐾");
      if (tapReset) window.clearTimeout(tapReset);
      tapReset = window.setTimeout(() => setTapping(false), 1250);
    };
    const first = window.setTimeout(() => {
      triggerTap();
      repeat = window.setInterval(triggerTap, 32_000);
    }, 18_000);
    return () => {
      window.clearTimeout(first);
      if (repeat) window.clearInterval(repeat);
      if (tapReset) window.clearTimeout(tapReset);
    };
  }, [open, loading, typing, talking, recording, transcribing, voice, messages]);

  const clearNudges = useCallback(() => {
    nudgeTimers.current.forEach((id) => window.clearTimeout(id));
    nudgeTimers.current = [];
  }, []);

  const schedulePaymentNudges = useCallback(
    (paymentLink: PaymentLink, sampleText: string) => {
      clearNudges();
      const isRu = /[\u0400-\u04ff]/.test(sampleText);
      const firstText = isRu
        ? "Всё в порядке? Если возник вопрос по оплате или удобнее другое время — напишите, я помогу закрыть всё за минуту."
        : "Hey, are you doing okay? If anything came up with checkout or you want a different slot, just tell me — I'm right here to help!";
      const secondText = isRu
        ? "Напоминаю: ваш слот ещё ждёт вас. Если готовы завершить оформление — кнопка оплаты прямо ниже!"
        : "Quick check-in: your spot is still waiting for you. Ready to wrap up? The Stripe checkout button is right below!";

      const t1 = window.setTimeout(() => {
        setMessages((cur) => [...cur, { role: "agent", text: firstText, paymentLink }]);
        speak(firstText);
      }, 3 * 60_000);
      const t2 = window.setTimeout(() => {
        setMessages((cur) => [...cur, { role: "agent", text: secondText, paymentLink }]);
        speak(secondText);
      }, 5 * 60_000);
      nudgeTimers.current = [t1, t2];
    },
    [clearNudges, speak],
  );

  /** Reveals the reply the way a person types it, then commits it to the log. */
  const reveal = useCallback(
    (text: string, paymentLink?: PaymentLink) => {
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
          setMessages((current) => [...current, { role: "agent", text, ...(paymentLink ? { paymentLink } : {}) }]);
          if (paymentLink) schedulePaymentNudges(paymentLink, text);
        }
      };
      step();
    },
    [speak, schedulePaymentNudges],
  );

  const releaseMic = useCallback(() => {
    if (recordTimer.current) {
      window.clearTimeout(recordTimer.current);
      recordTimer.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    recorderRef.current = null;
  }, []);

  useEffect(() => () => {
    if (revealTimer.current) window.clearTimeout(revealTimer.current);
    if (quipTimer.current) window.clearTimeout(quipTimer.current);
    clearNudges();
    releaseMic();
    hush();
  }, [clearNudges, releaseMic]);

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

      clearNudges();
      setQuip(null);
      setMicNote(null);
      setMessages((current) => [...current, { role: "customer", text: message }]);
      setDraft("");
      setLoading(true);

      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message, visitorId: visitorId() }),
        });
        const data = (await response.json()) as { reply?: string; message?: string; paymentLink?: PaymentLink };
        reveal(
          response.ok && data.reply
            ? data.reply
            : data.message || "I cannot reach my brain right now. Book a demo and a person will pick this up.",
          response.ok ? data.paymentLink : undefined,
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

  const stopRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") {
      rec.stop();
    } else {
      releaseMic();
      setRecording(false);
    }
  }, [releaseMic]);

  const toggleMic = useCallback(async () => {
    if (recording) {
      stopRecording();
      return;
    }
    if (loading || transcribing) return;

    hush();
    setTalking(false);
    setMicNote(null);
    setQuip(null);

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setMicNote("Microphone is not supported in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = preferredAudioMime();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        const recordedType = recorder.mimeType || mimeType || "audio/webm";
        const ext = recordedType.includes("mp4") ? "m4a" : recordedType.includes("ogg") ? "ogg" : "webm";
        const blob = new Blob(chunksRef.current, { type: recordedType });
        chunksRef.current = [];
        releaseMic();
        setRecording(false);

        if (blob.size < 400) {
          setMicNote("Didn't catch that — hold a bit longer and try again.");
          return;
        }

        setTranscribing(true);
        void (async () => {
          try {
            const form = new FormData();
            form.append("file", blob, `voice.${ext}`);
            const res = await fetch("/api/stt", { method: "POST", body: form });
            const data = (await res.json().catch(() => ({}))) as { text?: string; message?: string };
            if (res.ok && data.text?.trim()) {
              setTranscribing(false);
              await sendText(data.text.trim());
              return;
            }
            setMicNote(data.message || "Could not understand audio. Try again.");
          } catch {
            setMicNote("Voice connection failed. Please try again.");
          } finally {
            setTranscribing(false);
          }
        })();
      };

      recorder.start();
      setRecording(true);
      // Auto-stop after 20 seconds so clips stay fast and snappy.
      recordTimer.current = window.setTimeout(() => stopRecording(), 20_000);
    } catch {
      releaseMic();
      setRecording(false);
      setMicNote("Allow microphone access in your browser to talk to Flo.");
    }
  }, [recording, loading, transcribing, releaseMic, sendText, stopRecording]);

  function petFlo() {
    if (voice) playFloCue("pet");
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
    setMicNote(null);
    setOpen((value) => {
      if (value) {
        if (recording) stopRecording();
        hush();
        setTalking(false);
      }
      return !value;
    });
    setTimeout(() => inputRef.current?.focus(), 0);
  }

  return (
    <div className={s.root}>
      {open && (
        <section className={s.panel} aria-label="AI FLOW assistant">
          <header className={s.head}>
            <div className={s.who}>
              <b>Flo</b>
              <small data-recording={recording ? "true" : undefined}>{statusLine}</small>
            </div>
            <button
              type="button"
              className={s.voiceBtn}
              data-active={voice ? "true" : "false"}
              onClick={toggleVoice}
              title={voice ? "Sound ON (click to mute)" : "Sound OFF (click to unmute)"}
              aria-label={voice ? "Turn the voice off" : "Turn the voice on"}
            >
              {voice ? <SpeakerHigh weight="fill" /> : <SpeakerSlash weight="fill" />}
              <span>{voice ? "Sound" : "Muted"}</span>
            </button>
            <button type="button" onClick={launch} aria-label="Close chat"><X weight="bold" /></button>
          </header>

          <div className={s.log} ref={scroller} aria-live="polite">
            {messages.map((message, index) => (
              <div key={`${message.role}-${index}`} className={s.msg} data-role={message.role}>
                <p data-role={message.role}>{message.text}</p>
                {message.paymentLink && (
                  <a
                    href={message.paymentLink.url}
                    target={message.paymentLink.url.startsWith("http") ? "_blank" : undefined}
                    rel={message.paymentLink.url.startsWith("http") ? "noopener noreferrer" : undefined}
                    className={s.payBtn}
                  >
                    <CreditCard size={16} weight="fill" /> {message.paymentLink.label} →
                  </a>
                )}
              </div>
            ))}
            {typing && <p data-role="agent">{typing}<i className={s.caret} /></p>}
            {(loading || transcribing) && !typing && (
              <p data-role="agent" className={s.dots}><span /><span /><span /></p>
            )}
          </div>

          {!loading && !typing && !recording && !transcribing && (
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

          <form className={s.form} data-recording={recording ? "true" : undefined} onSubmit={submit}>
            <button
              type="button"
              className={s.mic}
              data-recording={recording ? "true" : undefined}
              disabled={loading || transcribing}
              onClick={() => void toggleMic()}
              aria-label={recording ? "Stop recording and send" : "Talk to Flo"}
              title={recording ? "Stop & send" : "Talk to Flo"}
            >
              {recording ? <Stop weight="fill" /> : <Microphone weight="fill" />}
            </button>
            <label htmlFor="flo-message" className="sr-only">Your message</label>
            <input
              ref={inputRef}
              id="flo-message"
              name="message"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={recording ? "Listening… tap Stop to send" : "Ask or talk to Flo…"}
              disabled={recording || transcribing}
              autoComplete="off"
              maxLength={600}
            />
            <button
              type="submit"
              className={s.send}
              disabled={loading || transcribing || recording || !draft.trim()}
              aria-label="Send message"
            >
              <ArrowUp weight="bold" />
            </button>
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
        tapping={tapping}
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
