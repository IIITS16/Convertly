"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useState } from "react";
import { ArrowRight, Play, Shield } from "lucide-react";
import { DropzoneUploader } from "@/components/DropzoneUploader";
import { JobStatusPanel } from "@/components/JobStatusPanel";
import { useJobPolling } from "@/hooks/useJobPolling";
import {
  ApiClientError,
  createBatchJobs,
  createJob,
  ensureAnonymousSession,
  fetchCapabilities,
} from "@/lib/api-client";
import type {
  CapabilitiesResponse,
  OperationCapability,
  UploadedFileResponse,
} from "@/lib/api-types";
import { formatRetention } from "@/lib/format";
import type { V1ToolDefinition } from "@/lib/tools";

function BatchJobRow({ jobId }: { jobId: string }) {
  const { job, loading, error, refresh } = useJobPolling(jobId);
  return (
    <div className="space-y-2">
      <JobStatusPanel job={job} loading={loading} error={error} onJobUpdated={refresh} />
      <div className="text-right">
        <Link
          href={`/jobs/${jobId}`}
          className="text-xs font-medium text-[var(--ff-accent)] hover:underline"
        >
          Open dedicated job link &rarr;
        </Link>
      </div>
    </div>
  );
}

export interface ToolWorkspaceProps {
  tool: V1ToolDefinition;
  initialCapabilities: CapabilitiesResponse | null;
}

