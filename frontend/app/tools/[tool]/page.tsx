import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ToolWorkspace } from "@/features/tools/ToolWorkspace";
import { fetchCapabilities } from "@/lib/api-client";
import type { CapabilitiesResponse } from "@/lib/api-types";
import { getToolBySlug } from "@/lib/tools";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tool: string }>;
}): Promise<Metadata> {
  const { tool: slug } = await params;
  const tool = getToolBySlug(slug);
  if (!tool) return { title: "Tool Not Found" };
  return {
    title: tool.title,
    description: tool.shortDescription,
  };
}

export default async function ToolPage({ params }: { params: Promise<{ tool: string }> }) {
  const { tool: slug } = await params;
  const tool = getToolBySlug(slug);
  if (!tool) {
    notFound();
  }

  let capabilities: CapabilitiesResponse | null = null;
  try {
    capabilities = await fetchCapabilities();
  } catch {
    capabilities = null;
  }

  return <ToolWorkspace tool={tool} initialCapabilities={capabilities} />;
}
