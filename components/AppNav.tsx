"use client";
import { ArrowLeftRight, BookOpen, Clapperboard, GraduationCap, House, MessageCircleQuestion, PenLine, SlidersHorizontal, SquareArrowOutUpRight, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useProjects } from "./ProjectProvider";
import { Logo, LogoMark } from "./Logo";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  hint: string;
}

// Same tabs as the deck: green "built into the hub", blue "linked out".
const HUB: NavItem[] = [
  { href: "/home", label: "Home", icon: House, hint: "This project's story, or start from Chartbeat" },
  { href: "/write", label: "Write", icon: PenLine, hint: "Hooks, scripts and captions per platform" },
  { href: "/edit", label: "Editor", icon: Clapperboard, hint: "Cut the aired package into a vertical video" },
  { href: "/guide", label: "Guides", icon: BookOpen, hint: "Platform best practices and the field card" },
  { href: "/ask", label: "Ask", icon: MessageCircleQuestion, hint: "\"How do I…\" assistant" },
  { href: "/learn", label: "Learn", icon: GraduationCap, hint: "Prompting lessons" },
];
const LINKED: NavItem[] = [{ href: "/tools", label: "Tools", icon: SquareArrowOutUpRight, hint: "Mimir, Scout, Premiere and more" }];
const hub = (href: string) => HUB.find((t) => t.href === href)!;
const STATION: NavItem = { href: "/login", label: "Station style", icon: SlidersHorizontal, hint: "Your station's TASTE.md: pace, cut timing, b-roll" };

const isActive = (pathname: string, href: string) =>
  href === "/home" ? pathname === "/home" || pathname === "/start" || pathname.startsWith("/version") : pathname === href || pathname.startsWith(`${href}/`);

export function AppNav() {
  const pathname = usePathname();
  // The project list is the front door: no project is open there yet, so no nav.
  if (pathname === "/" || pathname === "/login") return null;
  return <Sidebar pathname={pathname} />;
}

/**
 * Always on the left. From desktop width it's the full sidebar with names and
 * sections; narrower, it's a slim rail of icons with short labels, so the page
 * keeps most of the width.
 */
function Sidebar({ pathname }: { pathname: string }) {
  const { project } = useProjects();
  const item = (t: NavItem, tone: "green" | "blue") => {
    const active = isActive(pathname, t.href);
    const Icon = t.icon;
    return (
      <li key={t.href}>
        <Link
          href={t.href}
          aria-current={active ? "page" : undefined}
          data-testid={`tab-${t.label.toLowerCase()}`}
          title={t.hint}
          className={`flex flex-col items-center gap-0.5 rounded-xl px-1 py-2 text-[0.625rem] leading-tight transition-colors duration-200 lg:min-h-11 lg:flex-row lg:gap-3 lg:px-3 lg:py-0 lg:text-[0.9375rem] ${
            active ? "bg-surface-2 font-semibold text-ink" : "text-ink-2 hover:bg-surface hover:text-ink"
          }`}
        >
          <Icon aria-hidden size={20} strokeWidth={2} className={`shrink-0 lg:size-[18px] ${active ? "text-blue" : tone === "green" ? "text-green" : "text-blue"}`} />
          <span className="max-w-full truncate text-center lg:text-left">{t.label === "Station style" ? <><span className="lg:hidden">Station</span><span className="hidden lg:inline">Station style</span></> : t.label}</span>
        </Link>
      </li>
    );
  };
  return (
    <nav aria-label="Main" data-app-nav className="fixed inset-y-0 left-0 z-20 flex w-[4.5rem] flex-col border-r border-line bg-bg px-1.5 py-4 lg:w-64 lg:px-4 lg:py-6">
      <Link href="/home" aria-label="MSJ Hub home" className="mb-3 flex justify-center lg:hidden">
        <LogoMark size={40} />
      </Link>
      <Link href="/home" className="hidden px-2 lg:block" data-testid="project-title">
        <Logo project={project?.name} />
      </Link>
      <Link
        href="/"
        title={project ? "Switch project" : "Pick a project"}
        className="flex flex-col items-center gap-0.5 rounded-xl px-1 py-2 text-[0.625rem] font-semibold text-blue-ink transition-colors duration-200 hover:bg-blue-soft lg:mt-1 lg:min-h-9 lg:flex-row lg:gap-1.5 lg:self-start lg:rounded-full lg:px-3 lg:py-0 lg:text-xs"
      >
        <ArrowLeftRight aria-hidden size={16} className="lg:size-[14px]" />
        <span className="lg:hidden">Projects</span>
        <span className="hidden lg:inline">{project ? "Switch project" : "Pick a project"}</span>
      </Link>

      <p className="mt-8 hidden px-3 text-[0.6875rem] font-bold tracking-[0.08em] text-green uppercase lg:block">In the hub</p>
      <ul className="mt-3 flex flex-col gap-0.5 lg:mt-1">{HUB.map((t) => item(t, "green"))}</ul>

      <p className="mt-6 hidden px-3 text-[0.6875rem] font-bold tracking-[0.08em] text-blue-ink uppercase lg:block">Linked out</p>
      <ul className="mt-2 flex flex-col gap-0.5 border-t border-line pt-2 lg:mt-1 lg:border-0 lg:pt-0">{LINKED.map((t) => item(t, "blue"))}</ul>

      <ul className="mt-auto flex flex-col gap-0.5 pt-6">{item(STATION, "green")}</ul>
    </nav>
  );
}

export const MORE_ITEMS = { hub: [hub("/edit"), hub("/learn"), STATION], linked: LINKED };
