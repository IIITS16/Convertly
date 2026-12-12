import { formatRetention } from "@/lib/format";

export function SiteFooter({ retentionSeconds = 3600 }: { retentionSeconds?: number }) {
  return (
    <footer className="mt-16 border-t border-[var(--ff-border)] bg-[var(--ff-surface)]">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-8 text-sm text-[var(--ff-text-muted)] sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>
          <strong className="font-semibold text-[var(--ff-text)]">FileForge</strong> — Honest,
          isolated file conversion &amp; optimization.
        </p>
        <p>
          Privacy policy: uploaded files and outputs are held privately under your anonymous session
          and automatically deleted after {formatRetention(retentionSeconds)} (or immediately via
          &ldquo;Delete my files now&rdquo;).
        </p>
      </div>
    </footer>
  );
}
