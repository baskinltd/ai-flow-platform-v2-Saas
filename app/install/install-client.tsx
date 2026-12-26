"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle,
  Copy,
  DownloadSimple,
  Eye,
  Globe,
  ArrowClockwise,
  PaperPlaneTilt,
  Warning,
} from "@phosphor-icons/react";
import s from "./install.module.css";

type Guide = {
  id: string;
  label: string;
  time: string;
  download?: {
    href: string;
    label: string;
    note: string;
  };
  primaryTitle?: string;
  steps: string[];
  altTitle?: string;
  altSteps?: string[];
  gotcha: string;
};

const GUIDES: Guide[] = [
  {
    id: "html",
    label: "Plain HTML",
    time: "2 minutes",
    steps: [
      "Open the file every page of the site shares. It is usually index.html, or a template named footer, layout, or base.",
      "Scroll to the very bottom and find the line that reads </body>.",
      "Paste the snippet on its own line directly above </body>.",
      "Save the file and upload it to the server, replacing the old one.",
      "Open the site in a new tab. A chat button appears in the bottom right corner.",
    ],
    gotcha: "If the site has several HTML files, the snippet has to go into each one, unless they all share a single template.",
  },
  {
    id: "wordpress",
    label: "WordPress",
    time: "2 minutes",
    download: {
      href: "/downloads/ai-flow-wordpress-plugin.zip",
      label: "Download WordPress plugin (.zip)",
      note: "Official AI FLOW WordPress plugin — zero theme edits, survives theme updates.",
    },
    primaryTitle: "Option 1: Upload the AI FLOW WordPress plugin (recommended)",
    steps: [
      "Download ai-flow-wordpress-plugin.zip using the button above.",
      "Sign in to your WordPress admin at yoursite.com/wp-admin.",
      "Go to Plugins → Add New → Upload Plugin, select the ZIP file, and click Install Now, then Activate.",
      "Open Settings → AI FLOW in the left menu.",
      "Paste your Company ID (and confirm the Platform URL), then click Save Changes.",
    ],
    altTitle: "Option 2: Paste the 1-line snippet with WPCode",
    altSteps: [
      "Go to Plugins → Add New Plugin, install and activate WPCode.",
      "In the left menu open Code Snippets → Header & Footer.",
      "Paste the snippet above into the Footer box (not the Header box) and click Save Changes.",
    ],
    gotcha: "Do not edit theme files directly. A theme update wipes those changes, and the widget disappears with them.",
  },
  {
    id: "shopify",
    label: "Shopify",
    time: "3 minutes",
    primaryTitle: "Option 1: Shopify Theme App Embed (no code edits)",
    steps: [
      "Install the AI FLOW Chat & Booking app on your Shopify store.",
      "In Shopify admin open Online Store → Themes, then click Customize on your live theme.",
      "Open the App embeds panel in the left sidebar and switch on AI FLOW Chat Widget.",
      "Paste your Company ID and verify the Platform URL, then click Save.",
    ],
    altTitle: "Option 2: Paste the 1-line snippet in theme.liquid",
    altSteps: [
      "In Shopify admin open Online Store → Themes, click the three dots on your live theme, then Edit code.",
      "In the Layout folder on the left open theme.liquid.",
      "Press Ctrl+F (or Cmd+F on Mac) and search for </body>.",
      "Paste the snippet on the line directly above </body> and click Save.",
    ],
    gotcha: "If you use Option 2 (editing theme.liquid), duplicate your theme first (three dots → Duplicate) so you have a clean backup.",
  },
  {
    id: "wix",
    label: "Wix",
    time: "2 minutes",
    steps: [
      "Open your site dashboard and go to Settings.",
      "Scroll to Advanced and choose Custom Code.",
      "Press Add Custom Code in the top right.",
      "Paste the snippet into the code box and name it AI FLOW.",
      "Under Add Code to Pages choose All pages, and under Place Code in choose Body - end.",
      "Press Apply, then publish the site.",
    ],
    gotcha: "Custom code needs a paid Wix plan. On the free plan the option is greyed out.",
  },
  {
    id: "webflow",
    label: "Webflow",
    time: "2 minutes",
    steps: [
      "Open the project and press the gear icon for Project Settings.",
      "Open the Custom Code tab.",
      "Paste the snippet into the Footer Code box.",
      "Press Save Changes.",
      "Press Publish in the top right, and confirm the domain.",
    ],
    gotcha: "Custom code only runs on a published site. It will not appear in the Designer preview.",
  },
  {
    id: "tilda",
    label: "Tilda",
    time: "2 minutes",
    steps: [
      "Open the site and press Site Settings.",
      "Choose More, then find HTML code for the BODY section.",
      "Paste the snippet there and press Save.",
      "Return to the page list and press Publish all pages.",
    ],
    gotcha: "One page republished on its own is not enough. Use Publish all pages, otherwise the widget shows on some pages only.",
  },
  {
    id: "squarespace",
    label: "Squarespace",
    time: "2 minutes",
    steps: [
      "Open Settings, then Advanced, then Code Injection.",
      "Paste the snippet into the Footer box.",
      "Press Save in the top left corner.",
    ],
    gotcha: "Code Injection needs a Business plan or higher. On Personal the section is not available.",
  },
];

