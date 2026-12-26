"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, CreditCard, Microphone, SpeakerHigh, SpeakerSlash, Stop } from "@phosphor-icons/react";
import type { Mood } from "@/components/moods";
import { Mascot } from "@/components/mascot";
import { hush, playFloCue, say, warmVoices } from "@/components/speech";
import s from "./embed.module.css";

type PaymentLink = { label: string; url: string };
type Message = { role: "agent" | "customer"; text: string; paymentLink?: PaymentLink };

const PET_QUIPS = [
  "Woof! Tap the mic or type a question.",
  "Always awake — ask me anything!",
  "Happy to help right away!",
];

/** Kept in the browser so a returning visitor continues the same thread. */
function visitorId(companyId: string) {
  const key = `ai_flow_visitor_${companyId}`;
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

export function EmbedChat({
  companyId,
  assistantName,
  welcome,
  showBranding = true,
  initialLimitReached = false,
  poweredByUrl = "https://www.aiflow.today/?utm_source=widget&utm_medium=powered_by",
  upgradeUrl = "https://www.aiflow.today/billing",
}: {
  companyId: string;
  assistantName: string;
  welcome: string;
  showBranding?: boolean;
  initialLimitReached?: boolean;
  poweredByUrl?: string;
  upgradeUrl?: string;
}) {
  const store = `ai_flow_embed_${companyId}`;
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [typing, setTyping] = useState("");
  const [loading, setLoading] = useState(false);
  const [voice, setVoice] = useState(true);
  const [talking, setTalking] = useState(false);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [quip, setQuip] = useState<string | null>(null);
  const [micNote, setMicNote] = useState<string | null>(null);
  const [limitReached, setLimitReached] = useState(initialLimitReached);
  const [ready, setReady] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const timer = useRef<number | null>(null);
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
            : "listening";

  const statusLine = recording
    ? "Listening… tap Stop to send"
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
              : "Online · Tap mic to talk";

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(store) || "[]") as Message[];
      setMessages(saved.length ? saved.slice(-30) : [{ role: "agent", text: welcome }]);
      setVoice(localStorage.getItem(`${store}_voice`) !== "off");
    } catch {
      setMessages([{ role: "agent", text: welcome }]);
    }
    setReady(true);
  }, [store, welcome]);

  useEffect(() => {
    if (ready) localStorage.setItem(store, JSON.stringify(messages.slice(-30)));
  }, [messages, ready, store]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [messages, typing]);

  const releaseMic = useCallback(() => {
    if (recordTimer.current) {
      window.clearTimeout(recordTimer.current);
      recordTimer.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    recorderRef.current = null;
  }, []);

  const clearNudges = useCallback(() => {
    nudgeTimers.current.forEach((id) => window.clearTimeout(id));
    nudgeTimers.current = [];
  }, []);

  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
    if (quipTimer.current) window.clearTimeout(quipTimer.current);
    clearNudges();
    releaseMic();
    hush();
  }, [clearNudges, releaseMic]);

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
        if (voice) say(firstText, { companyId, onStart: () => setTalking(true), onEnd: () => setTalking(false) });
      }, 3 * 60_000);
      const t2 = window.setTimeout(() => {
        setMessages((cur) => [...cur, { role: "agent", text: secondText, paymentLink }]);
        if (voice) say(secondText, { companyId, onStart: () => setTalking(true), onEnd: () => setTalking(false) });
      }, 5 * 60_000);
      nudgeTimers.current = [t1, t2];
    },
    [clearNudges, companyId, voice],
  );

  const reveal = useCallback(
    (text: string, paymentLink?: PaymentLink) => {
      if (voice) {
        setTalking(false);
        say(text, { companyId, onStart: () => setTalking(true), onEnd: () => setTalking(false) });
      }
      let index = 0;
      const step = () => {
        index += 1;
        setTyping(text.slice(0, index));
        if (index < text.length) timer.current = window.setTimeout(step, 16);
        else {
          timer.current = null;
          setTyping("");
          setMessages((current) => [...current, { role: "agent", text, ...(paymentLink ? { paymentLink } : {}) }]);
          if (paymentLink) schedulePaymentNudges(paymentLink, text);
        }
      };
      step();
    },
    [companyId, voice, schedulePaymentNudges],
  );

  const sendText = useCallback(
    async (raw: string) => {
      const message = raw.trim().slice(0, 600);
      if (!message || loading) return;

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
          body: JSON.stringify({ message, companyId, visitorId: visitorId(companyId) }),
        });
        const data = (await response.json()) as {
          reply?: string;
          message?: string;
          limitReached?: boolean;
          paymentLink?: PaymentLink;
        };
        if (data.limitReached) setLimitReached(true);
        reveal(
          response.ok && data.reply ? data.reply : data.message || "I cannot reach my brain right now. Leave your email and a person will come back to you.",
          response.ok ? data.paymentLink : undefined,
        );
      } catch {
        reveal("I cannot reach my brain right now. Leave your email and a person will come back to you.");
      } finally {
        setLoading(false);
        requestAnimationFrame(() => inputRef.current?.focus());
      }
    },
    [companyId, loading, reveal],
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
          setMicNote("Didn't catch that — try again.");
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
            setMicNote(data.message || "Could not understand audio.");
          } catch {
            setMicNote("Voice connection failed.");
          } finally {
            setTranscribing(false);
          }
        })();
      };

      recorder.start();
      setRecording(true);
      recordTimer.current = window.setTimeout(() => stopRecording(), 20_000);
    } catch {
      releaseMic();
      setRecording(false);
      setMicNote("Allow microphone access to talk.");
    }
  }, [recording, loading, transcribing, releaseMic, sendText, stopRecording]);

  function petFlo() {
    if (voice) playFloCue("pet");
    const next = PET_QUIPS[petIndex.current % PET_QUIPS.length];
    petIndex.current += 1;
    setQuip(next);
    if (quipTimer.current) window.clearTimeout(quipTimer.current);
    quipTimer.current = window.setTimeout(() => setQuip(null), 3000);
  }

  function toggleVoice() {
    setVoice((current) => {
      const next = !current;
      localStorage.setItem(`${store}_voice`, next ? "on" : "off");
      if (!next) { hush(); setTalking(false); }
      return next;
    });
  }

  return (
    <div className={s.shell}>
      <header className={s.head}>
        <Mascot variant="avatar" size={44} mood={mood} open onClick={petFlo} label={`Pet ${assistantName}`} />
        <div className={s.who}>
          <b>{assistantName}</b>
          <small data-recording={recording ? "true" : undefined}>{statusLine}</small>
        </div>
        <button type="button" onClick={toggleVoice} aria-label={voice ? "Turn the voice off" : "Turn the voice on"}>
          {voice ? <SpeakerHigh weight="fill" /> : <SpeakerSlash weight="fill" />}
        </button>
      </header>

      <div className={s.log} ref={scroller} aria-live="polite">
        {messages.map((message, index) => (
          <div key={`${message.role}-${index}`} className={s.msg} data-role={message.role}>
            <p data-role={message.role}>{message.text}</p>
            {message.paymentLink && (
              <a
                href={message.paymentLink.url}
                target="_blank"
                rel="noopener noreferrer"
                className={s.payBtn}
              >
                <CreditCard size={16} weight="fill" /> {message.paymentLink.label} →
              </a>
            )}
          </div>
        ))}
        {typing && <p data-role="agent">{typing}<i className={s.caret} /></p>}
        {(loading || transcribing) && !typing && <p data-role="agent" className={s.dots}><span /><span /><span /></p>}
      </div>

      <form className={s.form} data-recording={recording ? "true" : undefined} onSubmit={submit}>
        <button
          type="button"
          className={s.mic}
          data-recording={recording ? "true" : undefined}
          disabled={loading || transcribing}
          onClick={() => void toggleMic()}
          aria-label={recording ? "Stop recording and send" : `Talk to ${assistantName}`}
          title={recording ? "Stop & send" : `Talk to ${assistantName}`}
        >
          {recording ? <Stop weight="fill" /> : <Microphone weight="fill" />}
        </button>
        <label htmlFor="embed-message" className="sr-only">Your message</label>
        <input
          ref={inputRef}
          id="embed-message"
          name="message"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={recording ? "Listening… tap Stop to send" : "Ask or talk to us…"}
          disabled={recording || transcribing}
          autoComplete="off"
          maxLength={600}
        />
        <button type="submit" className={s.send} disabled={loading || transcribing || recording || !draft.trim()} aria-label="Send">
          <ArrowUp weight="bold" />
        </button>
      </form>

      <div className={s.footer}>
        {limitReached ? (
          <a href={upgradeUrl} target="_blank" rel="noopener noreferrer" className={s.upgrade}>
            Free monthly limit reached · Upgrade on AI FLOW →
          </a>
        ) : showBranding ? (
          <a href={poweredByUrl} target="_blank" rel="noopener noreferrer" className={s.brand}>
            Powered by <b>AI FLOW</b> · Get free AI widget
          </a>
        ) : (
          <small>Do not share passwords or card details.</small>
        )}
      </div>
    </div>
  );
}
