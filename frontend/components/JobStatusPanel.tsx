"use client";

import { useState } from "react";
import { AlertCircle, Clock, Loader2, XCircle } from "lucide-react";
import { ResultPanel } from "@/components/ResultPanel";
import { ApiClientError, deleteOrCancelJob } from "@/lib/api-client";
import type { JobResponse, JobStatus } from "@/lib/api-types";

const ACTIVE_STATES = new Set<JobStatus>([
  "UPLOADING",
  "QUEUED",
  "VALIDATING",
  "PROCESSING",
  "FINALIZING",
]);

export interface JobStatusPanelProps {
  job: JobResponse | null;
  loading: boolean;
  error: string | null;
  onJobUpdated?: () => void;
  onJobDeleted?: () => void;
}

export function JobStatusPanel({
  job,
  loading,
  error,
  onJobUpdated,
  onJobDeleted,
}: JobStatusPanelProps) {
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  if (loading && !job) {
    return (
      <div className="ff-card flex items-center gap-3 rounded-xl border border-[var(--ff-border)] bg-[var(--ff-surface)] p-5 text-sm text-[var(--ff-text-muted)]">
        <Loader2 className="h-5 w-5 animate-spin text-[var(--ff-accent)]" aria-hidden="true" />
        <span>Loading job status...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="ff-card flex items-start gap-3 rounded-xl border border-[var(--ff-danger)] bg-[var(--ff-surface)] p-5 text-sm text-[var(--ff-danger)]"
      >
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <span>{error}</span>
      </div>
    );
  }

  if (!job) {
    return null;
  }

  const isActive = ACTIVE_STATES.has(job.status);

  async function handleCancel() {
    if (!job) return;
    setCancelling(true);
    setCancelError(null);
    try {
      await deleteOrCancelJob(job.id);
      onJobUpdated?.();
    } catch (err) {
      setCancelError(err instanceof ApiClientError ? err.message : "Could not cancel job.");
    } finally {
      setCancelling(false);
    }
  }

  if (job.status === "COMPLETED") {
    return <ResultPanel job={job} onDeleted={onJobDeleted} />;
  }

  return (
    <section
      aria-label="Job status"
      className="ff-card space-y-4 rounded-xl border border-[var(--ff-border)] bg-[var(--ff-surface)] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {isActive ? (
            <Loader2 className="h-5 w-5 animate-spin text-[var(--ff-accent)]" aria-hidden="true" />
          ) : (
            <XCircle className="h-5 w-5 text-[var(--ff-danger)]" aria-hidden="true" />
          )}
          <div>
            <h2 className="text-base font-semibold text-[var(--ff-text)]">
              {job.progress_stage} ({job.status})
            </h2>
            <p className="text-xs text-[var(--ff-text-muted)]">
              {job.input_filename} · {job.operation}
            </p>
          </div>
        </div>

        {isActive ? (
          <button
            type="button"
            onClick={handleCancel}
            disabled={cancelling}
            className="ff-control inline-flex min-h-10 items-center rounded-lg border border-[var(--ff-border)] px-3 text-xs font-medium text-[var(--ff-text)] hover:bg-[var(--ff-surface-muted)] disabled:opacity-60"
          >
            {cancelling ? "Cancelling..." : "Cancel"}
          </button>
        ) : null}
      </div>

      {isActive ? (
        <progress
          value={job.progress_percent ?? undefined}
          max={100}
          aria-label={`Processing stage: ${job.progress_stage}`}
          className="h-2 w-full overflow-hidden rounded-full accent-[var(--ff-accent)]"
        />
      ) : null}

      {job.status === "FAILED" || job.status === "CANCELLED" || job.status === "EXPIRED" ? (
        <div
          role="alert"
          className="rounded-lg border border-[var(--ff-danger)] bg-[var(--ff-surface-muted)] p-3 text-sm text-[var(--ff-danger)]"
        >
          {job.error_message || `Job ended with status ${job.status}.`}
          {job.error_code ? (
            <span className="ml-2 font-mono text-xs opacity-80">[{job.error_code}]</span>
          ) : null}
        </div>
      ) : null}

      {cancelError ? (
        <p role="alert" className="text-xs text-[var(--ff-danger)]">
          {cancelError}
        </p>
      ) : null}

      <p className="flex items-center gap-1.5 text-xs text-[var(--ff-text-muted)]">
        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Expires at {new Date(job.expires_at).toLocaleTimeString()}</span>
      </p>
    </section>
  );
}
