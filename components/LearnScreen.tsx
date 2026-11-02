"use client";
import { Check, Copy, PenLine } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { LearnView, LessonVM } from "@/lib/view-models";
import { btn, Kicker, PageHeader } from "./ui";

export function LearnScreen({ view }: { view: LearnView }) {
  const [current, setCurrent] = useState(0);
  const lesson = view.lessons[current]!;
  const total = view.lessons.length;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow="Lessons" title="Prompting Skills" subtitle="Short lessons that teach you to write prompts that get usable results the first time." />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
        <nav aria-label="Lessons" className="min-w-0 rounded-2xl border border-line p-3">
          <Kicker>Lessons</Kicker>
          <ol className="mt-2 flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
            {view.lessons.map((l, i) => {
              const done = i < current;
              const active = i === current;
              return (
                <li key={l.slug} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => setCurrent(i)}
                    aria-current={active ? "step" : undefined}
                    data-testid={`lesson-${l.slug}`}
                    className={`flex min-h-11 w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-sm transition-colors duration-200 ${
                      active ? "bg-blue-soft font-semibold text-ink" : "text-ink-2 hover:bg-surface"
                    }`}
                  >
                    <span
                      aria-hidden
                      className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${done ? "bg-blue text-white" : active ? "text-blue" : "text-ink-3"}`}
                    >
                      {done ? <Check size={14} strokeWidth={3} /> : i + 1}
                    </span>
                    <span className="whitespace-nowrap lg:whitespace-normal">{l.title}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <Lesson lesson={lesson} index={current} total={total} onNext={current < total - 1 ? () => setCurrent(current + 1) : undefined} />
      </div>
    </div>
  );
}

function ScoreBar({ score, tone }: { score: number; tone: "low" | "high" }) {
  return (
    <div className="flex items-center gap-3 text-sm text-ink-2">
      <span className="shrink-0">Prompt score</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={score} aria-label="Prompt score">
        <div className="h-full rounded-full" style={{ width: `${score}%`, background: tone === "low" ? "var(--score-low)" : "var(--score-high)" }} />
      </div>
      <span className="w-7 text-right font-bold tabular-nums" style={{ color: tone === "low" ? "var(--score-low)" : "var(--score-high)" }}>
        {score}
      </span>
    </div>
  );
}

function Lesson({ lesson, index, total, onNext }: { lesson: LessonVM; index: number; total: number; onNext?: () => void }) {
  const [copied, setCopied] = useState(false);
  const improvedText = lesson.improved.map((s) => s.text).join("");
  const tags = [...new Set(lesson.improved.flatMap((s) => (s.tag ? [s.tag] : [])))];
  return (
    <section aria-labelledby="lesson-title" className="flex min-w-0 flex-col gap-4" data-testid="lesson">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-ink-2">{lesson.module}</p>
          <h2 id="lesson-title" className="text-2xl font-bold tracking-tight">
            {lesson.title}
          </h2>
        </div>
        <div className="flex items-center gap-2 text-sm text-ink-2">
          Lesson {index + 1} of {total}
          <div className="h-1.5 w-24 overflow-hidden rounded-full bg-surface-2" aria-hidden>
            <div className="h-full rounded-full bg-blue" style={{ width: `${((index + 1) / total) * 100}%` }} />
          </div>
        </div>
      </div>
      <p className="text-ink-2">{lesson.why}</p>

      <div className="flex flex-col gap-2 rounded-2xl border border-line p-4">
        <Kicker>Your prompt</Kicker>
        <p className="text-lg text-ink-2">{lesson.weakPrompt}</p>
        <ScoreBar score={lesson.weakScore} tone="low" />
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-bg p-4 shadow-card">
        <Kicker tone="blue">Improved prompt</Kicker>
        <p className="text-lg leading-relaxed">
          {lesson.improved.map((s, i) =>
            s.tag ? (
              <mark key={i} className="rounded bg-blue-soft px-0.5 text-blue-ink" title={s.tag}>
                {s.text}
              </mark>
            ) : (
              <span key={i}>{s.text}</span>
            ),
          )}
        </p>
        <ul className="flex flex-wrap gap-1.5" aria-label="What changed">
          {tags.map((t) => (
            <li key={t} className="rounded-full bg-surface-2 px-3 py-1 text-sm">
              {t}
            </li>
          ))}
        </ul>
        <ScoreBar score={lesson.improvedScore} tone="high" />
      </div>

      <ul className="flex flex-col gap-1.5 text-sm">
        {lesson.tips.map((t) => (
          <li key={t} className="flex gap-2">
            <Check aria-hidden size={16} className="mt-0.5 shrink-0 text-green" />
            {t}
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap gap-2">
        <Link href="/write" className={`${btn.base} ${btn.primary}`}>
          <PenLine aria-hidden size={18} /> Try it in Write
        </Link>
        <button
          type="button"
          className={`${btn.base} ${btn.secondary}`}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(improvedText);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            } catch {
              /* clipboard blocked */
            }
          }}
        >
          {copied ? <Check aria-hidden size={18} /> : <Copy aria-hidden size={18} />}
          <span aria-live="polite">{copied ? "Copied" : "Copy prompt"}</span>
        </button>
        {onNext && (
          <button type="button" onClick={onNext} className={`${btn.base} ${btn.ghost}`}>
            Next lesson →
          </button>
        )}
      </div>
    </section>
  );
}
