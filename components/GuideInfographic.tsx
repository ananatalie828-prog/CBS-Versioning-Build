import {
  Ban,
  BookOpen,
  CalendarCheck,
  CircleCheck,
  ClipboardList,
  Crop,
  Eye,
  FileText,
  Film,
  Flag,
  Hash,
  LayoutGrid,
  Lightbulb,
  ListChecks,
  type LucideIcon,
  MessageSquareQuote,
  PenLine,
  Repeat,
  Scissors,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Timer,
  Tv,
  Type,
  Upload,
  Users,
  Video,
  Zap,
} from "lucide-react";
import type { ComponentProps, CSSProperties } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

/*
 * A guide page drawn as an infographic. The Markdown in content/guide stays
 * plain (the chatbot reads it too); this only changes how it's laid out:
 *   ## section   -> a numbered panel with an icon ("Never"/"not" ones in the rules color)
 *   - point      -> a tile with an icon; a **bold** opening phrase becomes its headline
 *   1. step      -> a numbered step on a line
 *   table        -> one card per row, each cell labelled with its column
 *   ```prompt``` -> a boxed block that wraps instead of scrolling
 * Icons are picked from the words, so new guides get them too.
 */

/* ---------- icons, picked from the words ---------- */

const ICONS = {
  Ban,
  BookOpen,
  CalendarCheck,
  CircleCheck,
  ClipboardList,
  Crop,
  Eye,
  FileText,
  Film,
  Flag,
  Hash,
  LayoutGrid,
  Lightbulb,
  ListChecks,
  MessageSquareQuote,
  PenLine,
  Repeat,
  Scissors,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Timer,
  Tv,
  Type,
  Upload,
  Users,
  Video,
  Zap,
} satisfies Record<string, LucideIcon>;
type IconName = keyof typeof ICONS;

const POINT_ICONS: [RegExp, IconName][] = [
  [/two-shot/i, "Users"],
  [/funny|surprising|extras/i, "Lightbulb"],
  [/social team|slack/i, "Send"],
  [/wolftech|assignment|source notes/i, "FileText"],
  [/\bthe hub\b|in the hub/i, "LayoutGrid"],
  [/b-roll|reframe|\bcrop|center/i, "Crop"],
  [/broadcast|\btv\b/i, "Tv"],
  [/vertical|9:16|phone|selfie/i, "Smartphone"],
    [/upload|mimir/i, "Upload"],
  [/quote|soundbite|\bbites?\b/i, "MessageSquareQuote"],
  [/\bai\b|prompt/i, "Sparkles"],
  [/names?|numbers?|dates?|titles/i, "Hash"],
  [/tone|serious|sensitive|crime|court|confidential|minors|victim/i, "ShieldCheck"],
  [/script|write|rewrite|draft/i, "PenLine"],
  [/tell |share|send/i, "Send"],
  [/hook|first \d|seconds?|minutes?|length/i, "Timer"],
  [/caption|on-screen text|\btext\b/i, "Type"],
  [/watch|views?/i, "Eye"],
  [/replay|loop/i, "Repeat"],
  [/search|find/i, "Search"],
  [/cut|trim|edit/i, "Scissors"],
  [/footage|clip|video/i, "Film"],
  [/breaking/i, "Zap"],
  [/flag/i, "Flag"],
];

