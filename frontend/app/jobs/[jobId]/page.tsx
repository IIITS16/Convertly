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
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--ff-text)]">Processing Job</h1>
          {jobId ? (
            <p className="font-mono text-xs text-[var(--ff-text-muted)]">ID: {jobId}</p>
          ) : null}
        </div>
        <Link
          href="/"
          className="ff-control inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--ff-border)] px-3.5 text-sm font-medium text-[var(--ff-text)] hover:bg-[var(--ff-surface-muted)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Tools</span>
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
  );
}
