"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowClockwise, Check, Phone, PlusCircle, Sparkle, Warning } from "@phosphor-icons/react";
import { OUTCOMES, OUTCOME_LABEL, type Call, type Outcome } from "@/lib/calls/types";
import s from "./calls.module.css";

type Queueable = { id: string; name: string; phone: string; source: string; message: string; createdAt: string };
type Need = { name: string; done: boolean; note: string };
type Payload = {
  calls: Call[];
  stats: { waiting: number; called: number; reached: number; booked: number; conversion: number };
  queueable: Queueable[];
  telephony: {
    ready: boolean;
    provider: string | null;
    phoneNumber?: string | null;
    hasApiKey?: boolean;
    hasAccountSid?: boolean;
    missing: string[];
    needs: Need[];
  };
};

export function CallsClient({ signedIn }: { signedIn: boolean }) {
  const [data, setData] = useState<Payload | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "unauth" | "error">(signedIn ? "loading" : "unauth");
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [dialName, setDialName] = useState("");
  const [dialPhone, setDialPhone] = useState("");
  const [dialReason, setDialReason] = useState("");
  const [dialMsg, setDialMsg] = useState("");
  const [actionToast, setActionToast] = useState("");

  // In-app Vapi / Twilio setup form
  const [showSetup, setShowSetup] = useState(false);
  const [provider, setProvider] = useState<"vapi" | "twilio">("vapi");
  const [apiKey, setApiKey] = useState("");
  const [accountSid, setAccountSid] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [assistantId, setAssistantId] = useState("");
  const [setupMsg, setSetupMsg] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/calls", { cache: "no-store" });
      if (response.status === 401) {
        setStatus("unauth");
        return;
      }
      if (!response.ok) {
        setStatus("error");
        return;
      }
      setData((await response.json()) as Payload);
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    if (signedIn) void load();
  }, [signedIn, load]);

  if (!signedIn || status === "unauth") {
    return (
      <section className={`panel ${s.emptyState}`}>
        <h2>Sign in to see who is waiting for a call</h2>
        <p className={s.empty}>
          View leads who left a phone number, generate AI call briefs from their conversation, and log outcomes.
        </p>
        <div className={s.emptyActions}>
          <Link href="/login" className="btn btn-sm">Sign in</Link>
        </div>
      </section>
    );
  }
  if (status === "loading") return <p className={s.empty}>Loading…</p>;
  if (status === "error" || !data) {
    return (
      <section className={`panel ${s.emptyState}`}>
        <h2>Could not load calls</h2>
        <p className={s.empty}>Something went wrong while loading your call queue. Try signing in again or refreshing.</p>
        <div className={s.emptyActions}>
          <Link href="/login" className="btn btn-sm">Sign in</Link>
        </div>
      </section>
    );
  }

  async function queue(lead: Queueable) {
    setBusy(lead.id);
    await fetch("/api/calls", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        leadId: lead.id,
        name: lead.name,
        phone: lead.phone,
        reason: `Wrote on ${lead.source} and left a number.`,
        context: lead.message,
      }),
    });
    await load();
    setBusy(null);
  }

  async function brief(call: Call) {
    setBusy(call.id);
    await fetch("/api/calls", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: call.id, action: "script" }),
    });
    await load();
    setBusy(null);
  }

  async function record(call: Call, outcome: Outcome) {
    setBusy(call.id);
    setActionToast("");
    try {
      const dueAt =
        outcome === "callback" ? new Date(Date.now() + 24 * 3600_000).toISOString() : undefined;
      const res = await fetch("/api/calls", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: call.id, action: "outcome", outcome, notes, dueAt }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setActionToast(json.error || "Could not update call status.");
        return;
      }
      setNotes("");
      setOpen(null);
      setActionToast(
        outcome === "callback" || outcome === "no_answer"
          ? `Saved "${OUTCOME_LABEL[outcome]}" — kept in queue for follow-up.`
          : `Saved "${OUTCOME_LABEL[outcome]}" — moved to completed.`,
      );
      await load();
    } finally {
      setBusy(null);
    }
  }

  async function dialWithAi(call: Call) {
    setBusy(`dial-${call.id}`);
    setActionToast("");
    try {
      const res = await fetch("/api/calls", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: call.id, action: "dial" }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string; externalCallId?: string };
      if (!res.ok) {
        setActionToast(json.error || "Could not start AI call.");
        if (!data?.telephony.ready) setShowSetup(true);
        return;
      }
      setActionToast(`AI call started for ${call.name || call.phone}!`);
      await load();
    } finally {
      setBusy(null);
    }
  }

  async function saveTelephony(event: React.FormEvent) {
    event.preventDefault();
    setBusy("telephony-save");
    setSetupMsg("");
    try {
      const res = await fetch("/api/calls", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, apiKey, accountSid, phoneNumber, assistantId }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setSetupMsg(json.error || "Could not save provider settings.");
        return;
      }
      setApiKey("");
      setSetupMsg(`Saved ${provider.toUpperCase()} configuration. You can now click "AI Call now" on any lead!`);
      await load();
    } finally {
      setBusy(null);
    }
  }

  async function addDirectCall(event: React.FormEvent) {
    event.preventDefault();
    const cleanPhone = dialPhone.trim();
    if (!cleanPhone) return;
    setBusy("direct-add");
    setDialMsg("");
    try {
      const res = await fetch("/api/calls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: dialName.trim() || "Customer",
          phone: cleanPhone,
          reason: dialReason.trim() || "Direct CRM call",
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setDialMsg(json.error || "Could not add to queue.");
      } else {
        setDialName("");
        setDialPhone("");
        setDialReason("");
        setDialMsg("Added to call queue.");
        await load();
      }
    } finally {
      setBusy(null);
    }
  }

  const waiting = data.calls.filter((call) => call.status !== "done");
  const done = data.calls.filter((call) => call.status === "done");

  return (
    <div className={s.page}>
      <section className={s.stats}>
        {[
          ["Waiting", data.stats.waiting],
          ["Called", data.stats.called],
          ["Reached", data.stats.reached],
          ["Booked", data.stats.booked],
          ["Of those reached", `${data.stats.conversion}%`],
        ].map(([label, value]) => (
          <div key={String(label)}>
            <b className="num">{value}</b>
            <span>{label}</span>
          </div>
        ))}
      </section>

      <section className={`panel ${s.notice}`}>
        <div className={s.noticeHead}>
          {data.telephony.ready ? <Check weight="bold" /> : <Warning weight="fill" />}
          <div style={{ flex: 1 }}>
            <b>
              {data.telephony.ready
                ? `AI calling connected via ${data.telephony.provider?.toUpperCase()}`
                : "Connect Vapi or Twilio for automated AI calls"}
            </b>
            <p>
              {data.telephony.ready
                ? `Active line: ${data.telephony.phoneNumber}. Click "AI Call now" on any queued lead below to dial automatically.`
                : "Direct 1-click calls from your phone/Mac work right now. Connect Vapi (fastest) or Twilio below so Flo can place automated AI voice calls."}
            </p>
          </div>
          <button type="button" className={s.ghost} onClick={() => setShowSetup((v) => !v)}>
            {showSetup ? "Hide setup" : data.telephony.ready ? "Edit provider" : "Connect Vapi / Twilio"}
          </button>
        </div>

        {showSetup && (
          <form onSubmit={saveTelephony} className={s.dialerRow}>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value as "vapi" | "twilio")}
              style={{ minHeight: 42, padding: "0 12px", borderRadius: 10, border: "1px solid var(--line)", background: "var(--surface-soft)", color: "var(--text)" }}
            >
              <option value="vapi">Vapi (AI Voice — fastest)</option>
              <option value="twilio">Twilio Voice</option>
            </select>
            {provider === "twilio" && (
              <input
                type="text"
                placeholder="Twilio Account SID (AC...)"
                value={accountSid}
                onChange={(e) => setAccountSid(e.target.value)}
                required={!data.telephony.hasAccountSid}
              />
            )}
            <input
              type="password"
              placeholder={provider === "vapi" ? "Vapi Private API Key" : "Twilio Auth Token"}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              required={!data.telephony.hasApiKey}
            />
            <input
              type="text"
              placeholder={provider === "vapi" ? "Vapi Phone Number ID" : "Twilio From Number (+1...)"}
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              required
            />
            {provider === "vapi" && (
              <input
                type="text"
                placeholder="Vapi Assistant ID (optional)"
                value={assistantId}
                onChange={(e) => setAssistantId(e.target.value)}
              />
            )}
            <button type="submit" className={s.primary} disabled={busy === "telephony-save"}>
              {busy === "telephony-save" ? "Saving…" : "Save provider"}
            </button>
          </form>
        )}
        {setupMsg && <p className={s.dialerMsg}>{setupMsg}</p>}

        {!data.telephony.ready && (
          <ul className={s.needs}>
            {data.telephony.needs.map((need) => (
              <li key={need.name} data-done={need.done}>
                {need.done ? <Check weight="bold" /> : <span className={s.dot} />}
                <div>
                  <b>{need.name}</b>
                  <small>{need.note}</small>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {actionToast && <p className={s.dialerMsg}>{actionToast}</p>}

      <section className={`panel ${s.dialer}`}>
        <div className={s.dialerHead}>
          <b>Call directly from CRM</b>
          <span>Enter a customer&rsquo;s number to dial immediately or add them to your AI call queue.</span>
        </div>
        <form onSubmit={addDirectCall} className={s.dialerRow}>
          <input
            type="text"
            placeholder="Customer name"
            value={dialName}
            onChange={(e) => setDialName(e.target.value)}
          />
          <input
            type="tel"
            placeholder="+1 555 123 4567"
            value={dialPhone}
            onChange={(e) => setDialPhone(e.target.value)}
            required
          />
          <input
            type="text"
            placeholder="Note / service (optional)"
            value={dialReason}
            onChange={(e) => setDialReason(e.target.value)}
          />
          {dialPhone.trim() && (
            <a
              href={`tel:${dialPhone.replace(/[^\d+]/g, "")}`}
              className={s.primary}
            >
              <Phone weight="fill" /> Call now
            </a>
          )}
          <button type="submit" className={s.ghost} disabled={busy === "direct-add" || !dialPhone.trim()}>
            <PlusCircle weight="fill" /> {busy === "direct-add" ? "Adding…" : "Add to queue"}
          </button>
        </form>
        {dialMsg && <p className={s.dialerMsg}>{dialMsg}</p>}
      </section>

      <div className={s.board}>
        <section>
          <h2 className={s.sectionTitle}>To call <span>{waiting.length}</span></h2>

          {!waiting.length && <p className={s.empty}>Nobody is waiting. Add someone from the right.</p>}

          {waiting.map((call) => (
            <article key={call.id} className={`panel ${s.call}`}>
              <header>
                <div>
                  <b>{call.name || "No name given"}</b>
                  <a href={`tel:${call.phone.replace(/\s/g, "")}`} className={s.phone}>
                    <Phone weight="fill" /> {call.phone}
                  </a>
                </div>
                {call.attempts > 0 && <span className={s.attempts}>{call.attempts} tried</span>}
              </header>

              <p className={s.reason}>{call.reason}</p>
              {call.context && <p className={s.context}>&ldquo;{call.context}&rdquo;</p>}

              {call.script ? (
                <div className={s.script}>
                  <p className={s.scriptLabel}>Open with</p>
                  <p className={s.opening}>{call.script.opening}</p>

                  {!!call.script.points.length && (
                    <>
                      <p className={s.scriptLabel}>Cover</p>
                      <ul>{call.script.points.map((point) => <li key={point}>{point}</li>)}</ul>
                    </>
                  )}

                  {!!call.script.objections.length && (
                    <>
                      <p className={s.scriptLabel}>If they say</p>
                      <dl>
                        {call.script.objections.map((item) => (
                          <div key={item.heard}>
                            <dt>{item.heard}</dt>
                            <dd>{item.answer}</dd>
                          </div>
                        ))}
                      </dl>
                    </>
                  )}

                  <p className={s.scriptLabel}>Ask for the appointment</p>
                  <p className={s.opening}>{call.script.closing}</p>
                </div>
              ) : (
                <button
                  type="button"
                  className={s.ghost}
                  disabled={busy === call.id}
                  onClick={() => brief(call)}
                >
                  <Sparkle weight="fill" />
                  {busy === call.id ? "Writing the brief…" : "Write me a brief for this person"}
                </button>
              )}

              {open === call.id ? (
                <div className={s.outcome}>
                  <textarea
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    placeholder="What was said?"
                    rows={2}
                  />
                  <div className={s.outcomeRow}>
                    {OUTCOMES.map((outcome) => (
                      <button
                        key={outcome}
                        type="button"
                        data-kind={outcome}
                        disabled={busy === call.id}
                        onClick={() => record(call, outcome)}
                      >
                        {OUTCOME_LABEL[outcome]}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className={s.primary}
                    disabled={busy === `dial-${call.id}`}
                    onClick={() => void dialWithAi(call)}
                  >
                    <Phone weight="fill" />
                    {busy === `dial-${call.id}` ? "Dialing…" : "AI Call now"}
                  </button>
                  <button type="button" className={s.ghost} onClick={() => setOpen(call.id)}>
                    Log how it went
                  </button>
                </div>
              )}
            </article>
          ))}
        </section>

        <aside>
          <h2 className={s.sectionTitle}>
            Left a number <span>{data.queueable.length}</span>
            <button type="button" className={s.refresh} onClick={() => load()} aria-label="Refresh">
              <ArrowClockwise weight="bold" />
            </button>
          </h2>

          {!data.queueable.length && <p className={s.empty}>Everyone with a number is already in the queue.</p>}

          {data.queueable.map((lead) => (
            <div key={lead.id} className={`panel ${s.lead}`}>
              <b>{lead.name || lead.phone}</b>
              <small>{lead.source} · {lead.phone}</small>
              {lead.message && <p>{lead.message}</p>}
              <button type="button" disabled={busy === lead.id} onClick={() => queue(lead)}>
                <PlusCircle weight="fill" /> {busy === lead.id ? "Adding…" : "Add to the queue"}
              </button>
            </div>
          ))}

          {!!done.length && (
            <>
              <h2 className={s.sectionTitle}>Done <span>{done.length}</span></h2>
              {done.slice(0, 10).map((call) => (
                <div key={call.id} className={`panel ${s.doneRow}`}>
                  <b>{call.name || call.phone}</b>
                  <span data-kind={call.outcome}>{call.outcome ? OUTCOME_LABEL[call.outcome] : ""}</span>
                  {call.notes && <p>{call.notes}</p>}
                </div>
              ))}
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
