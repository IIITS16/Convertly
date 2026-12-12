"use client";

import Link from "next/link";
import { MotionConfig, motion } from "motion/react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  FileText,
  Image as ImageIcon,
  Layers,
  Lock,
  Plus,
  Search,
  ServerOff,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";
import { SceneLoader } from "@/components/three/SceneLoader";
import type { CapabilitiesResponse } from "@/lib/api-types";
import { formatBytes, formatRetention } from "@/lib/format";
import { V1_TOOLS } from "@/lib/tools";

export interface LandingExplorerProps {
  capabilities: CapabilitiesResponse | null;
}

const CHAPTERS = [
  { id: "hero", num: "01", label: "Hero" },
  { id: "image-studio", num: "02", label: "Images" },
  { id: "pdf-studio", num: "03", label: "PDF" },
  { id: "security", num: "04", label: "Privacy" },
  { id: "get-started", num: "05", label: "Start" },
] as const;

export function LandingExplorer({ capabilities }: LandingExplorerProps) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"all" | "image" | "pdf">("all");
  const [activeChapter, setActiveChapter] = useState(0);
  const [storyInView, setStoryInView] = useState(true);

  const searchId = useId();
  const storyStageRef = useRef<HTMLDivElement | null>(null);
  const scrollProgressRef = useRef(0);

  // Sync normalized scroll progress (0..1) into WebGL ref without re-rendering React on scroll frames
  useEffect(() => {
    const updateScroll = () => {
      const stage = storyStageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      const scrollable = Math.max(1, rect.height - window.innerHeight);
      const raw = -rect.top / scrollable;
      const clamped = Math.min(1, Math.max(0, raw));
      scrollProgressRef.current = clamped;

      const idx = Math.min(4, Math.max(0, Math.round(clamped * 4)));
      setActiveChapter((prev) => (prev === idx ? prev : idx));
    };

    updateScroll();
    window.addEventListener("scroll", updateScroll, { passive: true });
    window.addEventListener("resize", updateScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", updateScroll);
      window.removeEventListener("resize", updateScroll);
    };
  }, []);

  // Pause 3D WebGL render loop once user scrolls past the 3D storytelling stage into the tool grid
  useEffect(() => {
    const stage = storyStageRef.current;
    if (!stage || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setStoryInView(entry.isIntersecting);
        }
      },
      { rootMargin: "200px 0px 200px 0px", threshold: 0.01 },
    );

    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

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
    <MotionConfig reducedMotion="user">
      <div className="relative bg-[#020308] text-white">
        {/* Real Interactive Three.js WebGL Stage */}
        <SceneLoader scrollProgressRef={scrollProgressRef} storyInView={storyInView} />

        {/* Subtle chapter rail indicator (desktop right edge) */}
        <aside
          aria-label="Story chapters"
          className={`fixed top-1/2 right-5 z-30 hidden -translate-y-1/2 flex-col items-end gap-3 transition-opacity duration-300 xl:flex ${
            storyInView ? "opacity-100" : "pointer-events-none opacity-0"
          }`}
        >
          {CHAPTERS.map((chap, idx) => (
            <a
              key={chap.id}
              href={`#${chap.id}`}
              aria-current={activeChapter === idx ? "step" : undefined}
              className="group flex items-center gap-2.5 text-[10px] font-medium tracking-[0.2em] uppercase"
            >
              <span
                className={`transition-colors ${
                  activeChapter === idx
                    ? "text-cyan-300"
                    : "text-zinc-500 group-hover:text-zinc-300"
                }`}
              >
                {chap.num} · {chap.label}
              </span>
              <span
                aria-hidden="true"
                className={`block h-px transition-all duration-300 ${
                  activeChapter === idx
                    ? "w-7 bg-cyan-400"
                    : "w-3 bg-zinc-600 group-hover:w-5 group-hover:bg-zinc-400"
                }`}
              />
            </a>
          ))}
        </aside>

        {/* Scroll-Driven 5-Section WebGL Storytelling Journey */}
        <div ref={storyStageRef} className="pointer-events-none relative z-10">
          {/* SECTION 1 — HERO */}
          <section
            id="hero"
            aria-labelledby="hero-headline"
            className="mx-auto flex min-h-[calc(100dvh-65px)] max-w-7xl flex-col justify-between px-4 pt-8 pb-12 sm:px-6 lg:px-8 lg:pb-16"
          >
            {/* Top subtle telemetry hint keeping central canvas visually dominant */}
            <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-3">
              <p className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-[#05070e]/70 px-3.5 py-1 text-[11px] font-medium tracking-[0.18em] text-cyan-300 uppercase backdrop-blur-md">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                <span>Interactive File Matrix · {retentionLabel} Auto-Purge</span>
              </p>
              <p className="hidden text-[11px] tracking-[0.18em] text-zinc-400 uppercase sm:block">
                Click any 3D cube to inspect · Scroll to explore
              </p>
            </div>

            {/* Central negative space reserved cleanly for the 3D Wireframe Matrix */}
            <div className="min-h-[30dvh] flex-1" aria-hidden="true" />

            {/* Lower-Left Monumental Headline + Right Supporting Statement & Outlined CTAs */}
            <div className="pointer-events-auto grid gap-8 lg:grid-cols-12 lg:items-end">
              <div className="space-y-5 lg:col-span-7">
                <p className="text-xs font-medium tracking-[0.22em] text-zinc-400 uppercase">
                  Transform Files. Without Compromise.
                </p>
                <h1
                  id="hero-headline"
                  className="text-[clamp(2.75rem,1.4rem+5vw,5.4rem)] leading-[0.95] font-semibold tracking-[-0.04em] text-white"
                >
                  Your Files.
                  <br />
                  <span className="bg-gradient-to-r from-white via-cyan-200 to-violet-300 bg-clip-text text-transparent">
                    Reimagined.
                  </span>
                </h1>
                <p className="font-mono text-xs tracking-[0.24em] text-cyan-300/90 uppercase sm:text-sm">
                  CONVERT &nbsp;/&nbsp; COMPRESS &nbsp;/&nbsp; OPTIMIZE &nbsp;/&nbsp; PROTECT
                </p>
              </div>

              <div className="space-y-6 lg:col-span-5 lg:pb-2 lg:text-right">
                <p className="max-w-md text-base leading-relaxed text-zinc-300 sm:text-lg lg:ml-auto">
                  One powerful workspace for everything your files need.
                </p>
                <div className="flex flex-wrap gap-3 lg:justify-end">
                  <a
                    href="#studios"
                    className="ff-control inline-flex min-h-12 items-center gap-2.5 rounded-full border border-white/25 bg-black/55 px-6 py-3 text-xs font-semibold tracking-[0.16em] text-white uppercase backdrop-blur-md transition-all hover:border-cyan-400 hover:bg-white/10"
                  >
                    <span>Explore FileForge</span>
                    <ArrowDown className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
                  </a>
                  <Link
                    href="/tools/image-convert"
                    className="ff-control inline-flex min-h-12 items-center gap-2 rounded-full border border-cyan-400/70 bg-cyan-400/10 px-6 py-3 text-xs font-semibold tracking-[0.16em] text-white uppercase backdrop-blur-md transition-all hover:border-cyan-300 hover:bg-cyan-400/20"
                  >
                    <span>Start Processing</span>
                    <Plus className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>
          </section>

          {/* SECTION 2 — IMAGE STUDIO */}
          <section
            id="image-studio"
            aria-labelledby="image-studio-heading"
            className="ff-scroll-reveal mx-auto flex min-h-[82dvh] max-w-7xl items-center px-4 py-20 sm:px-6 lg:px-8"
          >
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.5 }}
              className="pointer-events-auto relative max-w-xl space-y-6 rounded-2xl bg-[radial-gradient(ellipse_at_left,rgba(2,3,8,0.88)_25%,rgba(2,3,8,0)_100%)] py-6 pr-6 backdrop-blur-[2px] sm:py-8 sm:pr-10"
            >
              <div className="flex items-center gap-2.5 font-mono text-xs font-semibold tracking-[0.2em] text-cyan-300 uppercase">
                <ImageIcon className="h-4 w-4" aria-hidden="true" />
                <span>02 · Image Studio</span>
              </div>
              <h2
                id="image-studio-heading"
                className="text-[clamp(2.1rem,1.4rem+2.8vw,3.35rem)] leading-[1.03] font-semibold tracking-[-0.03em] text-white"
              >
                Every Image.
                <br />
                Perfectly Optimized.
              </h2>
              <p className="text-sm leading-relaxed text-zinc-300 sm:text-base">
                Cross-convert JPEG, PNG, and WebP with exact pixel resizing, quality sliders,
                transparency preservation, metadata strip/preserve control, target-size KB search,
                batch pipelines, and an interactive before/after inspection slider.
              </p>

              <ul className="grid gap-3 border-y border-white/15 py-4 text-xs text-zinc-200 sm:grid-cols-2">
                <li className="flex items-center gap-2">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                  <span>Target KB ceiling &amp; photo presets</span>
                </li>
                <li className="flex items-center gap-2">
                  <Layers className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />
                  <span>Honest size delta reporting</span>
                </li>
              </ul>

              <div className="flex flex-wrap gap-3">
                <Link
                  href="/tools/image-convert"
                  className="ff-control inline-flex min-h-11 items-center gap-2 rounded-full border border-cyan-400/70 bg-cyan-400/15 px-5 py-2 text-xs font-semibold tracking-[0.14em] text-white uppercase backdrop-blur-md hover:border-cyan-300 hover:bg-cyan-400/25"
                >
                  <span>Image Converter</span>
                  <ArrowRight className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
                </Link>
                <Link
                  href="/tools/image-target-size"
                  className="ff-control inline-flex min-h-11 items-center gap-2 rounded-full border border-white/25 bg-black/50 px-5 py-2 text-xs font-semibold tracking-[0.14em] text-zinc-200 uppercase backdrop-blur-md hover:border-cyan-400/60 hover:text-white"
                >
                  <span>Target-Size KB</span>
                </Link>
                <Link
                  href="/tools/image-presets"
                  className="ff-control inline-flex min-h-11 items-center gap-2 rounded-full border border-white/25 bg-black/50 px-5 py-2 text-xs font-semibold tracking-[0.14em] text-zinc-200 uppercase backdrop-blur-md hover:border-cyan-400/60 hover:text-white"
                >
                  <span>Photo Presets</span>
                </Link>
              </div>
            </motion.div>
          </section>

          {/* SECTION 3 — PDF STUDIO */}
          <section
            id="pdf-studio"
            aria-labelledby="pdf-studio-heading"
            className="ff-scroll-reveal mx-auto flex min-h-[82dvh] max-w-7xl items-center justify-end px-4 py-20 sm:px-6 lg:px-8"
          >
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.5 }}
              className="pointer-events-auto relative max-w-xl space-y-6 rounded-2xl bg-[radial-gradient(ellipse_at_right,rgba(2,3,8,0.88)_25%,rgba(2,3,8,0)_100%)] py-6 pl-6 backdrop-blur-[2px] sm:py-8 sm:pl-10"
            >
              <div className="flex items-center gap-2.5 font-mono text-xs font-semibold tracking-[0.2em] text-violet-300 uppercase">
                <FileText className="h-4 w-4" aria-hidden="true" />
                <span>03 · PDF Studio</span>
              </div>
              <h2
                id="pdf-studio-heading"
                className="text-[clamp(2.1rem,1.4rem+2.8vw,3.35rem)] leading-[1.03] font-semibold tracking-[-0.03em] text-white"
              >
                Documents,
                <br />
                Under Control.
              </h2>
              <p className="text-sm leading-relaxed text-zinc-300 sm:text-base">
                Assemble multi-file merges in exact sequence, extract precise page ranges, or
                compile validated multi-page PDFs from JPEG, PNG, and WebP images. Encrypted and
                corrupted payloads are safely rejected with clear feedback.
              </p>

              <div className="h-px w-full ff-glow-rule" aria-hidden="true" />

              <div className="flex flex-wrap gap-3 pt-1">
                <Link
                  href="/tools/pdf-merge"
                  className="ff-control inline-flex min-h-11 items-center gap-2 rounded-full border border-violet-400/70 bg-violet-500/20 px-5 py-2 text-xs font-semibold tracking-[0.14em] text-white uppercase backdrop-blur-md hover:border-violet-300 hover:bg-violet-500/30"
                >
                  <span>Merge PDFs</span>
                  <ArrowRight className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
                </Link>
                <Link
                  href="/tools/pdf-split"
                  className="ff-control inline-flex min-h-11 items-center gap-2 rounded-full border border-white/25 bg-black/50 px-5 py-2 text-xs font-semibold tracking-[0.14em] text-zinc-200 uppercase backdrop-blur-md hover:border-violet-400/60 hover:text-white"
                >
                  <span>Split / Extract</span>
                </Link>
                <Link
                  href="/tools/images-to-pdf"
                  className="ff-control inline-flex min-h-11 items-center gap-2 rounded-full border border-white/25 bg-black/50 px-5 py-2 text-xs font-semibold tracking-[0.14em] text-zinc-200 uppercase backdrop-blur-md hover:border-violet-400/60 hover:text-white"
                >
                  <span>Images to PDF</span>
                </Link>
              </div>
            </motion.div>
          </section>

          {/* SECTION 4 — PRIVACY */}
          <section
            id="security"
            aria-labelledby="privacy-heading"
            className="ff-scroll-reveal mx-auto flex min-h-[82dvh] max-w-7xl items-center px-4 py-20 sm:px-6 lg:px-8"
          >
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.5 }}
              className="pointer-events-auto relative w-full max-w-2xl space-y-6 rounded-2xl bg-[radial-gradient(ellipse_at_left,rgba(2,3,8,0.9)_35%,rgba(2,3,8,0)_100%)] py-6 pr-6 backdrop-blur-[2px] sm:py-8 sm:pr-10"
            >
              <div className="flex items-center gap-2.5 font-mono text-xs font-semibold tracking-[0.2em] text-cyan-300 uppercase">
                <Lock className="h-4 w-4" aria-hidden="true" />
                <span>04 · Security Architecture</span>
              </div>
              <h2
                id="privacy-heading"
                className="text-[clamp(2.1rem,1.4rem+2.8vw,3.35rem)] leading-[1.03] font-semibold tracking-[-0.03em] text-white"
              >
                Your Files Stay Yours.
              </h2>

              <div className="grid gap-px overflow-hidden rounded-xl border border-white/15 bg-white/15 sm:grid-cols-2">
                <div className="bg-[#04060d]/90 p-5">
                  <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-cyan-300 uppercase">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Private Anonymous Sessions</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-300">
                    Signed HttpOnly cookies with SHA-256 server tokens and CSRF verification scope
                    every upload, preview, and download strictly to you.
                  </p>
                </div>

                <div className="bg-[#04060d]/90 p-5">
                  <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-violet-300 uppercase">
                    <ServerOff className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Isolated Zero-Egress Workers</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-300">
                    Non-root read-only worker containers run on an internal Docker network with no
                    internet gateway, capability drops, and tight memory/PID caps.
                  </p>
                </div>

                <div className="bg-[#04060d]/90 p-5">
                  <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-cyan-300 uppercase">
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Automatic Temporary Cleanup</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-300">
                    Objects expire cleanly after {retentionLabel}, or immediately when you click
                    &ldquo;Delete my files now&rdquo; with verified object removal.
                  </p>
                </div>

                <div className="bg-[#04060d]/90 p-5">
                  <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-blue-300 uppercase">
                    <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Private Object Storage</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-300">
                    Streaming size limits and magic-byte inspection run before files enter UUID
                    quarantine prefixes in private SeaweedFS object storage.
                  </p>
                </div>
              </div>
            </motion.div>
          </section>

          {/* SECTION 5 — FINAL CTA */}
          <section
            id="get-started"
            aria-labelledby="final-cta-heading"
            className="mx-auto flex min-h-[75dvh] max-w-7xl flex-col items-center justify-center px-4 py-24 text-center sm:px-6 lg:px-8"
          >
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.35 }}
              transition={{ duration: 0.5 }}
              className="pointer-events-auto max-w-2xl space-y-6"
            >
              <p className="font-mono text-xs tracking-[0.24em] text-cyan-300 uppercase">
                05 · Ready When You Are
              </p>
              <h2
                id="final-cta-heading"
                className="text-[clamp(2.25rem,1.4rem+3.4vw,4rem)] leading-[1.03] font-semibold tracking-[-0.03em] text-white"
              >
                Ready to Transform Your Files?
              </h2>
              <p className="mx-auto max-w-lg text-sm text-zinc-300 sm:text-base">
                Jump straight into a verified V1 studio below—no signup wall, honest output metrics,
                and verified deletion whenever you finish.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
                <Link
                  href="/tools/image-convert"
                  className="ff-control inline-flex min-h-12 items-center gap-2 rounded-full border border-cyan-400/75 bg-cyan-400/15 px-8 py-3 text-xs font-semibold tracking-[0.18em] text-white uppercase backdrop-blur-md transition-all hover:border-cyan-300 hover:bg-cyan-400/25"
                >
                  <span>Get Started</span>
                  <ArrowRight className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                </Link>
                <Link
                  href="/tools/pdf-merge"
                  className="ff-control inline-flex min-h-12 items-center gap-2 rounded-full border border-white/25 bg-black/60 px-6 py-3 text-xs font-semibold tracking-[0.18em] text-zinc-200 uppercase backdrop-blur-md hover:border-violet-400/70 hover:text-white"
                >
                  <span>Open PDF Studio</span>
                </Link>
              </div>
            </motion.div>
          </section>
        </div>

        {/* VERIFIED LIVE STUDIO INDEX (100% Real API Capabilities + Search) */}
        <section
          id="studios"
          aria-labelledby="tools-heading"
          className="ff-offscreen-optimize relative z-10 border-t border-white/10 bg-[#03040a]/95 py-20 backdrop-blur-xl"
        >
          <div className="mx-auto max-w-7xl space-y-8 px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
              <div className="space-y-1.5">
                <p className="font-mono text-xs tracking-[0.2em] text-cyan-300 uppercase">
                  Capability Registry
                </p>
                <h2
                  id="tools-heading"
                  className="text-2xl font-semibold tracking-tight text-white sm:text-3xl"
                >
                  Verified V1 Studios
                </h2>
                <p className="text-sm text-zinc-400">
                  Live backend bounds: images up to {maxImgLabel}, PDFs up to {maxPdfLabel}.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <search>
                  <form onSubmit={(e) => e.preventDefault()} className="relative">
                    <label htmlFor={searchId} className="visually-hidden">
                      Search tools
                    </label>
                    <Search
                      className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-400"
                      aria-hidden="true"
                    />
                    <input
                      id={searchId}
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search tools..."
                      className="ff-control min-h-11 rounded-full border border-white/20 bg-black/70 py-2 pr-4 pl-10 text-sm text-white placeholder:text-zinc-500 focus:border-cyan-400"
                    />
                  </form>
                </search>

                <div role="group" aria-label="Filter tools by category" className="flex gap-1.5">
                  {(["all", "image", "pdf"] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      aria-pressed={category === cat}
                      onClick={() => setCategory(cat)}
                      className={`ff-control min-h-11 rounded-full border px-4 text-xs font-semibold tracking-wider uppercase transition-colors ${
                        category === cat
                          ? "border-cyan-400 bg-cyan-400/20 text-white"
                          : "border-white/20 bg-black/50 text-zinc-300 hover:border-white/40 hover:text-white"
                      }`}
                    >
                      {cat === "all" ? "All" : cat === "image" ? "Images" : "PDF"}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {filteredTools.length === 0 ? (
              <div className="ff-card rounded-xl border border-white/15 bg-black/60 p-10 text-center text-sm text-zinc-400">
                No matching tools found for &ldquo;{query}&rdquo;.
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filteredTools.map((tool) => {
                  const cap = opById.get(tool.operationId);
                  const isImage = tool.category === "image";
                  return (
                    <Link
                      key={tool.slug}
                      href={`/tools/${tool.slug}`}
                      className="ff-card ff-wireframe-panel group flex flex-col justify-between rounded-xl p-6 transition-all hover:border-cyan-400/60"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          {isImage ? (
                            <ImageIcon className="h-5 w-5 text-cyan-300" aria-hidden="true" />
                          ) : (
                            <FileText className="h-5 w-5 text-violet-300" aria-hidden="true" />
                          )}
                          <span className="rounded-full border border-white/15 bg-white/[0.04] px-2.5 py-0.5 font-mono text-[11px] text-zinc-300">
                            {cap
                              ? cap.input_formats.map((f) => f.toUpperCase()).join(" / ")
                              : tool.category.toUpperCase()}
                          </span>
                        </div>
                        <h3 className="text-base font-semibold tracking-tight text-white transition-colors group-hover:text-cyan-300">
                          {cap?.label || tool.title}
                        </h3>
                        <p className="text-sm leading-relaxed text-zinc-400">
                          {cap?.description || tool.shortDescription}
                        </p>
                      </div>

                      <p className="mt-6 inline-flex items-center gap-1.5 text-xs font-semibold tracking-[0.14em] text-cyan-300 uppercase">
                        <span>Launch Studio</span>
                        <ArrowRight
                          className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1"
                          aria-hidden="true"
                        />
                      </p>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    </MotionConfig>
  );
}
