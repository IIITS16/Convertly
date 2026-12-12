"use client";

import dynamic from "next/dynamic";
import type { MutableRefObject } from "react";
import { WebGLFallbackBackdrop } from "./WebGLFallbackBackdrop";

const DynamicFileForgeCanvas = dynamic(
  () => import("./FileForgeCanvas").then((mod) => mod.FileForgeCanvas),
  {
    ssr: false,
    loading: () => <WebGLFallbackBackdrop />,
  },
);

export function SceneLoader({
  scrollProgressRef,
  storyInView = true,
}: {
  scrollProgressRef: MutableRefObject<number>;
  storyInView?: boolean;
}) {
  return <DynamicFileForgeCanvas scrollProgressRef={scrollProgressRef} storyInView={storyInView} />;
}
