"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, PencilSimple, X } from "@phosphor-icons/react";
import styles from "./app-shell.module.css";

export function WorkspaceTitle({
  companyId,
  canEdit,
}: {
  companyId: string;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [current, setCurrent] = useState(companyId);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(companyId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/workspace/rename", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        companyId?: string;
        error?: string;
      };
      if (!res.ok || !data.companyId) {
        setError(data.error || "Could not rename workspace.");
        return;
      }
      setCurrent(data.companyId);
      setDraft(data.companyId);
      setEditing(false);
      router.refresh();
    } catch {
      setError("Network error while renaming.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={styles.workspaceTitle}>
      <span>Workspace</span>
      {editing ? (
        <form onSubmit={save} className={styles.renameForm}>
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="e.g. baskinltd or ai-flow"
            maxLength={60}
            autoFocus
            disabled={saving}
            aria-label="Workspace name"
          />
          <button type="submit" disabled={saving} aria-label="Save workspace name" title="Save">
            <Check weight="bold" />
          </button>
          <button
            type="button"
            onClick={() => {
              setEditing(false);
              setDraft(current);
              setError("");
            }}
            disabled={saving}
            aria-label="Cancel rename"
            title="Cancel"
          >
            <X weight="bold" />
          </button>
          {error && <small className={styles.renameError}>{error}</small>}
        </form>
      ) : (
        <div className={styles.workspaceRow}>
          <b>{current}</b>
          {canEdit && (
            <button
              type="button"
              className={styles.renameBtn}
              onClick={() => {
                setDraft(current);
                setError("");
                setEditing(true);
              }}
              title="Rename workspace"
              aria-label="Rename workspace"
            >
              <PencilSimple weight="bold" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
