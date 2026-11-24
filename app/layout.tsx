import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Suspense } from "react";
import { AppNav } from "@/components/AppNav";
import { ProjectBar } from "@/components/ProjectBar";
import { ProjectProvider } from "@/components/ProjectProvider";

export const metadata: Metadata = {
  title: "MSJ Hub",
  description: "The versioning hub for CBS multi-skilled journalists: where each story goes, what to make, per-platform drafts, guides and an assistant.",
  appleWebApp: { capable: true, title: "MSJ Hub", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body className="min-h-dvh overflow-x-hidden">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:bg-blue focus:px-4 focus:py-2 focus:text-white">
          Skip to content
        </a>
        <ProjectProvider>
          <div className="app-shell">
            <Suspense fallback={null}>
              <ProjectBar />
            </Suspense>
            <main id="main" className="mx-auto w-full max-w-3xl px-4 has-[[data-wide]]:max-w-6xl pt-6 pb-32 sm:px-6 lg:px-10 lg:pt-12 lg:pb-16">
              {children}
            </main>
          </div>
          <Suspense fallback={null}>
            <AppNav />
          </Suspense>
        </ProjectProvider>
      </body>
    </html>
  );
}
