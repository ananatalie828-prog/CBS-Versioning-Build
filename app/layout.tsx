import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import "./globals.css";
import { AppNav } from "@/components/AppNav";
import { getSession } from "@/lib/auth";
import { toViewer } from "@/lib/feed";

export const metadata: Metadata = {
  title: "MSJ Hub",
  description: "The versioning hub for CBS multi-skilled journalists: today's stories, per-platform drafts, guides and an assistant.",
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

async function Nav() {
  const session = await getSession();
  return session ? <AppNav viewer={toViewer(session.viewer)} /> : null;
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body className="min-h-dvh overflow-x-hidden">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:bg-blue focus:px-4 focus:py-2 focus:text-white">
          Skip to content
        </a>
        <div className="app-shell">
          <main id="main" className="mx-auto w-full max-w-3xl px-4 has-[[data-wide]]:max-w-6xl pt-6 pb-32 sm:px-6 lg:px-10 lg:pt-12 lg:pb-16">
            {children}
          </main>
        </div>
        <Suspense fallback={null}>
          <Nav />
        </Suspense>
      </body>
    </html>
  );
}
