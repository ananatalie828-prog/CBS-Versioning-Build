import type { Metadata, Viewport } from "next";
import { Roboto, Roboto_Condensed } from "next/font/google";
import "./globals.css";
import { Suspense } from "react";
import { AppNav } from "@/components/AppNav";
import { ProjectBar } from "@/components/ProjectBar";
import { ProjectProvider } from "@/components/ProjectProvider";

const roboto = Roboto({ subsets: ["latin"], weight: ["400", "500", "700"], variable: "--font-roboto", display: "swap" });
const robotoCondensed = Roboto_Condensed({ subsets: ["latin"], weight: ["600", "700"], variable: "--font-roboto-condensed", display: "swap" });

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
    { media: "(prefers-color-scheme: dark)", color: "#0f0f0f" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${roboto.variable} ${robotoCondensed.variable}`}>
      <body className="min-h-dvh overflow-x-hidden">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:bg-blue focus:px-4 focus:py-2 focus:text-white">
          Skip to content
        </a>
        <ProjectProvider>
          <div className="app-shell">
            <Suspense fallback={null}>
              <ProjectBar />
            </Suspense>
            <main id="main" className="mx-auto w-full max-w-3xl px-4 has-[[data-wide]]:max-w-6xl pt-6 pb-16 sm:px-6 lg:px-10 lg:pt-12">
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
