"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { Mood } from "./moods";
import s from "./mascot.module.css";

/**
 * Interactive Flo (Dalmatian mascot).
 *
 * Tracks pointer position subtly so Flo leans and looks toward the visitor,
 * responds to clicks/taps with a playful jump + floating sparkle/paw burst,
 * pulses with an equalizer aura when speaking, and shows a live thought badge
 * while thinking. Supports both "full" standing mode and compact "avatar"
 * portrait mode for docking inside the chat header on mobile/tablet screens.
 */
const REST = "/flo/flo.png";

export function Mascot({
  mood = "idle",
  size = 140,
  variant = "full",
  className,
  open,
  onClick,
  decorative = false,
  label,
  trackPointer = true,
  tapping = false,
}: {
  mood?: Mood;
  size?: number;
  variant?: "full" | "avatar";
  className?: string;
  open?: boolean;
  onClick?: () => void;
  decorative?: boolean;
  label?: string;
  trackPointer?: boolean;
  tapping?: boolean;
}) {
  const [art, setArt] = useState<"unknown" | "yes" | "no">("unknown");
  const [idlePose, setIdlePose] = useState<"rest" | "curious" | "greeting">("rest");
  const [burstId, setBurstId] = useState(0);
  const [celebrating, setCelebrating] = useState(false);
  const [look, setLook] = useState({ x: 0, y: 0, tilt: 0 });
  const rootRef = useRef<HTMLSpanElement>(null);
  const celebrateTimer = useRef<number | null>(null);

  useEffect(() => {
    let live = true;
    const probe = new Image();
    probe.onload = () => live && setArt("yes");
    probe.onerror = () => live && setArt("no");
    probe.src = REST;

    return () => {
      live = false;
    };
  }, []);

  // Gentle idle pose changes keep Flo alive when waiting.
  useEffect(() => {
    if (mood !== "idle" || art !== "yes") return;
    const poses: Array<"rest" | "curious" | "greeting"> = ["rest", "curious", "greeting"];
    const timer = window.setInterval(() => {
      setIdlePose((current) => poses[(poses.indexOf(current) + 1) % poses.length]);
    }, 4800);
    return () => window.clearInterval(timer);
  }, [mood, art]);

  // Subtle cursor-follow tilt/lean on fine-pointer devices so Flo feels aware.
  useEffect(() => {
    if (!trackPointer || art !== "yes") return;
    if (typeof window === "undefined" || window.matchMedia?.("(pointer: coarse)").matches) return;

    let frame: number | null = null;
    const onMove = (event: PointerEvent) => {
      if (frame !== null) return;
      frame = window.requestAnimationFrame(() => {
        frame = null;
        const el = rootRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = Math.max(-1, Math.min(1, (event.clientX - cx) / 360));
        const dy = Math.max(-1, Math.min(1, (event.clientY - cy) / 360));
        setLook({
          x: Number((dx * 5).toFixed(2)),
          y: Number((dy * 3.5).toFixed(2)),
          tilt: Number((dx * 6).toFixed(2)),
        });
      });
    };

    const onLeave = () => setLook({ x: 0, y: 0, tilt: 0 });

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerleave", onLeave);
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, [trackPointer, art]);

  useEffect(() => () => {
    if (celebrateTimer.current) window.clearTimeout(celebrateTimer.current);
  }, []);

  if (art === "no") return null;

  const react = () => {
    setCelebrating(false);
    setBurstId((n) => n + 1);
    requestAnimationFrame(() => setCelebrating(true));
    if (celebrateTimer.current) window.clearTimeout(celebrateTimer.current);
    celebrateTimer.current = window.setTimeout(() => setCelebrating(false), 880);
    onClick?.();
  };

  const interactive = Boolean(onClick) && !decorative;
  const effectiveMood: Mood = celebrating ? "happy" : mood;

  const style: CSSProperties = {
    ...(variant === "full"
      ? { width: Math.round(size * 0.72), height: size }
      : { width: size, height: size }),
    ["--look-x" as string]: `${look.x}px`,
    ["--look-y" as string]: `${look.y}px`,
    ["--look-tilt" as string]: `${look.tilt}deg`,
  };

  return (
    <span
      ref={rootRef}
      className={[s.mascot, variant === "avatar" ? s.avatar : s.full, className].filter(Boolean).join(" ")}
      data-mood={effectiveMood}
      data-pose={effectiveMood === "idle" ? idlePose : effectiveMood}
      data-reacting={celebrating ? "true" : undefined}
      data-tapping={tapping ? "true" : undefined}
      data-open={open ? "true" : "false"}
      data-pending={art === "unknown" ? "true" : undefined}
      style={style}
      onClick={onClick ? react : undefined}
      role={interactive ? "button" : undefined}
      tabIndex={interactive ? 0 : undefined}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                react();
              }
            }
          : undefined
      }
      aria-label={interactive ? label || "Interact with Flo" : undefined}
      aria-hidden={decorative ? true : undefined}
      title={label}
    >
      <span className={s.aura} aria-hidden="true" />

      <span className={s.stage}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={REST} alt="" draggable={false} onError={() => setArt("no")} />
      </span>

      {effectiveMood === "speaking" && (
        <span className={s.wave} aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      )}

      {effectiveMood === "thinking" && (
        <span className={s.thought} aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      )}

      {tapping && (
        <span className={s.pawTap} aria-hidden="true">
          <span className={s.tapRing} />
          <span className={s.tapRing} />
          <span className={s.tapRing} />
          <svg viewBox="0 0 64 64" width="38" height="38" className={s.pawSvg}>
            <ellipse cx="32" cy="40" rx="14" ry="11" fill="#ffffff" stroke="#1e242b" strokeWidth="2.4" />
            <ellipse cx="32" cy="41" rx="9" ry="6.5" fill="#f39ab2" />
            <circle cx="17" cy="24" r="6" fill="#ffffff" stroke="#1e242b" strokeWidth="2.2" />
            <circle cx="17" cy="24" r="3" fill="#f39ab2" />
            <circle cx="27" cy="17" r="6" fill="#ffffff" stroke="#1e242b" strokeWidth="2.2" />
            <circle cx="27" cy="17" r="3" fill="#f39ab2" />
            <circle cx="38" cy="17" r="6" fill="#ffffff" stroke="#1e242b" strokeWidth="2.2" />
            <circle cx="38" cy="17" r="3" fill="#f39ab2" />
            <circle cx="47" cy="24" r="6" fill="#ffffff" stroke="#1e242b" strokeWidth="2.2" />
            <circle cx="47" cy="24" r="3" fill="#f39ab2" />
            <circle cx="24" cy="47" r="2.2" fill="#1e242b" />
            <circle cx="41" cy="45" r="1.9" fill="#1e242b" />
          </svg>
        </span>
      )}

      {burstId > 0 && (
        <span key={burstId} className={s.burst} aria-hidden="true">
          <i>✦</i>
          <i>♥</i>
          <i>✦</i>
        </span>
      )}
    </span>
  );
}
