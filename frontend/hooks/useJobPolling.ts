"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiClientError, fetchJob } from "@/lib/api-client";
import type { JobResponse, JobStatus } from "@/lib/api-types";

const TERMINAL_STATES = new Set<JobStatus>(["COMPLETED", "FAILED", "CANCELLED", "EXPIRED"]);

interface PollState {
  forJobId: string | null;
  job: JobResponse | null;
  error: string | null;
}

export function useJobPolling(jobId: string | null) {
  const [state, setState] = useState<PollState>({ forJobId: null, job: null, error: null });
  const attemptRef = useRef(0);

  const refresh = useCallback(async () => {
    if (!jobId) return;
    try {
      const next = await fetchJob(jobId);
      setState({ forJobId: jobId, job: next, error: null });
    } catch (err) {
      setState((prev) => ({
        forJobId: jobId,
        job: prev.forJobId === jobId ? prev.job : null,
        error: err instanceof ApiClientError ? err.message : "Unable to reach job status service.",
      }));
    }
  }, [jobId]);

  useEffect(() => {
    if (!jobId) return;

    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    attemptRef.current = 0;

    const poll = async () => {
      if (cancelled) return;
      try {
        const next = await fetchJob(jobId);
        if (cancelled) return;
        setState({ forJobId: jobId, job: next, error: null });

        if (!TERMINAL_STATES.has(next.status)) {
          attemptRef.current += 1;
          const delayMs = attemptRef.current < 5 ? 1000 : attemptRef.current < 15 ? 2000 : 3000;
          timerId = setTimeout(poll, delayMs);
        }
      } catch (err) {
        if (cancelled) return;
        setState({
          forJobId: jobId,
          job: null,
          error:
            err instanceof ApiClientError ? err.message : "Unable to load job status right now.",
        });
      }
    };

    void poll();

    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
    };
  }, [jobId]);

  const activeJob = jobId && state.forJobId === jobId ? state.job : null;
  const activeError = jobId && state.forJobId === jobId ? state.error : null;
  const loading = Boolean(jobId) && state.forJobId !== jobId;

  return { job: activeJob, error: activeError, loading, refresh };
}
