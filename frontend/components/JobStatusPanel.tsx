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
      <div className="ff-card ff-wireframe-panel flex items-center gap-3 rounded-xl p-5 text-sm text-zinc-300">
        <Loader2 className="h-5 w-5 animate-spin text-cyan-300" aria-hidden="true" />
        <span>Loading job status...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="ff-card flex items-start gap-3 rounded-xl border border-red-400/60 bg-red-950/30 p-5 text-sm text-red-200"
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
      className="ff-card ff-wireframe-panel space-y-4 rounded-2xl p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {isActive ? (
            <Loader2 className="h-5 w-5 animate-spin text-cyan-300" aria-hidden="true" />
          ) : (
            <XCircle className="h-5 w-5 text-red-400" aria-hidden="true" />
          )}
          <div>
            <h2 className="text-base font-semibold text-white">
              {job.progress_stage} ({job.status})
            </h2>
            <p className="font-mono text-xs text-zinc-400">
              {job.input_filename} · {job.operation}
            </p>
          </div>
        </div>

        {isActive ? (
          <button
            type="button"
            onClick={handleCancel}
            disabled={cancelling}
            className="ff-control inline-flex min-h-10 items-center rounded-full border border-white/20 px-4 text-xs font-medium text-zinc-200 hover:border-red-400/60 hover:text-white disabled:opacity-50"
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
          className="rounded-xl border border-red-400/60 bg-red-950/30 p-3.5 text-sm text-red-200"
        >
          {job.error_message || `Job ended with status ${job.status}.`}
          {job.error_code ? (
            <span className="ml-2 font-mono text-xs opacity-80">[{job.error_code}]</span>
          ) : null}
        </div>
      ) : null}

      {cancelError ? (
        <p role="alert" className="text-xs text-red-300">
          {cancelError}
        </p>
      ) : null}

      <p className="flex items-center gap-1.5 text-xs text-zinc-400">
        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Expires at {new Date(job.expires_at).toLocaleTimeString()}</span>
      </p>
    </section>
  );
}
