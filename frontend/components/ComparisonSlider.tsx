"use client";

import { useId, useState } from "react";
import { formatBytes } from "@/lib/format";

export interface ComparisonSliderProps {
  originalUrl: string;
  processedUrl: string;
  originalLabel: string;
  processedLabel: string;
  originalBytes: number;
  processedBytes: number;
}

export function ComparisonSlider({
  originalUrl,
  processedUrl,
  originalLabel,
  processedLabel,
  originalBytes,
  processedBytes,
}: ComparisonSliderProps) {
  const [splitPercent, setSplitPercent] = useState(50);
  const sliderId = useId();

  return (
    <div className="ff-card space-y-3 rounded-xl border border-[var(--ff-border)] bg-[var(--ff-surface)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-[var(--ff-text-muted)]">
        <span>
          Before ({originalLabel}): {formatBytes(originalBytes)}
        </span>
        <span>
          After ({processedLabel}): {formatBytes(processedBytes)}
        </span>
      </div>

      <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-[var(--ff-border)] bg-[var(--ff-surface-muted)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={processedUrl}
          alt={`Processed output (${processedLabel})`}
          className="h-full w-full object-contain"
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={originalUrl}
          alt={`Original upload (${originalLabel})`}
          style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
          className="absolute inset-0 h-full w-full object-contain"
        />
        <div
          aria-hidden="true"
          style={{ left: `${splitPercent}%` }}
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-[var(--ff-accent)]"
        />
      </div>

      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between text-xs text-[var(--ff-text-muted)]">
          <label htmlFor={sliderId} className="font-medium text-[var(--ff-text)]">
            Before / After Comparison Split
          </label>
          <span>{splitPercent}% original</span>
        </div>
        <input
          id={sliderId}
          type="range"
          min={0}
          max={100}
          step={1}
          value={splitPercent}
          aria-valuetext={`${splitPercent}% original image visible`}
          onChange={(e) => setSplitPercent(Number(e.target.value))}
          className="ff-slider"
        />
      </div>
    </div>
  );
}
