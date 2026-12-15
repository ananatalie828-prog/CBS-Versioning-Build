import {
  ArrowRight,
  AudioLines,
  BookOpen,
  CircleCheck,
  Clapperboard,
  Eye,
  FileText,
  Film,
  Hand,
  ListChecks,
  MapPin,
  MessageCircleQuestion,
  Repeat,
  Scissors,
  Send,
  Sparkles,
  User,
  Users,
  Video,
  Zap,
} from "lucide-react";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";

/*
 * The Guides index as a wall of posters: each guide gets a color for its kind,
 * a small drawing of the idea and one short line, taken from the guide's own
 * Markdown in content/guide. A guide with no poster here still shows, with
 * its summary as the line.
 */

type Kind = "field" | "platform" | "writing" | "rules" | "workflow" | "tools";

const KIND_LABEL: Record<Kind, string> = {
  field: "In the field",
  platform: "Platforms",
  writing: "Writing",
  rules: "Rules",
  workflow: "Workflow",
  tools: "Tools",
};

interface Poster {
  kind: Kind;
  line: string;
  art: () => ReactNode;
}

/* ---------- small drawing helpers ---------- */

/** A screen outline at a given shape, in the poster's color. */
function Frame({ w, h, children, dashed, className = "" }: { w: number; h: number; children?: ReactNode; dashed?: boolean; className?: string }) {
  return (
    <div
      className={`relative flex shrink-0 items-center justify-center rounded-[5px] border-2 border-current ${dashed ? "border-dashed" : ""} ${className}`}
      style={{ width: w, height: h }}
    >
      {children}
    </div>
  );
}

function Tag({ children }: { children: ReactNode }) {
  return <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-[11px] leading-4 font-bold tracking-wide text-[var(--accent-soft)]">{children}</span>;
}

function Caption({ children }: { children: ReactNode }) {
  return <span className="text-[11px] leading-4 font-bold tracking-wide uppercase">{children}</span>;
}

/** A row of text lines, the way a script or transcript reads at a glance. */
function Lines({ widths, mark }: { widths: number[]; mark?: number }) {
  return (
    <div className="flex flex-col gap-1.5">
      {widths.map((w, i) => (
        <span key={i} className={`block h-2 rounded-full ${i === mark ? "bg-current" : "bg-current opacity-30"}`} style={{ width: w }} />
      ))}
    </div>
  );
}

/* ---------- one poster per guide ---------- */

