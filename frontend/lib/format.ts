/** Honest byte, percentage delta, and duration formatting helpers. */

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export interface SizeDeltaSummary {
  diffBytes: number;
  percentChange: number;
  direction: "smaller" | "larger" | "unchanged";
  label: string;
}

/** Report size reduction OR increase honestly (never frame larger outputs as savings). */
export function summarizeSizeDelta(originalBytes: number, outputBytes: number): SizeDeltaSummary {
  if (originalBytes <= 0) {
    return {
      diffBytes: outputBytes,
      percentChange: 0,
      direction: "unchanged",
      label: "No baseline size",
    };
  }
  const diffBytes = outputBytes - originalBytes;
  const pct = (Math.abs(diffBytes) / originalBytes) * 100;
  if (diffBytes < 0) {
    return {
      diffBytes,
      percentChange: -pct,
      direction: "smaller",
      label: `${pct.toFixed(1)}% smaller (${formatBytes(Math.abs(diffBytes))} saved)`,
    };
  }
  if (diffBytes > 0) {
    return {
      diffBytes,
      percentChange: pct,
      direction: "larger",
      label: `${pct.toFixed(1)}% larger (+${formatBytes(diffBytes)})`,
    };
  }
  return {
    diffBytes: 0,
    percentChange: 0,
    direction: "unchanged",
    label: "Same size (0%)",
  };
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return "—";
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export function formatRetention(seconds: number): string {
  if (seconds < 60) return `${seconds} seconds`;
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} minutes`;
  const hrs = mins / 60;
  return hrs === 1 ? "1 hour" : `${hrs.toFixed(1)} hours`;
}
