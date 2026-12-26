"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, WarningCircle } from "@phosphor-icons/react";
import s from "./billing.module.css";

type Plan = {
  id: string; name: string; priceCents: number | null; blurb: string;
  includes: string[]; limits: { replies?: number | null; conversations: number | null; posts: number | null }; featured?: boolean;
};

type Data = {
  plans: Plan[];
  current: string | null;
  paymentsReady: boolean;
  hasPortal?: boolean;
  usage: {
    month: string;
    repliesUsed?: number;
    repliesLimit?: number;
    limitReached?: boolean;
    conversations: number;
    leads: number;
    postsPublished: number;
    bookingsPaid: number;
  };
};

export function BillingClient() {
  const [data, setData] = useState<Data | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "unauth" | "error">("loading");
  const [openingPlan, setOpeningPlan] = useState<string | null>(null);
  const [openingPortal, setOpeningPortal] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("success") === "1") {
      setNotice("Payment received! Your AI FLOW plan is active and your new limits are unlocked.");
    } else if (params.get("cancelled") === "1") {
      setNotice("Checkout was cancelled. Your current plan was not changed.");
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch("/api/billing");
        if (!active) return;
        if (response.status === 401) {
          setStatus("unauth");
          return;
        }
        if (!response.ok) {
          setStatus("error");
          return;
        }
        setData(await response.json());
        setStatus("ready");
      } catch {
        if (active) setStatus("error");
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (status === "loading") return <p className={s.muted}>Loading…</p>;

  if (status === "unauth" || !data) {
    return (
      <div className={s.wrap}>
        <section className={s.emptyState}>
          <h2>{status === "unauth" ? "Sign in to view usage and plans" : "Could not load billing"}</h2>
          <p className={s.muted}>
            {status === "unauth"
              ? "Review your monthly conversations, captured leads, published posts, and manage your AI FLOW subscription."
              : "Something went wrong while loading your billing details. Try signing in again or refreshing the page."}
          </p>
          <div className={s.emptyActions}>
            <Link href="/login" className="btn btn-sm">Sign in</Link>
          </div>
        </section>
      </div>
    );
  }

  const usage = [
    {
      label: "AI replies",
      value:
        typeof data.usage.repliesUsed === "number" && typeof data.usage.repliesLimit === "number"
          ? `${data.usage.repliesUsed} / ${data.usage.repliesLimit}`
          : String(data.usage.conversations),
    },
    { label: "Conversations", value: String(data.usage.conversations) },
    { label: "Leads captured", value: String(data.usage.leads) },
    { label: "Posts published", value: String(data.usage.postsPublished) },
  ];

  async function startCheckout(planId: string) {
    setOpeningPlan(planId);
    setError(null);
    try {
      const response = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId }),
      });
      const payload = await response.json() as { checkoutUrl?: string; error?: string };
      if (!response.ok || !payload.checkoutUrl) throw new Error(payload.error ?? "Could not open checkout.");
      window.location.assign(payload.checkoutUrl);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not open checkout.");
      setOpeningPlan(null);
    }
  }

  async function openPortal() {
    setOpeningPortal(true);
    setError(null);
    try {
      const response = await fetch("/api/billing/portal", { method: "POST" });
      const payload = (await response.json()) as { portalUrl?: string; error?: string };
      if (!response.ok || !payload.portalUrl) throw new Error(payload.error ?? "Could not open billing portal.");
      window.location.assign(payload.portalUrl);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not open billing portal.");
      setOpeningPortal(false);
    }
  }

  return (
    <div className={s.wrap}>
      <section className={s.usage}>
        <div className={s.usageHead}>
          <h2>This month</h2>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <span className="num">{data.usage.month}</span>
            {data.hasPortal && data.paymentsReady && (
              <button type="button" className="btn btn-ghost btn-sm" disabled={openingPortal} onClick={openPortal}>
                {openingPortal ? "Opening Stripe…" : "Manage billing & invoices"}
              </button>
            )}
          </div>
        </div>
        <div className={s.tiles}>
          {usage.map((entry) => (
            <div key={entry.label}>
              <span>{entry.label}</span>
              <b className="num">{entry.value}</b>
            </div>
          ))}
        </div>
      </section>

      {notice && (
        <p className={s.warn}>
          <Check size={18} weight="bold" />
          {notice}
        </p>
      )}

      {data.usage.limitReached && (
        <p className={s.warn}>
          <WarningCircle size={18} weight="fill" />
          You have reached your monthly AI reply limit ({data.usage.repliesUsed}/{data.usage.repliesLimit}). Upgrade below to keep Flo answering customers 24/7 and remove branding.
        </p>
      )}

      {!data.paymentsReady && (
        <p className={s.warn}>
          <WarningCircle size={18} weight="fill" />
          Payments are not connected on this server, so no plan can be bought yet.
        </p>
      )}
      {error && <p className={s.warn}><WarningCircle size={18} weight="fill" /> {error}</p>}

      <div className={s.plans}>
        {data.plans.map((plan) => (
          <section key={plan.id} className={plan.featured ? `${s.plan} ${s.featured}` : s.plan}>
            <h3>{plan.name}</h3>
            <p className={s.blurb}>{plan.blurb}</p>
            <p className={`num ${s.price}`}>
              {plan.priceCents === null ? "Custom" : `$${(plan.priceCents / 100).toFixed(0)}`}
              {plan.priceCents !== null && <span>/month</span>}
            </p>
            <ul>
              {plan.includes.map((line) => (
                <li key={line}><Check size={15} weight="bold" /> {line}</li>
              ))}
            </ul>
            <button
              type="button"
              className={plan.featured ? "btn" : "btn btn-ghost"}
              disabled={
                plan.priceCents === 0 ||
                !data.paymentsReady ||
                data.current === plan.id ||
                openingPlan !== null
              }
              onClick={() => startCheckout(plan.id)}
            >
              {data.current === plan.id
                ? "Current plan"
                : plan.priceCents === 0
                  ? "Included free"
                  : openingPlan === plan.id
                    ? "Opening Stripe…"
                    : data.paymentsReady
                      ? "Upgrade"
                      : "Payments off"}
            </button>
          </section>
        ))}
      </div>
    </div>
  );
}