export const POSTERS: Record<string, Poster> = {
  "field-card": {
    kind: "field",
    line: "What to grab on location so a social version is possible later.",
    art: () => (
      <div className="flex items-center gap-4">
        <Frame w={58} h={100} className="rounded-[10px]">
          <User size={30} strokeWidth={2.25} />
          <span className="absolute top-1.5 h-1 w-4 rounded-full bg-current opacity-40" />
        </Frame>
        <div className="flex flex-col items-start gap-2">
          <Tag>10–20 SEC</Tag>
          <span className="flex items-center gap-1.5">
            <Video size={18} />
            <Caption>Vertical</Caption>
          </span>
          <span className="flex items-center gap-1.5">
            <MapPin size={18} />
            <Caption>On location</Caption>
          </span>
        </div>
      </div>
    ),
  },
  "platform-specs": {
    kind: "platform",
    line: "Shape, length and ending for each platform, at a glance.",
    art: () => (
      <div className="flex items-end gap-4">
        {(
          [
            [36, 64, "9:16"],
            [52, 52, "1:1"],
            [92, 52, "16:9"],
          ] as const
        ).map(([w, h, label]) => (
          <div key={label} className="flex flex-col items-center gap-1.5">
            <Frame w={w} h={h} />
            <Caption>{label}</Caption>
          </div>
        ))}
      </div>
    ),
  },
  "hook-examples": {
    kind: "writing",
    line: "Open a social version so people stop scrolling.",
    art: () => (
      <div className="flex items-center gap-4">
        <Hand size={52} strokeWidth={1.75} />
        <div className="flex flex-col items-start">
          <span className="font-display text-[44px] leading-none font-bold tracking-tight">0:03</span>
          <Caption>Stop the scroll</Caption>
        </div>
      </div>
    ),
  },
  guardrails: {
    kind: "rules",
    line: "A journalist starts and approves. AI only helps in between.",
    art: () => (
      <div className="flex w-[190px] flex-col gap-1.5">
        <span className="flex h-8 items-center gap-2 rounded-[5px] bg-[var(--accent)] px-2.5 text-[var(--accent-soft)]">
          <User size={16} strokeWidth={2.5} />
          <Caption>You start</Caption>
        </span>
        <span className="flex h-8 items-center gap-2 rounded-[5px] border-2 border-dashed border-current px-2.5">
          <Sparkles size={16} strokeWidth={2.5} />
          <Caption>AI helps</Caption>
        </span>
        <span className="flex h-8 items-center gap-2 rounded-[5px] bg-[var(--accent)] px-2.5 text-[var(--accent-soft)]">
          <CircleCheck size={16} strokeWidth={2.5} />
          <Caption>You approve</Caption>
        </span>
      </div>
    ),
  },
  "vertical-from-horizontal": {
    kind: "field",
    line: "Usable vertical video when you shoot for TV first.",
    art: () => (
      <div className="flex items-center gap-3">
        <Frame w={120} h={68} dashed>
          <span className="flex h-full w-[38px] items-center justify-center border-x-2 border-current bg-current/15">
            <User size={22} strokeWidth={2.25} />
          </span>
        </Frame>
        <ArrowRight size={20} strokeWidth={2.5} />
        <Frame w={40} h={70}>
          <User size={22} strokeWidth={2.25} />
        </Frame>
      </div>
    ),
  },
  "mimir-transcripts": {
    kind: "tools",
    line: "Find soundbites fast and share footage at full quality.",
    art: () => (
      <div className="flex items-center gap-3">
        <AudioLines size={48} strokeWidth={1.75} />
        <ArrowRight size={20} strokeWidth={2.5} />
        <Lines widths={[84, 64, 92, 48]} mark={2} />
      </div>
    ),
  },
  "using-the-hub": {
    kind: "workflow",
    line: "Tell it the story; it says where it posts and what to make.",
    art: () => (
      <div className="flex items-center gap-2">
        {[MessageCircleQuestion, ListChecks, CircleCheck].map((Icon, i) => (
          <div key={i} className="flex items-center gap-2">
            {i > 0 && <span className="h-0.5 w-5 rounded-full bg-current opacity-50" />}
            <span className="flex size-12 items-center justify-center rounded-full border-2 border-current">
              <Icon size={22} strokeWidth={2.25} />
            </span>
          </div>
        ))}
      </div>
    ),
  },
  "versioning-step-by-step": {
    kind: "workflow",
    line: "The route from aired package to posted versions.",
    art: () => (
      <div className="relative flex w-[230px] items-start justify-between">
        <span className="absolute top-[17px] right-4 left-4 h-0.5 bg-current opacity-50" />
        {(
          [
            [FileText, "WolfTech"],
            [Film, "Mimir"],
            [Scissors, "Cut"],
            [Send, "Post"],
          ] as const
        ).map(([Icon, label]) => (
          <span key={label} className="relative flex flex-col items-center gap-1.5">
            <span className="flex size-9 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-soft)]">
              <Icon size={17} strokeWidth={2.5} />
            </span>
            <Caption>{label}</Caption>
          </span>
        ))}
      </div>
    ),
  },
  "platform-best-practices": {
    kind: "platform",
    line: "What every platform rewards, and how to earn it.",
    art: () => (
      <div className="flex items-start gap-5">
        {(
          [
            [Eye, "Watched"],
            [Send, "Shared"],
            [Repeat, "Replayed"],
          ] as const
        ).map(([Icon, label]) => (
          <span key={label} className="flex flex-col items-center gap-1.5">
            <span className="flex size-14 items-center justify-center rounded-[10px] border-2 border-current">
              <Icon size={26} strokeWidth={2} />
            </span>
            <Caption>{label}</Caption>
          </span>
        ))}
      </div>
    ),
  },
  tools: {
    kind: "tools",
    line: "Which CBS tool to open for each versioning task.",
    art: () => (
      <div className="grid grid-cols-2 gap-1.5">
        {(
          [
            [FileText, "WolfTech"],
            [Film, "Mimir"],
            [Scissors, "Editor"],
            [Clapperboard, "Premiere"],
          ] as const
        ).map(([Icon, label]) => (
          <span key={label} className="flex h-9 w-[104px] items-center gap-1.5 rounded-[5px] border-2 border-current px-2">
            <Icon size={15} strokeWidth={2.5} />
            <Caption>{label}</Caption>
          </span>
        ))}
      </div>
    ),
  },
  "ai-prompt-templates": {
    kind: "writing",
    line: "Ready-to-paste prompts. AI drafts; you rewrite and approve.",
    art: () => (
      <div className="flex w-[200px] flex-col gap-2 rounded-[6px] border-2 border-current p-3">
        <span className="flex items-center gap-1.5">
          <Sparkles size={15} strokeWidth={2.5} />
          <Caption>Prompt</Caption>
        </span>
        <span className="flex items-center gap-2">
          <Lines widths={[70]} />
          <Tag>[CHECK]</Tag>
        </span>
        <Lines widths={[150, 110]} />
      </div>
    ),
  },
  "x-for-news": {
    kind: "platform",
    line: "What works on X for a station held to broadcast standards.",
    art: () => (
      <div className="flex items-center gap-3">
        <span className="flex size-16 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-soft)]">
          <Zap size={32} strokeWidth={2.25} />
        </span>
        <div className="flex flex-col items-start gap-1.5">
          <Tag>UPDATE</Tag>
          <Lines widths={[110, 80]} />
          <span className="flex items-center gap-1.5 opacity-80">
            <Users size={14} strokeWidth={2.5} />
            <Caption>Shares &amp; replies</Caption>
          </span>
        </div>
      </div>
    ),
  },
};

