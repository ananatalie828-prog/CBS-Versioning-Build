"use client";
import { BookOpen, CalendarCheck, Ellipsis, GraduationCap, LayoutList, Megaphone, MessageCircleQuestion, PenLine, SquareArrowOutUpRight, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ViewerVM } from "@/lib/view-models";
import { Avatar } from "./ui";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  hint: string;
}

// Same tabs as the deck: green "built into the hub", blue "linked out".
const HUB: NavItem[] = [
  { href: "/today", label: "Today", icon: CalendarCheck, hint: "Watch List and picks for your beat" },
  { href: "/board", label: "Board", icon: LayoutList, hint: "Who is versioning what" },
  { href: "/write", label: "Write", icon: PenLine, hint: "Hooks, scripts and captions per platform" },
  { href: "/guide", label: "Guides", icon: BookOpen, hint: "Platform best practices and the field card" },
  { href: "/ask", label: "Ask", icon: MessageCircleQuestion, hint: "\"How do I…\" assistant" },
  { href: "/learn", label: "Learn", icon: GraduationCap, hint: "Prompting lessons" },
];
const LINKED: NavItem[] = [{ href: "/tools", label: "Tools", icon: SquareArrowOutUpRight, hint: "Mimir, Scout, Premiere and more" }];
const SOCIAL: NavItem = { href: "/social", label: "Social team", icon: Megaphone, hint: "Post the Watch List" };

// Phone: five tabs max; the rest live under More.
const PHONE: NavItem[] = [HUB[0], HUB[1], HUB[2], HUB[4], { href: "/more", label: "More", icon: Ellipsis, hint: "" }];
const MORE_ROUTES = ["/more", "/guide", "/learn", "/tools", "/social", "/profile"];

const isActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

export function AppNav({ viewer }: { viewer: ViewerVM }) {
  const pathname = usePathname();
  return (
    <>
      <Sidebar viewer={viewer} pathname={pathname} />
      <BottomBar pathname={pathname} />
    </>
  );
}

function Sidebar({ viewer, pathname }: { viewer: ViewerVM; pathname: string }) {
  const item = (t: NavItem, tone: "green" | "blue") => {
    const active = isActive(pathname, t.href);
    const Icon = t.icon;
    return (
      <li key={t.href}>
        <Link
          href={t.href}
          aria-current={active ? "page" : undefined}
          data-testid={`tab-${t.label.toLowerCase()}`}
          className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-[0.9375rem] transition-colors duration-200 ${
            active ? "bg-blue-soft font-semibold text-blue-ink" : "text-ink hover:bg-surface-2"
          }`}
        >
          <Icon aria-hidden size={18} strokeWidth={2} className={active ? "" : tone === "green" ? "text-green" : "text-blue"} />
          {t.label}
        </Link>
      </li>
    );
  };
  return (
    <nav aria-label="Main" data-app-nav className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-line bg-bg px-4 py-6 lg:flex">
      <Link href="/today" className="px-3 text-xl font-bold tracking-tight">
        MSJ Hub
      </Link>
      <p className="px-3 text-xs text-ink-3">CBS Stations</p>

      <p className="mt-8 px-3 text-[0.6875rem] font-bold tracking-[0.08em] text-green uppercase">In the hub</p>
      <ul className="mt-1 flex flex-col gap-0.5">{HUB.map((t) => item(t, "green"))}</ul>

      <p className="mt-6 px-3 text-[0.6875rem] font-bold tracking-[0.08em] text-blue-ink uppercase">Linked out</p>
      <ul className="mt-1 flex flex-col gap-0.5">{LINKED.map((t) => item(t, "blue"))}</ul>

      {viewer.isSocial && (
        <>
          <p className="mt-6 px-3 text-[0.6875rem] font-bold tracking-[0.08em] text-ink-3 uppercase">Social team</p>
          <ul className="mt-1 flex flex-col gap-0.5">{item(SOCIAL, "blue")}</ul>
        </>
      )}

      <Link
        href="/profile"
        data-testid="profile-link"
        aria-current={isActive(pathname, "/profile") ? "page" : undefined}
        className="mt-auto flex min-h-14 items-center gap-3 rounded-xl px-3 transition-colors duration-200 hover:bg-surface-2"
      >
        <Avatar name={viewer.name} />
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-semibold">{viewer.name}</span>
          <span className="text-xs text-ink-2">{viewer.role === "msj" ? "MSJ" : viewer.role === "social" ? "Social team" : "Admin"}</span>
        </span>
      </Link>
    </nav>
  );
}

function BottomBar({ pathname }: { pathname: string }) {
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden">
      <ul className="mx-auto flex max-w-xl">
        {PHONE.map((t) => {
          const active = t.href === "/more" ? MORE_ROUTES.some((r) => isActive(pathname, r)) : isActive(pathname, t.href);
          const Icon = t.icon;
          return (
            <li key={t.href} className="flex-1">
              <Link
                href={t.href}
                aria-current={active ? "page" : undefined}
                data-testid={`tab-${t.label.toLowerCase()}`}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[0.6875rem] font-medium transition-colors duration-200 ${active ? "text-blue" : "text-ink-3"}`}
              >
                <Icon aria-hidden size={22} strokeWidth={active ? 2.25 : 1.75} />
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export const MORE_ITEMS = { hub: [HUB[3], HUB[5]], linked: LINKED, social: SOCIAL };