export function InstallClient({ companyId: initialCompanyId, origin }: { companyId: string; origin: string }) {
  const [companyId, setCompanyId] = useState(initialCompanyId);
  const [editingId, setEditingId] = useState(false);
  const [customName, setCustomName] = useState(initialCompanyId === "preview" ? "" : initialCompanyId);
  const [savingId, setSavingId] = useState(false);
  const [idNotice, setIdNotice] = useState("");
  const [guide, setGuide] = useState(GUIDES[1]); // WordPress first for 1-click plugin install
  const [position, setPosition] = useState<"right" | "left">("right");
  const [copied, setCopied] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [install, setInstall] = useState<{ installed: boolean; hosts: string[]; lastSeen: string | null } | null>(null);
  const [helper, setHelper] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState("");

  const isPreview = companyId === "preview";
  const posAttr = position === "left" ? ' data-position="left"' : "";
  const snippet = `<script src="${origin}/widget.js" data-company-id="${companyId}"${posAttr} defer></script>`;

  const check = useCallback(async () => {
    setChecking(true);
    const response = await fetch("/api/widget/verify");
    if (response.ok) setInstall(await response.json());
    setChecking(false);
  }, []);

  useEffect(() => {
    void check();
    const timer = window.setInterval(check, 20_000);
    return () => window.clearInterval(timer);
  }, [check]);

  async function copy() {
    await navigator.clipboard.writeText(snippet);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  async function copyCompanyId() {
    await navigator.clipboard.writeText(companyId);
    setCopiedId(true);
    window.setTimeout(() => setCopiedId(false), 2000);
  }

  async function saveCustomId(event: React.FormEvent) {
    event.preventDefault();
    if (!customName.trim() || savingId) return;
    setSavingId(true);
    setIdNotice("");
    try {
      const response = await fetch("/api/workspace/rename", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: customName.trim() }),
      });
      const data = (await response.json().catch(() => ({}))) as { companyId?: string; error?: string };
      if (!response.ok || !data.companyId) {
        setIdNotice(data.error || "Could not update Company ID.");
      } else {
        setCompanyId(data.companyId);
        setCustomName(data.companyId);
        setEditingId(false);
        setIdNotice(`Saved! Your Company ID is now "${data.companyId}".`);
      }
    } catch {
      setIdNotice("Network error while saving Company ID.");
    } finally {
      setSavingId(false);
    }
  }

  async function sendInstructions(event: React.FormEvent) {
    event.preventDefault();
    setSending(true);
    setSent("");
    const response = await fetch("/api/widget/instructions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to: helper, platform: guide.id }),
    });
    const data = await response.json();
    setSending(false);
    setSent(response.ok ? `Sent to ${helper}.` : data.error ?? "Could not send that.");
    if (response.ok) setHelper("");
  }

  return (
    <div className={s.wrap}>
      <section className={s.panel}>
        <div className={s.quickHead}>
          <div>
            <h2>Install Flo in 60 seconds</h2>
            <p className={s.muted}>
              Free forever (50 AI replies/month, all world languages). Paste one line or upload our WordPress plugin — Flo the Dalmatian appears right on your site.
            </p>
          </div>
          {isPreview && (
            <Link href="/login?returnTo=/install" className="btn btn-sm">
              Get your free Company ID
            </Link>
          )}
        </div>

        <div className={s.idRow}>
          <div>
            <span className={s.idLabel}>Your Company ID</span>
            <code className={s.idValue}>{companyId}</code>
          </div>
          <div className={s.posToggle} role="group" aria-label="Widget corner">
            <button
              type="button"
              data-on={position === "right" || undefined}
              onClick={() => setPosition("right")}
            >
              Bottom right
            </button>
            <button
              type="button"
              data-on={position === "left" || undefined}
              onClick={() => setPosition("left")}
            >
              Bottom left
            </button>
          </div>
          {!isPreview && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setEditingId((v) => !v);
                setIdNotice("");
              }}
            >
              {editingId ? "Cancel" : "Customize ID"}
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-sm" onClick={copyCompanyId}>
            {copiedId ? <><CheckCircle weight="fill" /> Copied ID</> : <><Copy weight="fill" /> Copy ID</>}
          </button>
        </div>

        {!isPreview && editingId && (
          <form
            onSubmit={saveCustomId}
            style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center", marginBottom: "12px" }}
          >
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="e.g. AI FLOW or Bella Salon"
              aria-label="Custom Company ID or business name"
              style={{
                flex: "1 1 220px",
                padding: "9px 12px",
                borderRadius: "10px",
                border: "1px solid rgba(255,255,255,0.18)",
                background: "rgba(255,255,255,0.05)",
                color: "inherit",
              }}
              required
            />
            <button type="submit" className="btn btn-sm" disabled={savingId}>
              {savingId ? "Saving…" : "Save Company ID"}
            </button>
          </form>
        )}
        {idNotice && <p className={s.muted} style={{ marginTop: 0, marginBottom: "10px" }}>{idNotice}</p>}

        <pre className={s.code}><code>{snippet}</code></pre>

        <div className={s.actions}>
          <button type="button" className="btn" onClick={copy}>
            {copied ? <><CheckCircle weight="fill" /> Copied</> : <><Copy weight="fill" /> Copy 1-line snippet</>}
          </button>
          <a href="/downloads/ai-flow-wordpress-plugin.zip" download className="btn btn-ghost">
            <DownloadSimple weight="bold" /> WordPress plugin (.zip)
          </a>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setPreviewOpen((v) => !v)}
          >
            <Eye weight="bold" /> {previewOpen ? "Hide live preview" : "Preview Flo live"}
          </button>
        </div>

        {previewOpen && (
          <div className={s.previewBox}>
            <p className={s.muted}>Live preview of your Dalmatian Flo widget (voice + all world languages):</p>
            <iframe
              src={`/embed?company=${encodeURIComponent(companyId)}`}
              title="AI FLOW Dalmatian Widget Preview"
              allow="microphone; autoplay"
              className={s.previewFrame}
            />
          </div>
        )}
      </section>

      <section className={s.panel}>
        <h2>Where it goes</h2>
        <div className={s.tabs} role="tablist">
          {GUIDES.map((entry) => (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={guide.id === entry.id}
              data-on={guide.id === entry.id || undefined}
              onClick={() => setGuide(entry)}
            >
              {entry.label}
            </button>
          ))}
        </div>
        <div className={s.guide}>
          <p className={s.time}>About {guide.time}</p>
          {guide.download && (
            <div className={s.downloadCard}>
              <div>
                <b>Ready-made plugin package</b>
                <p className={s.muted}>{guide.download.note}</p>
              </div>
              <a href={guide.download.href} download className="btn btn-sm">
                <DownloadSimple weight="bold" /> {guide.download.label}
              </a>
            </div>
          )}
          {guide.primaryTitle && <h3 className={s.optionTitle}>{guide.primaryTitle}</h3>}
          <ol className={s.steps}>
            {guide.steps.map((step) => <li key={step}>{step}</li>)}
          </ol>
          {guide.altSteps && guide.altSteps.length > 0 && (
            <div className={s.altSection}>
              {guide.altTitle && <h3 className={s.optionTitle}>{guide.altTitle}</h3>}
              <ol className={s.steps}>
                {guide.altSteps.map((step) => <li key={step}>{step}</li>)}
              </ol>
            </div>
          )}
          <p className={s.gotcha}><Warning size={17} weight="fill" /> {guide.gotcha}</p>
        </div>

        <form className={s.handoff} onSubmit={sendInstructions}>
          <label htmlFor="helper">Not the one who edits the site? Send it to whoever is.</label>
          <div className={s.handoffRow}>
            <input
              id="helper"
              type="email"
              value={helper}
              onChange={(event) => setHelper(event.target.value)}
              placeholder="developer@example.com"
              required
            />
            <button className="btn" type="submit" disabled={sending}>
              <PaperPlaneTilt weight="fill" /> {sending ? "Sending…" : "Send instructions"}
            </button>
          </div>
          <p className={s.muted}>{sent}</p>
        </form>
      </section>

      <section className={s.panel}>
        <h2>Step 2: Connect your own Stripe &amp; Google Calendar</h2>
        <p className={s.muted} style={{ marginTop: 0 }}>
          Every business connects its own Stripe account so customer payments go straight to your bank account with zero middleman:
        </p>
        <ol className={s.steps}>
          <li>Create a free Stripe account at <a href="https://stripe.com" target="_blank" rel="noopener noreferrer" style={{ textDecoration: "underline" }}>stripe.com</a> and generate a Payment Link in <b>Stripe Dashboard → Payment Links</b>.</li>
          <li>Open <Link href="/settings" style={{ textDecoration: "underline" }}>Settings → Stripe payments in chat</Link>, paste your Payment Link, and enable <b>Hold slot &amp; require Stripe payment</b> if you want payment before booking confirmation.</li>
          <li>Open <Link href="/calendar" style={{ textDecoration: "underline" }}>Calendar → Connect</Link> so Flo checks your busy events in Google Calendar and books confirmed clients automatically.</li>
        </ol>
      </section>

      <section className={s.panel} data-live={install?.installed || undefined}>
        <div className={s.checkHead}>
          <h2>Is it live?</h2>
          <button type="button" onClick={check} aria-label="Check again" disabled={checking}>
            <ArrowClockwise size={16} weight="bold" />
          </button>
        </div>

        {install?.installed ? (
          <>
            <p className={s.live}><CheckCircle size={20} weight="fill" /> The widget is answering on your site.</p>
            <ul className={s.hosts}>
              {install.hosts.map((host) => (
                <li key={host}><Globe size={16} /> {host}</li>
              ))}
            </ul>
            {install.lastSeen && (
              <p className={s.muted}>Last seen {new Date(install.lastSeen).toLocaleString()}</p>
            )}
          </>
        ) : (
          <p className={s.muted}>
            Nothing has reported in yet. Paste the snippet, open your site once, and this turns green on its own.
          </p>
        )}
      </section>
    </div>
  );
}