const SECTION_ICONS: [RegExp, IconName][] = [
  [/never|not |don't|avoid|leave out/i, "Ban"],
  [/before|leave|prep/i, "ClipboardList"],
  [/shoot|field/i, "Video"],
  [/after air|post|share/i, "Send"],
  [/check/i, "ListChecks"],
  [/edit|cut/i, "Scissors"],
  [/hook|first/i, "Timer"],
  [/\bai\b|prompt|template/i, "Sparkles"],
  [/rule|guardrail|sensitive|keeps/i, "ShieldCheck"],
  [/platform|which|where|glance|routing/i, "LayoutGrid"],
  [/step|route|start|how/i, "ListChecks"],
  [/transcript|soundbite|find/i, "Search"],
  [/when|deadline|date/i, "CalendarCheck"],
];

function pick(list: [RegExp, IconName][], words: string, fallback: IconName): IconName {
  return list.find(([re]) => re.test(words))?.[1] ?? fallback;
}

/** A point's icon: from its headline when that says enough, else from all its words. */
function pointIcon(lead: string | undefined, words: string): IconName {
  return (lead && POINT_ICONS.find(([re]) => re.test(lead))?.[1]) || pick(POINT_ICONS, words, "CircleCheck");
}

const DONT = /\b(never|not|don't|avoid|leave out)\b/i;

/* ---------- reshaping the Markdown tree ---------- */

interface MdNode {
  type: string;
  value?: string;
  depth?: number;
  ordered?: boolean;
  start?: number | null;
  children?: MdNode[];
  data?: { hName?: string; hProperties?: Record<string, unknown> };
}

const textOf = (n: MdNode): string => n.value ?? (n.children ?? []).map(textOf).join("");

function set(n: MdNode, className: string, extra: Record<string, unknown> = {}) {
  n.data = {
    ...n.data,
    hProperties: { ...n.data?.hProperties, className, ...extra },
  };
  return n;
}

function el(hName: string, className: string, children: MdNode[], extra: Record<string, unknown> = {}): MdNode {
  return {
    type: "infographic",
    data: { hName, hProperties: { className, ...extra } },
    children,
  };
}

/**
 * A point's headline: the bold phrase that opens it. "**Wallpaper B-roll:**
 * keep…" shows "Wallpaper B-roll" big and "Keep…" under it. Bold words later
 * in a point stay where they are, highlighted.
 */
function takeLead(item: MdNode): string | undefined {
  const p = item.children?.[0];
  if (p?.type !== "paragraph" || !p.children?.length) return undefined;
  const kids = p.children;
  if (kids[0].type === "strong") {
    const lead = textOf(kids[0])
      .replace(/[.:,]\s*$/, "")
      .trim();
    kids.shift();
    const next = kids[0];
    if (next?.type === "text" && next.value !== undefined) {
      next.value = next.value.replace(/^[\s.:,—–-]+/, "");
      next.value = next.value.charAt(0).toUpperCase() + next.value.slice(1);
      if (!next.value) kids.shift();
    }
    if (!kids.length) item.children!.shift();
    return lead;
  }
  return undefined;
}

function styleList(list: MdNode, dont: boolean) {
  const items = list.children ?? [];
  if (list.ordered) {
    set(list, "flex flex-col");
    items.forEach((item, i) => {
      const words = textOf(item);
      const lead = takeLead(item);
      set(item, "", { "data-step": (list.start ?? 1) + i, "data-lead": lead, "data-icon": pointIcon(lead, words) });
      nestLists(item);
    });
  } else {
    set(list, "grid gap-3 sm:grid-cols-2");
    for (const item of items) {
      const words = textOf(item);
      const lead = takeLead(item);
      set(item, "", { "data-tile": "1", "data-dont": dont ? "1" : undefined, "data-lead": lead, "data-icon": dont ? "Ban" : pointIcon(lead, words) });
      nestLists(item);
    }
  }
}

/** Lists inside a point stay a plain, small list. */
function nestLists(item: MdNode) {
  for (const child of item.children ?? []) {
    if (child.type === "list") set(child, `mt-2 flex flex-col gap-1 pl-5 ${child.ordered ? "list-decimal" : "list-disc"}`);
  }
}

function tableToCards(table: MdNode): MdNode {
  const [head, ...rows] = table.children ?? [];
  const labels = (head?.children ?? []).map(textOf);
  return el(
    "div",
    "grid gap-3 sm:grid-cols-2",
    rows.map((row) => {
      const [first, ...cells] = row.children ?? [];
      const pairs = cells
        .map((cell, i) => ({ cell, label: labels[i + 1] }))
        .filter(({ cell }) => textOf(cell).trim())
        .map(({ cell, label }) =>
          el("div", "flex flex-col gap-0.5", [
            el("dt", "text-[11px] font-bold tracking-wide text-[var(--accent)] uppercase", [{ type: "text", value: label ?? "" }]),
            el("dd", "text-[15px] leading-snug", cell.children ?? []),
          ]),
        );
      return el("div", "flex flex-col gap-3 rounded-2xl border border-line bg-bg p-4", [
        el("p", "font-display text-lg leading-snug font-bold", first?.children ?? []),
        el("dl", "flex flex-col gap-2.5", pairs),
      ]);
    }),
  );
}

function styleBlock(block: MdNode, dont: boolean): MdNode {
  switch (block.type) {
    case "list":
      styleList(block, dont);
      return block;
    case "table":
      return tableToCards(block);
    case "code":
      // The class lands on the <code>; the box is drawn by the pre component below.
      return set(block, "block font-mono text-[13px] leading-relaxed whitespace-pre-wrap");
    case "heading":
      return set(block, "pt-1 text-lg font-bold");
    case "blockquote":
      return set(block, "border-l-4 border-[var(--accent)] pl-4 text-ink-2");
    case "paragraph": {
      const kids = block.children ?? [];
      if (kids.length === 1 && kids[0].type === "strong") return set(block, "pt-1 font-display text-lg font-bold");
      if (kids[0]?.type === "strong") return set(block, "rounded-2xl border border-line bg-bg p-4 text-[15px] leading-relaxed");
      return set(block, "text-[15px] leading-relaxed text-pretty");
    }
    default:
      return block;
  }
}

/** Splits a guide into its summary and its sections, without the title. */
export function guideParts(markdown: string) {
  const blocks = markdown.split(/\n\s*\n/).map((b) => b.trim());
  const summary = blocks.find((b) => b && !b.startsWith("#")) ?? "";
  const sections = [...markdown.matchAll(/^##\s+(.+)$/gm)].map((m) => ({
    title: m[1].trim(),
    icon: pick(SECTION_ICONS, m[1], "BookOpen"),
    dont: DONT.test(m[1]),
  }));
  return { summary, sections };
}

function remarkInfographic() {
  return (tree: MdNode) => {
    const kids = tree.children ?? [];
    let i = 0;
    if (kids[i]?.type === "heading" && kids[i].depth === 1) i++;
    if (kids[i]?.type === "paragraph") i++;
    const out: MdNode[] = [];
    let section: MdNode | null = null;
    let dont = false;
    let n = 0; // every section, for its link
    let part = 0; // the "Part 1, 2…" count, which skips the "Don't" ones
    for (; i < kids.length; i++) {
      const k = kids[i];
      if (k.type === "heading" && k.depth === 2) {
        n++;
        const title = textOf(k);
        dont = DONT.test(title);
        if (!dont) part++;
        set(k, "", {
          "data-n": part,
          "data-icon": pick(SECTION_ICONS, title, "BookOpen"),
          "data-dont": dont ? "1" : undefined,
        });
        section = el("section", "flex scroll-mt-6 flex-col gap-4 rounded-3xl border border-line bg-surface p-4 sm:p-6", [k], {
          id: `part-${n}`,
          "data-dont": dont ? "1" : undefined,
        });
        out.push(section);
        continue;
      }
      const styled = styleBlock(k, dont);
      (section ? section.children! : out).push(styled);
    }
    tree.children = out;
  };
}

/* ---------- drawing the pieces ---------- */

const DONT_STYLE = {
  "--accent": "var(--poster-rules)",
  "--accent-soft": "var(--poster-rules-soft)",
} as CSSProperties;

type Extra = Record<string, unknown>;
const attr = (p: object, key: string) => (p as Extra)[key] as string | undefined;

function Icon({ name, size = 20, className }: { name?: string; size?: number; className?: string }) {
  const I = (name && ICONS[name as IconName]) || CircleCheck;
  return <I aria-hidden size={size} strokeWidth={2.25} className={className} />;
}

const components: Components = {
  section: ({ node: _node, children, ...p }: ComponentProps<"section"> & { node?: unknown }) => (
    <section {...p} style={attr(p, "data-dont") ? DONT_STYLE : undefined}>
      {children}
    </section>
  ),
  h2: ({ node: _node, children, ...p }: ComponentProps<"h2"> & { node?: unknown }) => {
    const n = Number(attr(p, "data-n"));
    return (
      <h2 className="flex items-center gap-3">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent)] text-[var(--accent-soft)]">
          <Icon name={attr(p, "data-icon")} size={24} />
        </span>
        <span className="flex min-w-0 flex-col">
          <span aria-hidden className="font-sans text-xs font-bold tracking-wide text-[var(--accent)] uppercase">{attr(p, "data-dont") ? "Don't" : `Part ${n}`}</span>
          <span className="text-xl leading-tight font-bold text-balance sm:text-2xl">{children}</span>
        </span>
      </h2>
    );
  },
  li: ({ node: _node, children, ...p }: ComponentProps<"li"> & { node?: unknown }) => {
    const lead = attr(p, "data-lead");
    const step = attr(p, "data-step");
    if (step) {
      return (
        <li className="group/step relative flex gap-4 pb-5 last:pb-0">
          <span aria-hidden className="absolute top-11 bottom-1 left-[19px] w-0.5 rounded-full bg-[var(--accent)] opacity-30 group-last/step:hidden" />
          <span className="relative flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] font-display text-lg font-bold text-[var(--accent-soft)]">
            {step}
          </span>
          <div className="flex min-w-0 flex-col gap-1 pt-1.5">
            {lead && <p className="font-display text-lg leading-snug font-bold">{lead}</p>}
            <div className="text-[15px] leading-relaxed text-ink-2">{children}</div>
          </div>
        </li>
      );
    }
    if (attr(p, "data-tile")) {
      return (
        // Icon and headline side by side, the sentence under both, so it keeps its width on a phone.
        <li className="grid grid-cols-[auto_minmax(0,1fr)] content-start items-center gap-x-3 gap-y-2 rounded-2xl border border-line bg-bg p-4">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <Icon name={attr(p, "data-icon")} />
          </span>
          {lead && <p className="font-display text-lg leading-snug font-bold text-pretty">{lead}</p>}
          <div className={`text-[15px] leading-relaxed text-ink-2 text-pretty ${lead ? "col-span-2" : ""}`}>{children}</div>
        </li>
      );
    }
    return <li {...p}>{children}</li>;
  },
  pre: ({ children }) => <pre className="overflow-hidden rounded-2xl border border-line bg-bg p-4">{children}</pre>,
  strong: ({ children }) => <strong className="font-bold text-[var(--accent)]">{children}</strong>,
  a: ({ node: _node, ...p }) => <a {...p} className="font-semibold text-[var(--accent)] underline underline-offset-2" />,
};

export function GuideInfographic({ markdown }: { markdown: string }) {
  const { sections } = guideParts(markdown);
  return (
    <div className="flex flex-col gap-4">
      {sections.length > 1 && (
        <nav aria-label="In this guide" className="flex flex-col gap-2">
          <p className="text-xs font-bold tracking-wide text-ink-2 uppercase">In this guide</p>
          <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {sections.map((s, i) => (
              <li key={s.title}>
                <a
                  href={`#part-${i + 1}`}
                  style={s.dont ? DONT_STYLE : undefined}
                  className="flex h-full min-h-14 items-center gap-2.5 rounded-2xl border border-line bg-surface px-3 py-2 transition-colors duration-200 hover:bg-surface-2"
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                    <Icon name={s.icon} size={16} />
                  </span>
                  <span className="text-sm leading-tight font-semibold">{s.title}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>
      )}
      <ReactMarkdown remarkPlugins={[remarkGfm, remarkInfographic as never]} components={components}>
        {markdown}
      </ReactMarkdown>
    </div>
  );
}
