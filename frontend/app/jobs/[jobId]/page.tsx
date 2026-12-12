"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { JobStatusPanel } from "@/components/JobStatusPanel";
import { useJobPolling } from "@/hooks/useJobPolling";

export default function JobDetailPage() {
  const params = useParams<{ jobId: string }>();
  const jobId = typeof params.jobId === "string" ? params.jobId : null;
  const { job, loading, error, refresh } = useJobPolling(jobId);

  return (
    <div className="relative min-h-[calc(100dvh-65px)] bg-[#020308] text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 60% 40% at 50% 0%, rgba(37, 99, 235, 0.14), rgba(139, 92, 246, 0.08) 45%, rgba(2, 3, 8, 0) 75%)",
        }}
      />
      <div className="relative z-10 mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-mono text-xs tracking-[0.2em] text-cyan-300 uppercase">
              Job Telemetry
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-white">Processing Job</h1>
            {jobId ? <p className="font-mono text-xs text-zinc-400">ID: {jobId}</p> : null}
          </div>
          <Link
            href="/"
            className="ff-control inline-flex min-h-11 items-center gap-2 rounded-full border border-white/20 bg-black/50 px-4 text-xs font-semibold tracking-[0.14em] text-zinc-200 uppercase hover:border-cyan-400 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Studios</span>
          </Link>
        </div>

        <JobStatusPanel
          job={job}
          loading={loading}
          error={error}
          onJobUpdated={refresh}
          onJobDeleted={refresh}
        />
      </div>
    </div>
  );
}
