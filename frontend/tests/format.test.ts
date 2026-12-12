import { describe, expect, it } from "vitest";
import { formatBytes, formatDuration, formatRetention, summarizeSizeDelta } from "../lib/format";
import { V1_TOOLS, getToolBySlug } from "../lib/tools";

describe("honest size and duration formatting", () => {
  it("reports reductions cleanly as savings", () => {
    const res = summarizeSizeDelta(1000, 400);
    expect(res.direction).toBe("smaller");
    expect(res.diffBytes).toBe(-600);
    expect(res.label).toContain("60.0% smaller");
  });

  it("reports larger outputs honestly instead of negative savings", () => {
    const res = summarizeSizeDelta(1000, 1250);
    expect(res.direction).toBe("larger");
    expect(res.diffBytes).toBe(250);
    expect(res.label).toContain("25.0% larger");
    expect(res.label).not.toContain("saved");
  });

  it("formats bytes, duration, and retention cleanly", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatDuration(850)).toBe("850 ms");
    expect(formatDuration(2500)).toBe("2.50 s");
    expect(formatRetention(3600)).toBe("1 hour");
  });
});

describe("v1 tool directory contract", () => {
  it("excludes deferred office/media tools from v1 tool routes", () => {
    expect(V1_TOOLS.length).toBe(6);
    expect(getToolBySlug("image-convert")).toBeDefined();
    expect(getToolBySlug("pdf-merge")).toBeDefined();
    expect(getToolBySlug("docx-to-pdf")).toBeUndefined();
    expect(getToolBySlug("video-convert")).toBeUndefined();
  });
});
