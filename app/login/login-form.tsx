"use client";

import { FormEvent, useState } from "react";
import { ArrowRight } from "@phosphor-icons/react";
import styles from "./login.module.css";

type Mode = "signin" | "signup";

export function LoginForm({
  returnTo,
  googleReady = false,
  sessionExpired = false,
  authError,
}: {
  returnTo: string;
  googleReady?: boolean;
  sessionExpired?: boolean;
  authError?: string;
}) {
  const [mode, setMode] = useState<Mode>("signin");
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const initialError =
    authError === "google-denied"
      ? "Google sign-in was cancelled. Try again when ready."
      : authError === "google-state"
        ? "Sign-in session expired during Google redirect. Please click Continue with Google again."
        : authError === "google-exchange"
          ? "Google sign-in token exchange failed. Check Google OAuth client secret and redirect URI."
          : authError === "google-session"
            ? "Server session configuration error (SESSION_SECRET)."
            : authError?.startsWith("google-")
              ? `Google sign-in could not complete (${authError}). Please try again.`
              : "";
  const [message, setMessage] = useState(initialError);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setState("loading");
    setMessage("");

    const form = new FormData(event.currentTarget);
    const route = mode === "signup" ? "/api/auth/register" : "/api/auth/login";

    try {
      const response = await fetch(route, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.get("email"), password: form.get("password") }),
      });
      const result = (await response.json().catch(() => ({}))) as { message?: string };

      if (!response.ok) {
        setState("error");
        // an existing account is not an error worth a red line — just switch
        if (response.status === 409) {
          setMode("signin");
          setMessage("You already have an account. Enter your password to sign in.");
          return;
        }
        setMessage(result.message || "Something went wrong. Try again.");
        return;
      }
      window.location.assign(returnTo);
    } catch {
      setState("error");
      setMessage("Could not reach the server. Check your connection and try again.");
    }
  }

  const creating = mode === "signup";
  const heading = creating ? "Create your workspace" : "Welcome back";
  const subtitle = creating
    ? "Start your AI FLOW workspace in seconds to connect your website and channels."
    : sessionExpired
      ? "Your previous session ended. Sign in to continue where you left off."
      : "Sign in to manage your AI agents and connected channels.";

  return (
    <>
      <div className={styles.copy}>
        <h1>{heading}</h1>
        <p>{subtitle}</p>
      </div>

      {googleReady ? (
        <>
          <div className={styles.google}>
            <a className="btn" href={`/api/auth/google?next=${encodeURIComponent(returnTo)}`}>Continue with Google</a>
            <small>One tap. Sign in or create your workspace with Google — no password needed.</small>
          </div>
          <div className={styles.or}><span>or use a password</span></div>
        </>
      ) : null}

      <form className={styles.form} onSubmit={submit}>
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="email" required />

        <div className={styles.labelRow}>
          <label htmlFor="password">Password</label>
          {!creating && (
            <a
              className={styles.forgot}
              href="mailto:baskinltd@yahoo.com?subject=AI%20FLOW%20Password%20Reset"
            >
              Forgot password?
            </a>
          )}
        </div>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete={creating ? "new-password" : "current-password"}
          minLength={8}
          required
        />

        <button type="submit" disabled={state === "loading"}>
          {state === "loading"
            ? creating
              ? "Creating your workspace..."
              : "Signing in..."
            : (
              <>
                {creating ? "Create workspace" : "Sign in"} <ArrowRight weight="bold" />
              </>
            )}
        </button>

        <p className={styles.error} aria-live="polite">{message}</p>
      </form>

      <p className={styles.swap}>
        {creating ? "Already have an account?" : "No account yet?"}{" "}
        <button
          type="button"
          onClick={() => {
            setMode(creating ? "signin" : "signup");
            setState("idle");
            setMessage("");
          }}
        >
          {creating ? "Sign in" : "Create one"}
        </button>
      </p>
    </>
  );
}
