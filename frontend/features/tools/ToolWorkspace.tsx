"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Play, Shield } from "lucide-react";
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
import { V1_TOOLS, type V1ToolDefinition } from "@/lib/tools";

function BatchJobRow({ jobId }: { jobId: string }) {
  const { job, loading, error, refresh } = useJobPolling(jobId);
  return (
    <div className="space-y-2">
      <JobStatusPanel job={job} loading={loading} error={error} onJobUpdated={refresh} />
      <div className="text-right">
        <Link href={`/jobs/${jobId}`} className="text-xs font-medium text-cyan-300 hover:underline">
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
    <div className="relative min-h-[calc(100dvh-65px)] overflow-hidden bg-[#020308] text-white">
      {/* Ambient cyber glow backdrop behind studio workspace */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 65% 42% at 50% 0%, rgba(37, 99, 235, 0.16), rgba(139, 92, 246, 0.08) 45%, rgba(2, 3, 8, 0) 75%)",
        }}
      />

      <div className="relative z-10 mx-auto max-w-4xl space-y-8 px-4 py-10 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="ff-control inline-flex items-center gap-2 text-xs font-medium tracking-[0.16em] text-zinc-400 uppercase hover:text-cyan-300"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Overview</span>
          </Link>

          <nav aria-label="Switch V1 studio" className="flex flex-wrap gap-1.5">
            {V1_TOOLS.map((t) => (
              <Link
                key={t.slug}
                href={`/tools/${t.slug}`}
                className={`ff-control rounded-full border px-3 py-1 text-[11px] font-medium transition-colors ${
                  t.slug === tool.slug
                    ? "border-cyan-400 bg-cyan-400/15 text-white"
                    : "border-white/15 bg-black/50 text-zinc-400 hover:border-white/35 hover:text-white"
                }`}
              >
                {t.slug === "image-convert"
                  ? "Convert"
                  : t.slug === "image-target-size"
                    ? "Target KB"
                    : t.slug === "image-presets"
                      ? "Presets"
                      : t.slug === "pdf-merge"
                        ? "PDF Merge"
                        : t.slug === "pdf-split"
                          ? "PDF Split"
                          : "Img → PDF"}
              </Link>
            ))}
          </nav>
        </div>

        <div className="space-y-2.5">
          <p className="font-mono text-xs font-semibold tracking-[0.22em] text-cyan-300 uppercase">
            {tool.category === "image" ? "Image Studio" : "PDF Studio"}
          </p>
          <h1 className="text-[clamp(1.85rem,1.2rem+2.2vw,2.75rem)] font-semibold tracking-[-0.03em] text-white">
            {capability?.label || tool.title}
          </h1>
          <p className="max-w-2xl text-sm text-zinc-300 sm:text-base">
            {capability?.description || tool.shortDescription}
          </p>
        </div>

        {capError ? (
          <div
            role="alert"
            className="rounded-xl border border-red-400/60 bg-red-950/30 p-4 text-sm text-red-200"
          >
            {capError}
          </div>
        ) : null}

        {capability && !capability.enabled ? (
          <div
            role="note"
            className="rounded-xl border border-amber-400/50 bg-amber-950/25 p-4 text-sm text-amber-100"
          >
            This processing engine is registered in the capability contract and will be activated
            once its isolated worker pipeline passes automated fixture verification.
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

          <div className="ff-card ff-wireframe-panel space-y-5 rounded-2xl p-6">
            <h2 className="font-mono text-xs font-semibold tracking-[0.2em] text-cyan-300 uppercase">
              Operation Settings
            </h2>

            {capability && capability.output_formats.length > 1 ? (
              <fieldset className="space-y-2.5">
                <legend className="text-sm font-medium text-white">Output Format</legend>
                <div className="flex flex-wrap gap-3">
                  {capability.output_formats.map((fmt) => (
                    <label
                      key={fmt}
                      className={`ff-control inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold tracking-wider uppercase transition-colors ${
                        outputFormat === fmt
                          ? "border-cyan-400 bg-cyan-400/15 text-white"
                          : "border-white/20 bg-black/50 text-zinc-300 hover:border-white/40"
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
                  <p className="text-xs text-zinc-400">
                    {outputFormat === "webp" && lossless
                      ? "Lossless WebP selected."
                      : "Lossy compression enabled; quality settings trade file size against visual detail."}
                  </p>
                ) : null}
              </fieldset>
            ) : null}

            {tool.operationId === "image.preset" && capability?.presets.length ? (
              <fieldset className="space-y-2.5">
                <legend className="text-sm font-medium text-white">
                  Choose Preset (Editable Below)
                </legend>
                <div className="grid gap-2.5 sm:grid-cols-3">
                  {capability.presets.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={selectedPresetId === preset.id}
                      onClick={() => applyPreset(preset.id)}
                      className={`ff-control rounded-xl border p-3.5 text-left text-sm transition-colors ${
                        selectedPresetId === preset.id
                          ? "border-cyan-400 bg-cyan-400/15 text-white"
                          : "border-white/15 bg-black/50 text-zinc-300 hover:border-white/40"
                      }`}
                    >
                      <p className="font-semibold text-white">{preset.label}</p>
                      <p className="mt-1 text-xs text-zinc-400">{preset.description}</p>
                    </button>
                  ))}
                </div>
              </fieldset>
            ) : null}

            {(tool.operationId === "image.target_size" || tool.operationId === "image.preset") && (
              <div className="space-y-3">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={targetKbId} className="text-sm font-medium text-white">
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
                      className="ff-control min-h-11 w-32 rounded-lg border border-white/20 bg-black/70 px-3 font-mono text-sm text-white"
                    />
                    {[50, 100, 200, 500].map((kb) => (
                      <button
                        key={kb}
                        type="button"
                        onClick={() => setTargetKb(kb)}
                        className="ff-control min-h-11 rounded-full border border-white/20 bg-black/50 px-3.5 font-mono text-xs text-zinc-200 hover:border-cyan-400 hover:text-white"
                      >
                        {kb} KB
                      </button>
                    ))}
                  </div>
                </div>
                {tool.operationId === "image.target_size" ? (
                  <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-sm text-zinc-200">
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
                  <label htmlFor={qualityId} className="font-medium text-white">
                    Quality
                  </label>
                  <span className="font-mono font-semibold text-cyan-300">{quality} / 100</span>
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
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={widthId} className="text-sm font-medium text-white">
                    Width (px, optional)
                  </label>
                  <input
                    id={widthId}
                    type="number"
                    min={1}
                    max={10000}
                    value={width}
                    onChange={(e) => setWidth(e.target.value)}
                    className="ff-control min-h-11 rounded-lg border border-white/20 bg-black/70 px-3 font-mono text-sm text-white"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={heightId} className="text-sm font-medium text-white">
                    Height (px, optional)
                  </label>
                  <input
                    id={heightId}
                    type="number"
                    min={1}
                    max={10000}
                    value={height}
                    onChange={(e) => setHeight(e.target.value)}
                    className="ff-control min-h-11 rounded-lg border border-white/20 bg-black/70 px-3 font-mono text-sm text-white"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={scaleId} className="text-sm font-medium text-white">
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
                    className="ff-control min-h-11 rounded-lg border border-white/20 bg-black/70 px-3 font-mono text-sm text-white disabled:opacity-45"
                  />
                </div>
              </div>
            ) : null}

            {tool.category === "image" ? (
              <div className="flex flex-wrap items-center gap-6 pt-1 text-sm">
                <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-zinc-200">
                  <input
                    type="checkbox"
                    checked={preserveMetadata}
                    onChange={(e) => setPreserveMetadata(e.target.checked)}
                    className="h-4 w-4 accent-[var(--ff-accent)]"
                  />
                  <span>Preserve safe EXIF/ICC metadata (stripped by default)</span>
                </label>

                {outputFormat === "webp" ? (
                  <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-zinc-200">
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
                    <label htmlFor={bgColorId} className="text-zinc-200">
                      Transparency Fill
                    </label>
                    <input
                      id={bgColorId}
                      type="color"
                      value={backgroundColor}
                      onChange={(e) => setBackgroundColor(e.target.value)}
                      className="h-9 w-12 cursor-pointer rounded border border-white/25 bg-black p-0.5"
                    />
                  </div>
                ) : null}
              </div>
            ) : null}

            {tool.operationId === "pdf.split" ? (
              <div className="flex flex-col gap-1.5">
                <label htmlFor={pageRangeId} className="text-sm font-medium text-white">
                  Pages to Extract
                </label>
                <span id={pageRangeHintId} className="text-xs text-zinc-400">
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
                  className="ff-control min-h-11 max-w-sm rounded-lg border border-white/20 bg-black/70 px-3 font-mono text-sm text-white"
                />
              </div>
            ) : null}

            {submitError ? (
              <div
                role="alert"
                className="rounded-xl border border-red-400/60 bg-red-950/30 p-3.5 text-sm text-red-200"
              >
                {submitError}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-5">
              <p className="inline-flex items-center gap-2 text-xs text-zinc-400">
                <Shield className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                <span>
                  Files expire automatically after{" "}
                  {formatRetention(capabilities?.retention_seconds ?? 3600)}.
                </span>
              </p>
              <button
                type="submit"
                disabled={!canStart}
                className="ff-control inline-flex min-h-12 items-center gap-2 rounded-full border border-cyan-400/75 bg-cyan-400/15 px-6 py-2.5 text-xs font-semibold tracking-[0.14em] text-white uppercase transition-all hover:border-cyan-300 hover:bg-cyan-400/25 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Play className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
                <span>
                  {submitting
                    ? "Submitting..."
                    : uploadedFiles.length < minFiles
                      ? `Upload at least ${minFiles} file(s)`
                      : "Start Processing"}
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
              </button>
            </div>
          </div>
        </form>

        {activeJobIds.length > 0 ? (
          <div className="space-y-4">
            <h2 className="font-mono text-xs font-semibold tracking-[0.2em] text-cyan-300 uppercase">
              {activeJobIds.length > 1 ? `Batch Results (${activeJobIds.length})` : "Job Progress"}
            </h2>
            {activeJobIds.map((id) => (
              <BatchJobRow key={id} jobId={id} />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
