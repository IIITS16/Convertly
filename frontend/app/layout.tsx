import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "FileForge — Your Files. Reimagined.",
    template: "%s | FileForge",
  },
  description:
    "Interactive WebGL file optimization studio. Convert, compress, resize images and merge or split PDFs inside isolated zero-egress workers.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="flex min-h-dvh flex-col bg-[#030306] text-[#f8fafc] antialiased selection:bg-[#38bdf8]/30 selection:text-white">
        <SiteHeader />
        <main id="main-content" tabIndex={-1} className="relative flex-1">
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  );
}
