"use client";

import Link from "next/link";
import { useId, useMemo, useState } from "react";
import { ArrowRight, FileText, Image as ImageIcon, Search, ShieldCheck } from "lucide-react";
import type { CapabilitiesResponse } from "@/lib/api-types";
import { formatBytes, formatRetention } from "@/lib/format";
import { V1_TOOLS } from "@/lib/tools";

export interface LandingExplorerProps {
  capabilities: CapabilitiesResponse | null;
}

export function LandingExplorer({ capabilities }: LandingExplorerProps) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"all" | "image" | "pdf">("all");
  const searchId = useId();

  const opById = useMemo(() => {
    const map = new Map<string, CapabilitiesResponse["operations"][number]>();
    for (const op of capabilities?.operations || []) {
      map.set(op.id, op);
    }
    return map;
  }, [capabilities]);

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    return V1_TOOLS.filter((tool) => {
      if (category !== "all" && tool.category !== category) return false;
      if (!q) return true;
      const op = opById.get(tool.operationId);
      const text =
        `${tool.title} ${tool.shortDescription} ${op?.label ?? ""} ${op?.description ?? ""}`.toLowerCase();
      return text.includes(q);
    });
  }, [category, opById, query]);

  const retentionLabel = formatRetention(capabilities?.retention_seconds ?? 3600);
  const maxImgLabel = formatBytes(capabilities?.limits.max_image_upload_bytes ?? 20_971_520);
  const maxPdfLabel = formatBytes(capabilities?.limits.max_pdf_upload_bytes ?? 52_428_800);

  return (
    <div className="mx-auto max-w-6xl space-y-14 px-4 py-10 sm:px-6">
      <section className="ff-card rounded-2xl border border-[var(--ff-border)] bg-[var(--ff-surface)] p-6 sm:p-10">
        <div className="max-w-3xl space-y-4">
          <p className="inline-flex items-center gap-2 rounded-full border border-[var(--ff-border)] bg-[var(--ff-surface-muted)] px-3 py-1 text-xs font-medium text-[var(--ff-text-muted)]">
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--ff-accent)]" aria-hidden="true" />
            <span>Isolated worker processing · {retentionLabel} automatic retention</span>
          </p>
          <h1 className="text-[clamp(2rem,1.3rem+2.5vw,3.1rem)] leading-tight font-bold tracking-tight text-[var(--ff-text)]">
            Honest, fast image optimization and core PDF tools.
          </h1>
          <p className="text-base text-[var(--ff-text-muted)] sm:text-lg">
            Convert, resize, target-size compress, merge, and split files inside isolated
            zero-egress containers. We report real output sizes—even when an image gets larger—and
            let you wipe your session files immediately.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              href="/tools/image-convert"
              className="ff-control inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--ff-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--ff-accent-text)] hover:bg-[var(--ff-accent-hover)]"
            >
              <span>Open Image Studio</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/tools/pdf-merge"
              className="ff-control inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--ff-border)] bg-[var(--ff-surface)] px-5 py-2.5 text-sm font-semibold text-[var(--ff-text)] hover:bg-[var(--ff-surface-muted)]"
            >
              <span>Open PDF Tools</span>
            </Link>
          </div>
        </div>
      </section>

      <section aria-labelledby="tools-heading" className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="tools-heading" className="text-2xl font-bold text-[var(--ff-text)]">
              Verified V1 Tools
            </h2>
            <p className="text-sm text-[var(--ff-text-muted)]">
              Supported limits: images up to {maxImgLabel}, PDFs up to {maxPdfLabel}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <search>
              <form onSubmit={(e) => e.preventDefault()} className="relative">
                <label htmlFor={searchId} className="visually-hidden">
                  Search tools
                </label>
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ff-text-muted)]"
                  aria-hidden="true"
                />
                <input
                  id={searchId}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search tools..."
                  className="ff-control min-h-11 rounded-lg border border-[var(--ff-border)] bg-[var(--ff-surface)] py-2 pr-3 pl-9 text-sm text-[var(--ff-text)]"
                />
              </form>
            </search>

            <div role="group" aria-label="Filter tools by category" className="flex gap-1">
              {(["all", "image", "pdf"] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={category === cat}
                  onClick={() => setCategory(cat)}
                  className={`ff-control min-h-11 rounded-lg border px-3.5 text-sm font-medium ${
                    category === cat
                      ? "border-[var(--ff-accent)] bg-[var(--ff-accent)] text-[var(--ff-accent-text)]"
                      : "border-[var(--ff-border)] bg-[var(--ff-surface)] text-[var(--ff-text)] hover:bg-[var(--ff-surface-muted)]"
                  }`}
                >
                  {cat === "all" ? "All" : cat === "image" ? "Images" : "PDF"}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredTools.length === 0 ? (
          <div className="ff-card rounded-xl border border-[var(--ff-border)] bg-[var(--ff-surface)] p-8 text-center text-sm text-[var(--ff-text-muted)]">
            No matching tools found for &ldquo;{query}&rdquo;.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredTools.map((tool) => {
              const cap = opById.get(tool.operationId);
              return (
                <Link
                  key={tool.slug}
                  href={`/tools/${tool.slug}`}
                  className="ff-card group flex flex-col justify-between rounded-xl border border-[var(--ff-border)] bg-[var(--ff-surface)] p-5 transition-colors hover:border-[var(--ff-accent)]"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      {tool.category === "image" ? (
                        <ImageIcon className="h-5 w-5 text-[var(--ff-accent)]" aria-hidden="true" />
                      ) : (
                        <FileText className="h-5 w-5 text-[var(--ff-accent)]" aria-hidden="true" />
                      )}
                      <span className="rounded bg-[var(--ff-surface-muted)] px-2 py-0.5 text-xs font-medium text-[var(--ff-text-muted)]">
                        {cap
                          ? cap.input_formats.map((f) => f.toUpperCase()).join(" / ")
                          : tool.category.toUpperCase()}
                      </span>
                    </div>
                    <h3 className="text-base font-semibold text-[var(--ff-text)] group-hover:text-[var(--ff-accent)]">
                      {cap?.label || tool.title}
                    </h3>
                    <p className="text-sm text-[var(--ff-text-muted)]">
                      {cap?.description || tool.shortDescription}
                    </p>
                  </div>

                  <p className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-[var(--ff-accent)]">
                    <span>Open tool</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </p>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <section aria-labelledby="privacy-faq-heading" className="grid gap-4 sm:grid-cols-3">
        <h2 id="privacy-faq-heading" className="visually-hidden">
          Privacy and Reliability Facts
        </h2>
        <div className="ff-card rounded-xl border border-[var(--ff-border)] bg-[var(--ff-surface)] p-5">
          <h3 className="font-semibold text-[var(--ff-text)]">Anonymous Session Ownership</h3>
          <p className="mt-1.5 text-sm text-[var(--ff-text-muted)]">
            Every upload is bound to your signed HttpOnly session cookie. Other visitors cannot
            inspect, preview, or download your jobs even if they guess an ID.
          </p>
        </div>
        <div className="ff-card rounded-xl border border-[var(--ff-border)] bg-[var(--ff-surface)] p-5">
          <h3 className="font-semibold text-[var(--ff-text)]">
            Automatic {retentionLabel} Cleanup
          </h3>
          <p className="mt-1.5 text-sm text-[var(--ff-text-muted)]">
            Uploaded inputs and generated outputs expire after {retentionLabel} and are purged from
            private object storage—or immediately when you click &ldquo;Delete my files now&rdquo;.
          </p>
        </div>
        <div className="ff-card rounded-xl border border-[var(--ff-border)] bg-[var(--ff-surface)] p-5">
          <h3 className="font-semibold text-[var(--ff-text)]">Zero-Egress Workers</h3>
          <p className="mt-1.5 text-sm text-[var(--ff-text-muted)]">
            Files are verified by content signature and processed inside isolated workers with no
            outbound internet access and strict pixel, page, and timeout caps.
          </p>
        </div>
      </section>
    </div>
  );
}
