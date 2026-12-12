import { LandingExplorer } from "@/features/landing/LandingExplorer";
import { fetchCapabilities } from "@/lib/api-client";
import type { CapabilitiesResponse } from "@/lib/api-types";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let capabilities: CapabilitiesResponse | null = null;
  try {
    capabilities = await fetchCapabilities();
  } catch {
    capabilities = null;
  }

  return <LandingExplorer capabilities={capabilities} />;
}
