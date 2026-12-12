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
      className="ff-card ff-wireframe-panel space-y-5 rounded-2xl p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-emerald-400">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            <h2 className="text-lg font-semibold text-white">Output Ready</h2>
          </div>
          <p className="text-sm text-zinc-400">
            Source: <span className="font-medium text-white">{job.input_filename}</span> (
            {job.input_format.toUpperCase()} &rarr; {job.output_format.toUpperCase()})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href={getJobDownloadUrl(job.id)}
            download={output.filename}
            className="ff-control inline-flex min-h-11 items-center gap-2 rounded-full border border-cyan-400/75 bg-cyan-400/15 px-5 py-2 text-xs font-semibold tracking-[0.14em] text-white uppercase hover:border-cyan-300 hover:bg-cyan-400/25"
          >
            <Download className="h-4 w-4 text-cyan-300" aria-hidden="true" />
            <span>Download {job.output_format.toUpperCase()}</span>
          </a>
          <button
            type="button"
            onClick={handleDelete}
            disabled={deleting}
            className="ff-control inline-flex min-h-11 items-center gap-2 rounded-full border border-white/20 px-4 py-2 text-xs font-medium text-zinc-200 hover:border-red-400/60 hover:text-white disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4 text-red-400" aria-hidden="true" />
            <span>{deleting ? "Deleting..." : "Delete"}</span>
          </button>
        </div>
      </div>

      {deleteMsg ? (
        <p role="status" className="text-sm text-zinc-300">
          {deleteMsg}
        </p>
      ) : null}

      <dl className="grid grid-cols-2 gap-3 rounded-xl border border-white/10 bg-black/50 p-4 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-xs text-zinc-400">Original Size</dt>
          <dd className="font-mono font-semibold text-white">{formatBytes(baselineBytes)}</dd>
        </div>
        <div>
          <dt className="text-xs text-zinc-400">Output Size</dt>
          <dd className="font-mono font-semibold text-white">{formatBytes(output.size_bytes)}</dd>
        </div>
        <div>
          <dt className="text-xs text-zinc-400">Size Comparison</dt>
          <dd
            className={`font-mono font-semibold ${
              delta.direction === "smaller"
                ? "text-emerald-400"
                : delta.direction === "larger"
                  ? "text-amber-300"
                  : "text-white"
            }`}
          >
            {delta.label}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-zinc-400">Processing Time</dt>
          <dd className="font-mono font-semibold text-white">
            {formatDuration(job.processing_duration_ms)}
          </dd>
        </div>
      </dl>

      {(outputWidth && outputHeight) || pageCount ? (
        <p className="font-mono text-xs text-zinc-400">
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
          className="flex items-start gap-2.5 rounded-xl border border-amber-400/50 bg-amber-950/25 p-3.5 text-sm text-amber-100"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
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
