"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowClockwise, ChatText, DownloadSimple, EnvelopeSimple, Phone } from "@phosphor-icons/react";
import s from "./leads.module.css";

type Lead = {
  id: string;
  name: string;
  email: string;
  phone: string;
  source: string;
  topic?: string;
  message: string;
  history?: string;
  status: "new" | "in_progress" | "converted" | "lost";
  createdAt: string;
};

const STATUSES: Lead["status"][] = ["new", "in_progress", "converted", "lost"];
const LABEL: Record<Lead["status"], string> = {
  new: "New",
  in_progress: "In progress",
  converted: "Converted",
  lost: "Lost",
};

export function LeadsClient({ canEdit }: { canEdit: boolean }) {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [filter, setFilter] = useState<"all" | Lead["status"]>("all");
  const [loading, setLoading] = useState(true);
  const [callingId, setCallingId] = useState<string | null>(null);
  const [callNotice, setCallNotice] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const response = await fetch("/api/leads", { cache: "no-store" });
    if (!response.ok) return setLoading(false);
    const data = await response.json();
    setLeads(data.leads);
    setCounts(data.counts);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(load, 20_000);
    return () => window.clearInterval(timer);
  }, [load]);

  async function move(id: string, status: Lead["status"]) {
    setLeads((current) => current.map((lead) => (lead.id === id ? { ...lead, status } : lead)));
    await fetch("/api/leads", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    void load();
  }

  async function queueAiCall(lead: Lead) {
    if (!lead.phone || callingId) return;
    setCallingId(lead.id);
    setCallNotice("");
    try {
      const response = await fetch("/api/calls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: lead.id,
          phone: lead.phone,
          name: lead.name || undefined,
          reason: lead.topic || lead.message || undefined,
          context: lead.history || lead.message || undefined,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      setCallNotice(
        response.ok
          ? `Call brief queued for ${lead.name || lead.phone} in /calls.`
          : data.error || "Could not queue call.",
      );
    } catch {
      setCallNotice("Could not reach server.");
    } finally {
      setCallingId(null);
    }
  }

  const shown = filter === "all" ? leads : leads.filter((lead) => lead.status === filter);

  return (
    <div className={s.wrap}>
      <div className={s.bar}>
        <div className={s.filters}>
          <button type="button" data-on={filter === "all" || undefined} onClick={() => setFilter("all")}>
            All <span className="num">{leads.length}</span>
          </button>
          {STATUSES.map((status) => (
            <button key={status} type="button" data-on={filter === status || undefined} onClick={() => setFilter(status)}>
              {LABEL[status]} <span className="num">{counts[status] ?? 0}</span>
            </button>
          ))}
        </div>
        <div className={s.barRight}>
          <a href="/api/leads?format=csv" download className="btn btn-ghost btn-sm">
            <DownloadSimple size={15} weight="bold" /> Excel (.csv)
          </a>
          <button type="button" className={s.refresh} onClick={load} aria-label="Refresh">
            <ArrowClockwise size={16} weight="bold" />
          </button>
        </div>
      </div>

      {callNotice && <p className={s.notice}>{callNotice}</p>}

      {loading ? (
        <p className={s.muted}>Loading…</p>
      ) : shown.length === 0 ? (
        <div className={s.empty}>
          <p>
            No leads here yet. The moment a visitor leaves a name, phone number, or email in the chat,
            they land in this CRM table with their topic and full conversation history.
          </p>
        </div>
      ) : (
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead>
              <tr>
                <th>Client</th>
                <th>Phone &amp; Email</th>
                <th>Service / Topic &amp; History</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((lead) => {
                const displayName = lead.name || "Website visitor";
                const topicText = lead.topic || lead.message || "Requested contact";
                const hasHistory = Boolean(lead.history && lead.history.trim().length > 0);
                const isOpen = expandedId === lead.id;

                return (
                  <tr key={lead.id} data-status={lead.status}>
                    <td>
                      <div className={s.clientCell}>
                        <span className={s.avatar}>{(lead.name || lead.phone || "?").replace(/^\+/, "").slice(0, 1).toUpperCase()}</span>
                        <div>
                          <b>{displayName}</b>
                          <div className={s.subMeta}>
                            <span className={s.source}>{lead.source}</span>
                            <time className="num" dateTime={lead.createdAt}>
                              {new Date(lead.createdAt).toLocaleString()}
                            </time>
                          </div>
                        </div>
                      </div>
                    </td>

                    <td>
                      <div className={s.contactCell}>
                        {lead.phone ? (
                          <a href={`tel:${lead.phone.replace(/\s/g, "")}`} className={s.phoneLink}>
                            <Phone size={14} weight="fill" /> {lead.phone}
                          </a>
                        ) : (
                          <span className={s.muted}>—</span>
                        )}
                        {lead.email && (
                          <a href={`mailto:${lead.email}`} className={s.emailLink}>
                            <EnvelopeSimple size={14} /> {lead.email}
                          </a>
                        )}
                      </div>
                    </td>

                    <td>
                      <div className={s.topicCell}>
                        <p className={s.topicText}>{topicText}</p>
                        {hasHistory && (
                          <button
                            type="button"
                            className={s.historyToggle}
                            onClick={() => setExpandedId(isOpen ? null : lead.id)}
                          >
                            <ChatText size={13} weight="bold" />
                            {isOpen ? "Hide chat history" : "View chat history"}
                          </button>
                        )}
                        {isOpen && lead.history && (
                          <pre className={s.historyBox}>{lead.history}</pre>
                        )}
                      </div>
                    </td>

                    <td>
                      <select
                        className={s.statusSelect}
                        value={lead.status}
                        disabled={!canEdit}
                        onChange={(event) => move(lead.id, event.target.value as Lead["status"])}
                        aria-label={`Status for ${displayName}`}
                      >
                        {STATUSES.map((status) => (
                          <option key={status} value={status}>{LABEL[status]}</option>
                        ))}
                      </select>
                    </td>

                    <td>
                      <div className={s.actionCell}>
                        {lead.phone && (
                          <a href={`tel:${lead.phone.replace(/\s/g, "")}`} className="btn btn-sm">
                            <Phone size={14} weight="fill" /> Call
                          </a>
                        )}
                        {lead.phone && canEdit && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={callingId === lead.id}
                            onClick={() => void queueAiCall(lead)}
                          >
                            {callingId === lead.id ? "Queuing…" : "AI Call"}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
