"use client";

import { Canvas } from "@react-three/fiber";
import type { MutableRefObject, ReactNode } from "react";
import { Component, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Pause, Play, Sparkles } from "lucide-react";
import { FileMatrixScene } from "./FileMatrixScene";
import { detectWebGLSupport } from "./scene-helpers";
import { WebGLFallbackBackdrop } from "./WebGLFallbackBackdrop";

function subscribeNoop() {
  return () => {};
}

function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
}

function useMediaQuery(query: string, serverFallback = false): boolean {
  return useSyncExternalStore(
    (onStoreChange) => {
      if (typeof window === "undefined") return () => {};
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onStoreChange);
      return () => mql.removeEventListener("change", onStoreChange);
    },
    () => (typeof window !== "undefined" ? window.matchMedia(query).matches : serverFallback),
    () => serverFallback,
  );
}

function useDocumentHidden(): boolean {
  return useSyncExternalStore(
    (onStoreChange) => {
      if (typeof document === "undefined") return () => {};
      document.addEventListener("visibilitychange", onStoreChange);
      return () => document.removeEventListener("visibilitychange", onStoreChange);
    },
    () => (typeof document !== "undefined" ? document.visibilityState === "hidden" : false),
    () => false,
  );
}

class CanvasErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: ReactNode; children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

export interface FileForgeCanvasProps {
  scrollProgressRef: MutableRefObject<number>;
  storyInView?: boolean;
}

export function FileForgeCanvas({ scrollProgressRef, storyInView = true }: FileForgeCanvasProps) {
  const hydrated = useHydrated();
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)", false);
  const isMobile = useMediaQuery("(max-width: 767px)", false);
  const tabHidden = useDocumentHidden();

  const [pausedByUser, setPausedByUser] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [contentSkipped, setContentSkipped] = useState(false);

  const webGLReady = hydrated ? detectWebGLSupport() : false;

  // Listen to browser contentvisibilityautostatechange to pause GPU work when skipped
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onAutoState = (event: Event) => {
      const skipped = (event as Event & { skipped?: boolean }).skipped;
      if (typeof skipped === "boolean") {
        setContentSkipped(skipped);
      }
    };
    el.addEventListener("contentvisibilityautostatechange", onAutoState);
    return () => el.removeEventListener("contentvisibilityautostatechange", onAutoState);
  }, []);

  if (!hydrated || !webGLReady || contextLost) {
    return <WebGLFallbackBackdrop />;
  }

  const effectivePaused = pausedByUser || reducedMotion;
  const shouldPauseLoop = effectivePaused || !storyInView || tabHidden || contentSkipped;

  return (
    <>
      <div
        ref={containerRef}
        aria-hidden="true"
        className="fixed inset-0 z-0 h-dvh w-full select-none"
      >
        <CanvasErrorBoundary fallback={<WebGLFallbackBackdrop />}>
          <Canvas
            dpr={[1, isMobile ? 1.5 : 2]}
            frameloop={shouldPauseLoop ? "demand" : "always"}
            camera={{ position: [1.05, 0.25, 8.4], fov: 44, near: 0.1, far: 80 }}
            gl={{
              antialias: !isMobile,
              alpha: false,
              powerPreference: "high-performance",
            }}
            onCreated={({ gl }) => {
              const handleLost = (e: Event) => {
                e.preventDefault();
                setContextLost(true);
              };
              gl.domElement.addEventListener("webglcontextlost", handleLost, false);
            }}
          >
            <FileMatrixScene
              scrollProgressRef={scrollProgressRef}
              paused={effectivePaused}
              reducedMotion={reducedMotion}
              isMobile={isMobile}
              onSelectCube={setSelectedNode}
            />
          </Canvas>
        </CanvasErrorBoundary>
      </div>

      {/* Subtle floating HUD: Selected 3D cube telemetry + WCAG Pause 3D control */}
      <div className="pointer-events-none fixed right-4 bottom-4 z-30 flex flex-col items-end gap-2 sm:right-6 sm:bottom-6">
        {selectedNode ? (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-cyan-400/40 bg-[#05070e]/90 px-3.5 py-1.5 text-xs text-cyan-200 backdrop-blur-md"
          >
            <Sparkles className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
            <span>{selectedNode}</span>
          </div>
        ) : null}

        {!reducedMotion ? (
          <button
            type="button"
            onClick={() => setPausedByUser((prev) => !prev)}
            className="ff-control pointer-events-auto inline-flex min-h-9 items-center gap-1.5 rounded-full border border-white/20 bg-[#05070e]/80 px-3 py-1.5 text-[11px] font-medium tracking-wider text-zinc-300 uppercase backdrop-blur-md transition-colors hover:border-cyan-400/60 hover:text-white"
          >
            {pausedByUser ? (
              <>
                <Play className="h-3 w-3 text-cyan-300" aria-hidden="true" />
                <span>Play 3D</span>
              </>
            ) : (
              <>
                <Pause className="h-3 w-3 text-cyan-300" aria-hidden="true" />
                <span>Pause 3D</span>
              </>
            )}
          </button>
        ) : null}
      </div>
    </>
  );
}
