"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/today", label: "Today" },
  { href: "/board", label: "Board" },
  { href: "/guide", label: "Guide" },
  { href: "/ask", label: "Ask" },
  { href: "/tools", label: "Tools" },
];

export function TabBar({ isSocial }: { isSocial: boolean }) {
  const pathname = usePathname();
  const tabs = isSocial ? [...TABS, { href: "/social", label: "Social" }] : TABS;
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 border-t bg-[var(--background)] pb-[env(safe-area-inset-bottom)]">
      <ul className="mx-auto flex max-w-xl">
        {tabs.map((t) => {
          const active = pathname === t.href || pathname.startsWith(`${t.href}/`);
          return (
            <li key={t.href} className="flex-1">
              <Link
                href={t.href}
                aria-current={active ? "page" : undefined}
                data-testid={`tab-${t.label.toLowerCase()}`}
                className={`flex min-h-12 items-center justify-center text-sm ${active ? "font-semibold underline" : ""}`}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