/* ---------- the card, and the panel the guide page reuses ---------- */

/** The poster's colors as CSS variables, for the card and its guide page. */
export function posterStyle(slug: string): CSSProperties {
  const kind = POSTERS[slug]?.kind;
  return {
    "--accent": kind ? `var(--poster-${kind})` : "var(--ink-2)",
    "--accent-soft": kind ? `var(--poster-${kind}-soft)` : "var(--surface-2)",
  } as CSSProperties;
}

/** The picture half of a poster: dotted color field, kind label, drawing. */
export function PosterPanel({ slug, index, className = "h-44", artClassName = "" }: { slug: string; index?: number; className?: string; artClassName?: string }) {
  const poster = POSTERS[slug];
  return (
    <div
      aria-hidden
      className={`relative flex items-center justify-center bg-[var(--accent-soft)] text-[var(--accent)] ${className}`}
      style={{ backgroundImage: "radial-gradient(currentColor 1px, transparent 1px)", backgroundSize: "14px 14px" }}
    >
      <div className="absolute inset-0 bg-[var(--accent-soft)] opacity-85" />
      {index !== undefined && <span className="absolute top-3 left-4 font-display text-sm font-bold">{String(index + 1).padStart(2, "0")}</span>}
      {poster && (
        <span className="absolute top-3 right-3 rounded-full border border-current px-2 py-0.5 text-[11px] leading-4 font-bold tracking-wide uppercase">
          {KIND_LABEL[poster.kind]}
        </span>
      )}
      <div className={`relative ${artClassName}`}>{poster ? poster.art() : <BookOpen size={56} strokeWidth={1.75} />}</div>
    </div>
  );
}

export function GuidePosterCard({ slug, title, summary, index }: { slug: string; title: string; summary: string; index: number }) {
  return (
    <Link
      href={`/guide/${slug}`}
      style={posterStyle(slug)}
      className="group flex h-full flex-col overflow-hidden rounded-3xl border border-line bg-surface transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-card"
    >
      <PosterPanel slug={slug} index={index} />
      <div className="flex flex-1 flex-col gap-3 border-t-4 border-[var(--accent)] px-5 pt-4 pb-5">
        <div className="flex flex-col gap-1">
          <h2 className="text-[1.375rem] leading-tight font-bold text-balance">{title}</h2>
          <p className="text-[15px] leading-snug text-ink-2 text-pretty">{POSTERS[slug]?.line ?? summary}</p>
        </div>
        <span className="mt-auto inline-flex items-center gap-1.5 pt-1 text-sm font-semibold text-[var(--accent)]">
          Open the guide
          <ArrowRight aria-hidden size={16} className="transition-transform duration-200 group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
  );
}
