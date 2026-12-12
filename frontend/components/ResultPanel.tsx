"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, Download, Trash2 } from "lucide-react";
import { ComparisonSlider } from "@/components/ComparisonSlider";
import {
  ApiClientError,
  deleteOrCancelJob,
  getJobDownloadUrl,
  getJobPreviewUrl,
  getUploadPreviewUrl,
} from "@/lib/api-client";
import type { JobResponse } from "@/lib/api-types";
import { formatBytes, formatDuration, summarizeSizeDelta } from "@/lib/format";

export interface ResultPanelProps {
  job: JobResponse;
  onDeleted?: () => void;
}

const IMAGE_FORMATS = new Set(["jpeg", "jpg", "png", "webp"]);

export function ResultPanel({ job, onDeleted }: ResultPanelProps) {
  const [deleting, setDeleting] = useState(false);
  const [deleteMsg, setDeleteMsg] = useState<string | null>(null);

  const output = job.outputs[0];
  if (!output) return null;

  const baselineBytes = job.input_total_size_bytes || job.input_size_bytes;
  const delta = summarizeSizeDelta(baselineBytes, output.size_bytes);
  const canPreviewImage =
    IMAGE_FORMATS.has(job.input_format.toLowerCase()) &&
    IMAGE_FORMATS.has(job.output_format.toLowerCase()) &&
    job.operation !== "pdf.images_to_pdf";

  const targetReached = output.metadata?.target_reached;
  const targetKb = output.metadata?.target_kb;
  const outputWidth = output.metadata?.width;
  const outputHeight = output.metadata?.height;
  const pageCount = output.metadata?.page_count;

  async function handleDelete() {
    setDeleting(true);
    setDeleteMsg(null);
    try {
      const res = await deleteOrCancelJob(job.id);
      if (res.verified) {
        setDeleteMsg("Job and stored files verified deleted.");
        onDeleted?.();
      } else {
        setDeleteMsg("Deletion attempted, but full verification did not complete.");
      }
    } catch (err) {
      setDeleteMsg(err instanceof ApiClientError ? err.message : "Failed to delete job.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section
      aria-label="Conversion result"
      className="ff-card space-y-5 rounded-xl border border-[var(--ff-border)] bg-[var(--ff-surface)] p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[var(--ff-success)]">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            <h2 className="text-lg font-semibold text-[var(--ff-text)]">Output Ready</h2>
          </div>
          <p className="text-sm text-[var(--ff-text-muted)]">
            Source: <span className="font-medium text-[var(--ff-text)]">{job.input_filename}</span>{" "}
            ({job.input_format.toUpperCase()} &rarr; {job.output_format.toUpperCase()})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={getJobDownloadUrl(job.id)}
            download={output.filename}
            className="ff-control inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--ff-accent)] px-4 py-2 text-sm font-semibold text-[var(--ff-accent-text)] hover:bg-[var(--ff-accent-hover)]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Download {job.output_format.toUpperCase()}</span>
          </a>
          <button
            type="button"
            onClick={handleDelete}
            disabled={deleting}
            className="ff-control inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--ff-border)] px-3.5 py-2 text-sm font-medium text-[var(--ff-text)] hover:bg-[var(--ff-surface-muted)] disabled:opacity-60"
          >
            <Trash2 className="h-4 w-4 text-[var(--ff-danger)]" aria-hidden="true" />
            <span>{deleting ? "Deleting..." : "Delete"}</span>
          </button>
        </div>
      </div>

      {deleteMsg ? (
        <p role="status" className="text-sm text-[var(--ff-text-muted)]">
          {deleteMsg}
        </p>
      ) : null}

      <dl className="grid grid-cols-2 gap-3 rounded-lg bg-[var(--ff-surface-muted)] p-4 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-xs text-[var(--ff-text-muted)]">Original Size</dt>
          <dd className="font-semibold text-[var(--ff-text)]">{formatBytes(baselineBytes)}</dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--ff-text-muted)]">Output Size</dt>
          <dd className="font-semibold text-[var(--ff-text)]">{formatBytes(output.size_bytes)}</dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--ff-text-muted)]">Size Comparison</dt>
          <dd
            className={`font-semibold ${
              delta.direction === "smaller"
                ? "text-[var(--ff-success)]"
                : delta.direction === "larger"
                  ? "text-[var(--ff-warning)]"
                  : "text-[var(--ff-text)]"
            }`}
          >
            {delta.label}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--ff-text-muted)]">Processing Time</dt>
          <dd className="font-semibold text-[var(--ff-text)]">
            {formatDuration(job.processing_duration_ms)}
          </dd>
        </div>
      </dl>

      {(outputWidth && outputHeight) || pageCount ? (
        <p className="text-xs text-[var(--ff-text-muted)]">
          Output details: {output.filename}
          {outputWidth && outputHeight
            ? ` · ${String(outputWidth)}×${String(outputHeight)} px`
            : ""}
          {pageCount ? ` · ${String(pageCount)} page(s)` : ""}
        </p>
      ) : null}

      {targetReached === false && targetKb ? (
        <div
          role="note"
          className="flex items-start gap-2 rounded-lg border border-[var(--ff-warning)] bg-[var(--ff-surface-muted)] p-3 text-sm text-[var(--ff-text)]"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ff-warning)]"
            aria-hidden="true"
          />
          <span>
            Target of {String(targetKb)} KB could not be met without exceeding minimum readable
            bounds; delivered smallest valid output ({formatBytes(output.size_bytes)}).
          </span>
        </div>
      ) : null}

      {canPreviewImage ? (
        <ComparisonSlider
          originalUrl={getUploadPreviewUrl(job.input_file_id)}
          processedUrl={getJobPreviewUrl(job.id)}
          originalLabel={job.input_format.toUpperCase()}
          processedLabel={job.output_format.toUpperCase()}
          originalBytes={job.input_size_bytes}
          processedBytes={output.size_bytes}
        />
      ) : null}
    </section>
  );
}
