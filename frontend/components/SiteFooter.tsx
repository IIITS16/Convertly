import Link from "next/link";
import { formatRetention } from "@/lib/format";

export function SiteFooter({ retentionSeconds = 3600 }: { retentionSeconds?: number }) {
  return (
    <footer className="relative z-10 border-t border-white/10 bg-[#020204]">
      <div className="h-px w-full ff-glow-rule" aria-hidden="true" />
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 text-xs text-zinc-400 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <div className="space-y-1.5">
          <p className="text-sm font-semibold tracking-[0.2em] text-white uppercase">FILEFORGE</p>
          <p className="max-w-xl leading-relaxed">
            Uploads and generated outputs are bound strictly to your signed anonymous session and
            purged after {formatRetention(retentionSeconds)}—or immediately when you click{" "}
            <strong className="text-zinc-200">Delete my files now</strong>.
          </p>
        </div>

        <nav aria-label="Footer" className="flex flex-wrap gap-5 text-xs tracking-wider uppercase">
          <Link href="/tools/image-convert" className="hover:text-cyan-300">
            Image Studio
          </Link>
          <Link href="/tools/image-target-size" className="hover:text-cyan-300">
            Target KB
          </Link>
          <Link href="/tools/pdf-merge" className="hover:text-cyan-300">
            PDF Merge
          </Link>
          <Link href="/tools/pdf-split" className="hover:text-cyan-300">
            PDF Split
          </Link>
          <Link href="/#security" className="hover:text-cyan-300">
            Security
          </Link>
        </nav>
      </div>
    </footer>
  );
}
