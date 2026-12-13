"use client";
import { ArrowLeftRight, BookOpen, Clapperboard, FolderOpen, GraduationCap, House, MessageCircleQuestion, PenLine, SlidersHorizontal, SquareArrowOutUpRight, type LucideIcon } from "lucide-react";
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
  { href: "/", label: "Home", icon: House, hint: "What the Hub is and how to work with it" },
  { href: "/projects", label: "Projects", icon: FolderOpen, hint: "All your projects, or start a new one" },
  { href: "/write?new=1", label: "Write", icon: PenLine, hint: "Hooks, scripts and captions per platform" },
  { href: "/edit?new=1", label: "Editor", icon: Clapperboard, hint: "Cut the aired package into a vertical video" },
  { href: "/guide", label: "Guides", icon: BookOpen, hint: "Platform best practices and the field card" },
  { href: "/learn", label: "Learn", icon: GraduationCap, hint: "Prompting lessons" },
  { href: "/ask", label: "Ask", icon: MessageCircleQuestion, hint: "\"How do I…\" assistant" },
];
const LINKED: NavItem[] = [{ href: "/tools", label: "Tools", icon: SquareArrowOutUpRight, hint: "Mimir, Scout, Premiere and more" }];
const hub = (href: string) => HUB.find((t) => t.href === href)!;
const STATION: NavItem = { href: "/login", label: "Station style", icon: SlidersHorizontal, hint: "Your station's TASTE.md: pace, cut timing, b-roll" };

// A project's story questions (/start) and its pieces (/version) count as being in Projects.
const isActive = (pathname: string, href: string) =>
  href === "/"
    ? pathname === "/"
    : href === "/projects"
      ? pathname === "/projects" || pathname === "/start" || pathname.startsWith("/version")
      : pathname === href.split("?")[0] || pathname.startsWith(`${href.split("?")[0]}/`);

export function AppNav() {
  const pathname = usePathname();
  return <Sidebar pathname={pathname} />;
}

/**
 * Always on the left. From desktop width it's the full sidebar with names and
 * sections; narrower, it's a slim rail of icons with short labels, so the page
 * keeps most of the width. It scrolls when the window is too short to show it all.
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
          data-testid={`tab-${t.label.toLowerCase().replace(/\s+/g, "-")}`}
          title={t.hint}
          className={`flex flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-[0.625rem] leading-tight transition-colors duration-200 lg:min-h-10 lg:flex-row lg:gap-3 lg:px-3 lg:py-0 lg:text-[0.9375rem] ${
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
    <nav
      aria-label="Main"
      data-app-nav
      className="fixed inset-y-0 left-0 z-20 flex h-dvh w-[4.5rem] flex-col overflow-y-auto overscroll-contain border-r border-line bg-bg px-1.5 py-3 lg:w-64 lg:px-4 lg:py-5"
    >
      <Link href="/" aria-label="MSJ Hub home" className="mb-2 flex shrink-0 justify-center lg:hidden">
        <LogoMark size={36} />
      </Link>
      {/* The open project's name goes back to its story. */}
      <Link href={project ? "/start" : "/"} className="hidden shrink-0 px-2 lg:block" data-testid="project-title" title={project ? "Back to this project's story" : "MSJ Hub home"}>
        <Logo project={project?.name} />
      </Link>
      {/* Under the project's name, the way to another project: the Projects page. The narrow rail has Projects in its list instead. */}
      <Link
        href="/projects"
        title={project ? "Switch project" : "Pick a project"}
        data-testid="switch-project"
        className="mt-1 hidden min-h-9 shrink-0 items-center gap-1.5 self-start rounded-full px-3 text-xs font-semibold text-blue-ink transition-colors duration-200 hover:bg-blue-soft lg:inline-flex"
      >
        <ArrowLeftRight aria-hidden size={14} />
        {project ? "Switch project" : "Pick a project"}
      </Link>

      <p className="mt-5 hidden px-3 text-[0.6875rem] font-bold tracking-[0.08em] text-green uppercase lg:block">In the hub</p>
      <ul className="mt-1 flex flex-col gap-0.5">{HUB.map((t) => item(t, "green"))}</ul>

      <p className="mt-4 hidden px-3 text-[0.6875rem] font-bold tracking-[0.08em] text-blue-ink uppercase lg:block">Linked out</p>
      <ul className="mt-2 flex flex-col gap-0.5 border-t border-line pt-2 lg:mt-1 lg:border-0 lg:pt-0">{LINKED.map((t) => item(t, "blue"))}</ul>

      <ul className="mt-auto flex flex-col gap-0.5 pt-4">{item(STATION, "green")}</ul>
    </nav>
  );
}

export const MORE_ITEMS = { hub: [hub("/edit?new=1"), hub("/learn"), STATION], linked: LINKED };
