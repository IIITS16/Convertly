"use client";

import Link from "next/link";
import { useState } from "react";
import { ShieldCheck, Trash2 } from "lucide-react";
import { ApiClientError, deleteAllSessionFiles } from "@/lib/api-client";

export function SiteHeader() {
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  async function handleDeleteAll() {
    setDeleting(true);
    setNotice(null);
    try {
      const res = await deleteAllSessionFiles();
      if (res.verified) {
        setNotice({
          kind: "ok",
          text: `Verified deletion: ${res.deleted_files} upload(s), ${res.deleted_jobs} job(s), and ${res.storage_objects_removed} stored object(s) removed.`,
        });
      } else {
        setNotice({
          kind: "err",
          text: "Deletion could not be fully verified yet. Please retry.",
        });
      }
    } catch (err) {
      setNotice({
        kind: "err",
        text:
          err instanceof ApiClientError
            ? err.message
            : "Could not reach backend to verify deletion.",
      });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <header className="border-b border-[var(--ff-border)] bg-[var(--ff-surface)]">
      <a
        href="#main-content"
        className="visually-hidden fixed top-2 left-2 z-50 rounded-md bg-[var(--ff-accent)] px-4 py-2 text-sm font-semibold text-[var(--ff-accent-text)]"
      >
        Skip to main content
      </a>
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="flex items-center gap-2 text-lg font-semibold tracking-tight text-[var(--ff-text)]"
          >
            <ShieldCheck className="h-5 w-5 text-[var(--ff-accent)]" aria-hidden="true" />
            <span>FileForge</span>
          </Link>
          <nav aria-label="Primary" className="flex flex-wrap items-center gap-1 sm:gap-2">
            <Link
              href="/tools/image-convert"
              className="inline-flex min-h-11 items-center rounded-md px-3 py-2 text-sm font-medium text-[var(--ff-text-muted)] hover:bg-[var(--ff-surface-muted)] hover:text-[var(--ff-text)]"
            >
              Image Studio
            </Link>
            <Link
              href="/tools/image-target-size"
              className="inline-flex min-h-11 items-center rounded-md px-3 py-2 text-sm font-medium text-[var(--ff-text-muted)] hover:bg-[var(--ff-surface-muted)] hover:text-[var(--ff-text)]"
            >
              Target KB
            </Link>
            <Link
              href="/tools/pdf-merge"
              className="inline-flex min-h-11 items-center rounded-md px-3 py-2 text-sm font-medium text-[var(--ff-text-muted)] hover:bg-[var(--ff-surface-muted)] hover:text-[var(--ff-text)]"
            >
              PDF Tools
            </Link>
          </nav>
        </div>

        <button
          type="button"
          onClick={handleDeleteAll}
          disabled={deleting}
          className="ff-control inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--ff-border)] bg-[var(--ff-surface)] px-3.5 py-2 text-sm font-medium text-[var(--ff-text)] hover:bg-[var(--ff-surface-muted)] disabled:opacity-60"
        >
          <Trash2 className="h-4 w-4 text-[var(--ff-danger)]" aria-hidden="true" />
          <span>{deleting ? "Deleting..." : "Delete my files now"}</span>
        </button>
      </div>

      {notice ? (
        <div
          role="status"
          aria-live="polite"
          className={`border-t border-[var(--ff-border)] px-4 py-2 text-center text-sm ${
            notice.kind === "ok"
              ? "bg-[var(--ff-surface-muted)] text-[var(--ff-success)]"
              : "bg-[var(--ff-surface-muted)] text-[var(--ff-danger)]"
          }`}
        >
          {notice.text}
        </div>
      ) : null}
    </header>
  );
}
