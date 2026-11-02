import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import "./globals.css";
import { TabBar } from "@/components/TabBar";
import { getSession, isSocial } from "@/lib/auth";

export const metadata: Metadata = {
  title: "MSJ Hub",
  description: "Watch list, story claims, guide and assistant for CBS Boston multi-skilled journalists.",
  appleWebApp: { capable: true, title: "MSJ Hub", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

async function Nav() {
  const session = await getSession();
  return session ? <TabBar isSocial={isSocial(session.viewer)} /> : null;
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body className="min-h-dvh overflow-x-hidden">
        <main className="mx-auto w-full max-w-xl px-4 pb-28 pt-4">{children}</main>
        <Suspense fallback={null}>
          <Nav />
        </Suspense>
      </body>
    </html>
  );
}
