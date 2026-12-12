"use client";

import Link from "next/link";
import { useState } from "react";
import { Menu, Plus, Trash2, X } from "lucide-react";
import { ApiClientError, deleteAllSessionFiles } from "@/lib/api-client";

function CubeMark() {
  return (
    <svg viewBox="0 0 28 28" className="h-6 w-6 shrink-0" aria-hidden="true" fill="none">
      <defs>
        <linearGradient
          id="ff-nav-edge"
          x1="2"
          y1="2"
          x2="26"
          y2="26"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="55%" stopColor="#3b82f6" />
          <stop offset="100%" stopColor="#a855f7" />
        </linearGradient>
      </defs>
      <polygon
        points="14,2.5 24,8.25 24,19.75 14,25.5 4,19.75 4,8.25"
        stroke="url(#ff-nav-edge)"
        strokeWidth="1.5"
        fill="rgba(10,16,32,0.8)"
      />
      <path
        d="M14 2.5V14M14 14L24 8.25M14 14L4 8.25M14 14V25.5"
        stroke="url(#ff-nav-edge)"
        strokeWidth="1.2"
        strokeOpacity="0.8"
      />
      <rect x="11.2" y="11.2" width="5.6" height="5.6" stroke="#67e8f9" strokeWidth="1" />
    </svg>
  );
}

const NAV_LINKS = [
  { href: "/", label: "Home" },
  { href: "/tools/image-convert", label: "Image Studio" },
  { href: "/tools/pdf-merge", label: "PDF Studio" },
  { href: "/#security", label: "Security" },
] as const;

export function SiteHeader() {
  const [deleting, setDeleting] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  async function handleDeleteAll() {
    setDeleting(true);
    setNotice(null);
    try {
      const res = await deleteAllSessionFiles();
      if (res.verified) {
        setNotice({
          kind: "ok",
          text: `Verified deletion: ${res.deleted_files} upload(s), ${res.deleted_jobs} job(s), and ${res.storage_objects_removed} stored object(s) removed.`,
        });
      } else {
        setNotice({
          kind: "err",
          text: "Deletion could not be fully verified yet. Please retry.",
        });
      }
    } catch (err) {
      setNotice({
        kind: "err",
        text:
          err instanceof ApiClientError
            ? err.message
            : "Could not reach backend to verify deletion.",
      });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#030306]/75 backdrop-blur-xl">
      <a
        href="#main-content"
        className="visually-hidden fixed top-2 left-2 z-50 rounded border border-white/40 bg-[#030306] px-4 py-2 text-sm font-semibold text-white"
      >
        Skip to main content
      </a>

      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
        {/* Left: FILEFORGE Logo */}
        <Link
          href="/"
          className="group inline-flex items-center gap-2.5 text-sm font-semibold tracking-[0.22em] text-white uppercase transition-opacity hover:opacity-90"
        >
          <CubeMark />
          <span>FILEFORGE</span>
        </Link>

        {/* Center: Minimal Floating Navigation */}
        <nav aria-label="Primary" className="hidden items-center gap-6 md:flex">
          {NAV_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="group relative inline-flex min-h-10 items-center px-1 text-xs font-medium tracking-[0.14em] text-zinc-300 uppercase transition-colors hover:text-white"
            >
              <span>{item.label}</span>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-0 -bottom-0.5 left-0 h-px origin-left scale-x-0 bg-gradient-to-r from-cyan-400 via-blue-500 to-violet-500 transition-transform duration-300 group-hover:scale-x-100"
              />
            </Link>
          ))}
        </nav>

        {/* Right: Delete Session Files + Get Started + */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleDeleteAll}
            disabled={deleting}
            aria-label="Delete my files now"
            title="Verified purge of all session uploads and outputs"
            className="ff-control inline-flex min-h-10 items-center gap-1.5 rounded-full border border-white/18 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-red-400/60 hover:bg-red-500/10 hover:text-white disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5 text-red-400" aria-hidden="true" />
            <span className="hidden sm:inline">
              {deleting ? "Deleting..." : "Delete my files now"}
            </span>
          </button>

          <Link
            href="/tools/image-convert"
            className="ff-control hidden min-h-10 items-center gap-1.5 rounded-full border border-cyan-400/50 bg-cyan-400/10 px-4 py-1.5 text-xs font-semibold tracking-[0.12em] text-white uppercase transition-all hover:border-cyan-300 hover:bg-cyan-400/20 sm:inline-flex"
          >
            <span>Get Started</span>
            <Plus className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
          </Link>

          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-controls="mobile-primary-nav"
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            className="ff-control inline-flex min-h-10 min-w-10 items-center justify-center rounded-full border border-white/20 text-zinc-200 hover:border-white/40 hover:text-white md:hidden"
          >
            {menuOpen ? (
              <X className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Menu className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {menuOpen ? (
        <nav
          id="mobile-primary-nav"
          aria-label="Mobile navigation"
          className="border-t border-white/10 bg-[#05070e]/95 px-4 py-4 md:hidden"
        >
          <div className="flex flex-col gap-1">
            {NAV_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                className="inline-flex min-h-11 items-center rounded px-3 text-sm font-medium tracking-wider text-zinc-200 uppercase hover:bg-white/5 hover:text-white"
              >
                {item.label}
              </Link>
            ))}
            <Link
              href="/tools/image-convert"
              onClick={() => setMenuOpen(false)}
              className="mt-2 inline-flex min-h-11 items-center justify-between rounded border border-cyan-400/45 bg-cyan-500/10 px-4 text-sm font-semibold tracking-wider text-white uppercase"
            >
              <span>Get Started</span>
              <Plus className="h-4 w-4 text-cyan-300" aria-hidden="true" />
            </Link>
          </div>
        </nav>
      ) : null}

      {notice ? (
        <div
          role="status"
          aria-live="polite"
          className={`border-t border-white/15 px-4 py-2 text-center text-xs sm:text-sm ${
            notice.kind === "ok"
              ? "bg-emerald-950/70 text-emerald-300"
              : "bg-red-950/70 text-red-300"
          }`}
        >
          {notice.text}
        </div>
      ) : null}
    </header>
  );
}
