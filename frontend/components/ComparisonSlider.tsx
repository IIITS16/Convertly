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
    <div className="ff-card ff-wireframe-panel space-y-3 rounded-xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-zinc-300">
        <span>
          Before ({originalLabel}): {formatBytes(originalBytes)}
        </span>
        <span>
          After ({processedLabel}): {formatBytes(processedBytes)}
        </span>
      </div>

      <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-white/15 bg-[#020308]">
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
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.9)]"
        />
      </div>

      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between text-xs text-zinc-400">
          <label htmlFor={sliderId} className="font-medium text-zinc-100">
            Before / After Comparison Split
          </label>
          <span className="font-mono text-cyan-300">{splitPercent}% original</span>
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