export function ToolWorkspace({ tool, initialCapabilities }: ToolWorkspaceProps) {
  const [capabilities, setCapabilities] = useState<CapabilitiesResponse | null>(
    initialCapabilities,
  );
  const [capError, setCapError] = useState<string | null>(null);
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFileResponse[]>([]);

  const capability: OperationCapability | undefined = useMemo(
    () => capabilities?.operations.find((op) => op.id === tool.operationId),
    [capabilities, tool.operationId],
  );

  const initialPreset = capability?.presets?.[0];

  // Operation settings state
  const [selectedOutputFormat, setSelectedOutputFormat] = useState<string>(
    initialPreset?.output_format || (tool.category === "pdf" ? "pdf" : "webp"),
  );
  const [quality, setQuality] = useState<number>(82);
  const [width, setWidth] = useState<string>(initialPreset ? String(initialPreset.width) : "");
  const [height, setHeight] = useState<string>(initialPreset ? String(initialPreset.height) : "");
  const [scalePercent, setScalePercent] = useState<string>("");
  const [preserveMetadata, setPreserveMetadata] = useState<boolean>(false);
  const [lossless, setLossless] = useState<boolean>(false);
  const [backgroundColor, setBackgroundColor] = useState<string>("#FFFFFF");
  const [targetKb, setTargetKb] = useState<number>(initialPreset?.target_kb ?? 200);
  const [allowDownscale, setAllowDownscale] = useState<boolean>(true);
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    initialPreset?.id ?? "passport_photo_35x45",
  );
  const [pageRange, setPageRange] = useState<string>("1");

  const outputFormat =
    capability &&
    capability.output_formats.length > 0 &&
    !capability.output_formats.includes(selectedOutputFormat)
      ? capability.output_formats[0]
      : selectedOutputFormat;

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [activeJobIds, setActiveJobIds] = useState<string[]>([]);

  const qualityId = useId();
  const widthId = useId();
  const heightId = useId();
  const scaleId = useId();
  const targetKbId = useId();
  const pageRangeId = useId();
  const pageRangeHintId = useId();
  const bgColorId = useId();

  useEffect(() => {
    void ensureAnonymousSession().catch(() => {
      // Session cookie is also issued lazily on first API upload/POST.
    });
    if (!capabilities) {
      fetchCapabilities()
        .then(setCapabilities)
        .catch(() => setCapError("Could not load backend capability registry."));
    }
  }, [capabilities]);

  function applyPreset(presetId: string) {
    setSelectedPresetId(presetId);
    const preset = capability?.presets.find((p) => p.id === presetId);
    if (!preset) return;
    setWidth(String(preset.width));
    setHeight(String(preset.height));
    setTargetKb(preset.target_kb);
    setSelectedOutputFormat(preset.output_format);
  }

  const minFiles = capability?.min_files ?? (tool.operationId === "pdf.merge" ? 2 : 1);
  const maxFiles = capability?.max_files ?? (tool.multiple ? 10 : 1);
  const maxBytes =
    capability?.max_input_bytes ?? (tool.kindHint === "pdf" ? 52_428_800 : 20_971_520);
  const supportedLabel = capability
    ? capability.input_formats.map((f) => f.toUpperCase()).join(", ")
    : tool.kindHint === "pdf"
      ? "PDF"
      : "JPEG, PNG, WebP";

  const isEnabled = capability?.enabled ?? false;
  const canStart =
    isEnabled &&
    !submitting &&
    uploadedFiles.length >= minFiles &&
    uploadedFiles.length <= maxFiles;

  async function handleStart(e: React.FormEvent) {
    e.preventDefault();
    if (!canStart) return;

    setSubmitting(true);
    setSubmitError(null);

    const options: Record<string, unknown> = {};
    if (tool.category === "image") {
      options.quality = quality;
      options.preserve_metadata = preserveMetadata;
      options.lossless = lossless;
      options.background_color = backgroundColor;
      if (width.trim()) options.width = Number(width);
      if (height.trim()) options.height = Number(height);
      if (!width.trim() && !height.trim() && scalePercent.trim()) {
        options.scale_percent = Number(scalePercent);
      }
      if (tool.operationId === "image.target_size" || tool.operationId === "image.preset") {
        options.target_kb = targetKb;
      }
      if (tool.operationId === "image.target_size") {
        options.allow_downscale = allowDownscale;
      }
      if (tool.operationId === "image.preset") {
        options.preset_id = selectedPresetId;
      }
    } else if (tool.operationId === "pdf.split") {
      options.page_range = pageRange.trim();
    }

    const idempotencyKey =
      typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : undefined;

    try {
      if (capability?.supports_batch && uploadedFiles.length > 1) {
        const batch = await createBatchJobs(
          {
            operation: tool.operationId,
            input_file_ids: uploadedFiles.map((f) => f.id),
            output_format: outputFormat,
            options,
          },
          idempotencyKey,
        );
        setActiveJobIds(batch.jobs.map((j) => j.id));
      } else {
        const job = await createJob(
          {
            operation: tool.operationId,
            input_file_ids: uploadedFiles.map((f) => f.id),
            output_format: outputFormat,
            options,
          },
          idempotencyKey,
        );
        setActiveJobIds([job.id]);
      }
    } catch (err) {
      setSubmitError(
        err instanceof ApiClientError ? err.message : "Failed to submit processing job.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-8 sm:px-6">
      <div className="space-y-2">
        <p className="text-xs font-semibold tracking-wider text-[var(--ff-accent)] uppercase">
          {tool.category === "image" ? "Image Studio" : "PDF Studio"}
        </p>
        <h1 className="text-[clamp(1.75rem,1.2rem+2vw,2.5rem)] font-bold tracking-tight text-[var(--ff-text)]">
          {capability?.label || tool.title}
        </h1>
        <p className="text-base text-[var(--ff-text-muted)]">
          {capability?.description || tool.shortDescription}
        </p>
      </div>

      {capError ? (
        <div
          role="alert"
          className="rounded-lg border border-[var(--ff-danger)] bg-[var(--ff-surface)] p-4 text-sm text-[var(--ff-danger)]"
        >
          {capError}
        </div>
      ) : null}

      {capability && !capability.enabled ? (
        <div
          role="note"
          className="rounded-xl border border-[var(--ff-warning)] bg-[var(--ff-surface)] p-4 text-sm text-[var(--ff-text)]"
        >
          This processing engine is registered in the capability contract and will be activated once
          its isolated worker pipeline passes automated fixture verification.
        </div>
      ) : null}

      <form onSubmit={handleStart} aria-label={tool.title} className="space-y-6">
        <DropzoneUploader
          accept={tool.accept}
          supportedFormatsLabel={supportedLabel}
          maxFileBytes={maxBytes}
          maxFiles={maxFiles}
          multiple={tool.multiple}
          kindHint={tool.kindHint}
          supportsClipboardPaste={tool.supportsClipboardPaste}
          allowReorder={
            tool.operationId === "pdf.merge" || tool.operationId === "pdf.images_to_pdf"
          }
          uploadedFiles={uploadedFiles}
          onFilesChange={setUploadedFiles}
        />

        <div className="ff-card space-y-5 rounded-xl border border-[var(--ff-border)] bg-[var(--ff-surface)] p-5">
          <h2 className="text-base font-semibold text-[var(--ff-text)]">Operation Settings</h2>

          {capability && capability.output_formats.length > 1 ? (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-[var(--ff-text)]">Output Format</legend>
              <div className="flex flex-wrap gap-3">
                {capability.output_formats.map((fmt) => (
                  <label
                    key={fmt}
                    className={`ff-control inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium ${
                      outputFormat === fmt
                        ? "border-[var(--ff-accent)] bg-[var(--ff-surface-muted)] text-[var(--ff-text)]"
                        : "border-[var(--ff-border)] text-[var(--ff-text-muted)]"
                    }`}
                  >
                    <input
                      type="radio"
                      name="output_format"
                      value={fmt}
                      checked={outputFormat === fmt}
                      onChange={() => setSelectedOutputFormat(fmt)}
                      className="accent-[var(--ff-accent)]"
                    />
                    <span>{fmt.toUpperCase()}</span>
                  </label>
                ))}
              </div>
              {capability.lossy && (outputFormat === "jpeg" || outputFormat === "webp") ? (
                <p className="text-xs text-[var(--ff-text-muted)]">
                  {outputFormat === "webp" && lossless
                    ? "Lossless WebP selected."
                    : "Lossy compression enabled; quality settings trade file size against visual detail."}
                </p>
              ) : null}
            </fieldset>
          ) : null}

          {tool.operationId === "image.preset" && capability?.presets.length ? (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-[var(--ff-text)]">
                Choose Preset (Editable Below)
              </legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {capability.presets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={selectedPresetId === preset.id}
                    onClick={() => applyPreset(preset.id)}
                    className={`ff-control rounded-lg border p-3 text-left text-sm transition-colors ${
                      selectedPresetId === preset.id
                        ? "border-[var(--ff-accent)] bg-[var(--ff-surface-muted)]"
                        : "border-[var(--ff-border)] hover:bg-[var(--ff-surface-muted)]"
                    }`}
                  >
                    <p className="font-semibold text-[var(--ff-text)]">{preset.label}</p>
                    <p className="mt-1 text-xs text-[var(--ff-text-muted)]">{preset.description}</p>
                  </button>
                ))}
              </div>
            </fieldset>
          ) : null}

          {(tool.operationId === "image.target_size" || tool.operationId === "image.preset") && (
            <div className="space-y-3">
              <div className="flex flex-col gap-1">
                <label htmlFor={targetKbId} className="text-sm font-medium text-[var(--ff-text)]">
                  Target Maximum Size (KB)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id={targetKbId}
                    type="number"
                    min={10}
                    max={15000}
                    value={targetKb}
                    onChange={(e) => setTargetKb(Number(e.target.value) || 10)}
                    className="ff-control min-h-11 w-32 rounded-lg border border-[var(--ff-border)] bg-[var(--ff-bg)] px-3 text-sm text-[var(--ff-text)]"
                  />
                  {[50, 100, 200, 500].map((kb) => (
                    <button
                      key={kb}
                      type="button"
                      onClick={() => setTargetKb(kb)}
                      className="ff-control min-h-11 rounded-lg border border-[var(--ff-border)] px-3 text-xs font-medium text-[var(--ff-text)] hover:bg-[var(--ff-surface-muted)]"
                    >
                      {kb} KB
                    </button>
                  ))}
                </div>
              </div>
              {tool.operationId === "image.target_size" ? (
                <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-sm text-[var(--ff-text)]">
                  <input
                    type="checkbox"
                    checked={allowDownscale}
                    onChange={(e) => setAllowDownscale(e.target.checked)}
                    className="h-4 w-4 accent-[var(--ff-accent)]"
                  />
                  <span>Allow gentle downscaling if minimum quality alone exceeds target KB</span>
                </label>
              ) : null}
            </div>
          )}

          {tool.category === "image" && tool.operationId !== "image.target_size" ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <label htmlFor={qualityId} className="font-medium text-[var(--ff-text)]">
                  Quality
                </label>
                <span className="font-semibold text-[var(--ff-text)]">{quality} / 100</span>
              </div>
              <input
                id={qualityId}
                type="range"
                min={1}
                max={100}
                step={1}
                value={quality}
                aria-valuetext={`Quality ${quality} out of 100`}
                onChange={(e) => setQuality(Number(e.target.value))}
                className="ff-slider"
              />
            </div>
          ) : null}

          {tool.category === "image" ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="flex flex-col gap-1">
                <label htmlFor={widthId} className="text-sm font-medium text-[var(--ff-text)]">
                  Width (px, optional)
                </label>
                <input
                  id={widthId}
                  type="number"
                  min={1}
                  max={10000}
                  value={width}
                  onChange={(e) => setWidth(e.target.value)}
                  className="ff-control min-h-11 rounded-lg border border-[var(--ff-border)] bg-[var(--ff-bg)] px-3 text-sm text-[var(--ff-text)]"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor={heightId} className="text-sm font-medium text-[var(--ff-text)]">
                  Height (px, optional)
                </label>
                <input
                  id={heightId}
                  type="number"
                  min={1}
                  max={10000}
                  value={height}
                  onChange={(e) => setHeight(e.target.value)}
                  className="ff-control min-h-11 rounded-lg border border-[var(--ff-border)] bg-[var(--ff-bg)] px-3 text-sm text-[var(--ff-text)]"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor={scaleId} className="text-sm font-medium text-[var(--ff-text)]">
                  Scale % (optional)
                </label>
                <input
                  id={scaleId}
                  type="number"
                  min={1}
                  max={200}
                  value={scalePercent}
                  disabled={Boolean(width.trim() || height.trim())}
                  onChange={(e) => setScalePercent(e.target.value)}
                  className="ff-control min-h-11 rounded-lg border border-[var(--ff-border)] bg-[var(--ff-bg)] px-3 text-sm text-[var(--ff-text)] disabled:opacity-50"
                />
              </div>
            </div>
          ) : null}

          {tool.category === "image" ? (
            <div className="flex flex-wrap items-center gap-6 pt-1 text-sm">
              <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-[var(--ff-text)]">
                <input
                  type="checkbox"
                  checked={preserveMetadata}
                  onChange={(e) => setPreserveMetadata(e.target.checked)}
                  className="h-4 w-4 accent-[var(--ff-accent)]"
                />
                <span>Preserve safe EXIF/ICC metadata (stripped by default)</span>
              </label>

              {outputFormat === "webp" ? (
                <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-[var(--ff-text)]">
                  <input
                    type="checkbox"
                    checked={lossless}
                    onChange={(e) => setLossless(e.target.checked)}
                    className="h-4 w-4 accent-[var(--ff-accent)]"
                  />
                  <span>Lossless WebP</span>
                </label>
              ) : null}

              {outputFormat === "jpeg" ? (
                <div className="flex items-center gap-2">
                  <label htmlFor={bgColorId} className="text-[var(--ff-text)]">
                    Transparency Fill
                  </label>
                  <input
                    id={bgColorId}
                    type="color"
                    value={backgroundColor}
                    onChange={(e) => setBackgroundColor(e.target.value)}
                    className="h-9 w-12 cursor-pointer rounded border border-[var(--ff-border)] bg-transparent p-0.5"
                  />
                </div>
              ) : null}
            </div>
          ) : null}

          {tool.operationId === "pdf.split" ? (
            <div className="flex flex-col gap-1">
              <label htmlFor={pageRangeId} className="text-sm font-medium text-[var(--ff-text)]">
                Pages to Extract
              </label>
              <span id={pageRangeHintId} className="text-xs text-[var(--ff-text-muted)]">
                1-based page numbers and ranges separated by commas (for example: 1-3,5).
              </span>
              <input
                id={pageRangeId}
                type="text"
                required
                aria-describedby={pageRangeHintId}
                value={pageRange}
                onChange={(e) => setPageRange(e.target.value)}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                className="ff-control min-h-11 max-w-sm rounded-lg border border-[var(--ff-border)] bg-[var(--ff-bg)] px-3 text-sm text-[var(--ff-text)]"
              />
            </div>
          ) : null}

          {submitError ? (
            <div
              role="alert"
              className="rounded-lg border border-[var(--ff-danger)] bg-[var(--ff-surface-muted)] p-3 text-sm text-[var(--ff-danger)]"
            >
              {submitError}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--ff-border)] pt-4">
            <p className="inline-flex items-center gap-1.5 text-xs text-[var(--ff-text-muted)]">
              <Shield className="h-4 w-4 text-[var(--ff-accent)]" aria-hidden="true" />
              <span>
                Files expire automatically after{" "}
                {formatRetention(capabilities?.retention_seconds ?? 3600)}.
              </span>
            </p>
            <button
              type="submit"
              disabled={!canStart}
              className="ff-control inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--ff-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--ff-accent-text)] hover:bg-[var(--ff-accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              <span>
                {submitting
                  ? "Submitting..."
                  : uploadedFiles.length < minFiles
                    ? `Upload at least ${minFiles} file(s)`
                    : "Start Processing"}
              </span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </form>

      {activeJobIds.length > 0 ? (
        <div className="space-y-4">
          <h2 className="text-lg font-semibold text-[var(--ff-text)]">
            {activeJobIds.length > 1 ? `Batch Results (${activeJobIds.length})` : "Job Progress"}
          </h2>
          {activeJobIds.map((id) => (
            <BatchJobRow key={id} jobId={id} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
