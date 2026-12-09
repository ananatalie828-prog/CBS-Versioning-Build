"use client";
import { ArrowUp, BookOpen } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { errorMessage } from "@/lib/messages";
import type { ActionResult } from "@/lib/types";
import type { ChatMessageVM, ChatView } from "@/lib/view-models";
import { EmptyState, Notice, PageHeader } from "./ui";

type Ask = (question: string, history: { role: "user" | "assistant"; text: string }[]) => Promise<ActionResult<{ message: ChatMessageVM; remaining: number }>>;

/** The server keeps none of the conversation; the open project keeps it on this device (`onMessages`). */
export function ChatScreen({ view, onAsk, initialMessages = [], onMessages }: { view: ChatView; onAsk: Ask; initialMessages?: ChatMessageVM[]; onMessages?: (m: ChatMessageVM[]) => void }) {
  const [messages, setMessagesState] = useState<ChatMessageVM[]>(initialMessages);
  const setMessages = (f: (m: ChatMessageVM[]) => ChatMessageVM[]) =>
    setMessagesState((m) => {
      const next = f(m);
      onMessages?.(next);
      return next;
    });
  const [draft, setDraft] = useState("");
  const [remaining, setRemaining] = useState(Math.max(0, view.limit - view.usedToday));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" }), [messages.length, pending]);

  const send = (question: string) => {
    const q = question.trim();
    if (!q || pending) return;
    const history = messages.map((m) => ({ role: m.role, text: m.text }));
    setMessages((m) => [...m, { role: "user", text: q, citedPage: null, declined: false }]);
    setDraft("");
    setError(null);
    start(async () => {
      const r = await onAsk(q, history).catch(() => ({ ok: false as const, error: "server_error" as const }));
      if (r.ok) {
        setMessages((m) => [...m, r.data.message]);
        setRemaining(r.data.remaining);
      } else {
        setError(errorMessage(r));
        if (r.error === "rate_limited") setRemaining(0);
      }
    });
  };

  const header = <PageHeader eyebrow="Chatbot" title="How do I…" subtitle="Step-by-step answers about AI tools and versioning, in plain language. Every answer names the guide page it came from." />;

  if (!view.enabled) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <div data-testid="chat-disabled">
          <EmptyState title="The assistant isn't set up yet">
            It turns on once the Parley API key is added. Meanwhile, browse the{" "}
            <Link href="/guide" className="font-semibold text-blue-ink underline">
              guides
            </Link>
            .
          </EmptyState>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {header}

      {messages.length === 0 && (
        <ul className="flex flex-col gap-2" data-testid="chat-examples">
          {view.examples.map((ex) => (
            <li key={ex}>
              <button type="button" className="flex min-h-12 w-full items-center rounded-2xl bg-surface px-4 py-2 text-left font-medium transition-colors duration-200 hover:bg-surface-2" onClick={() => send(ex)}>
                {ex}
              </button>
            </li>
          ))}
        </ul>
      )}

      <ol className="flex flex-col gap-3" data-testid="chat-log" aria-live="polite">
        {messages.map((m, i) =>
          m.role === "user" ? (
            <li key={i} data-role="user" className="max-w-[85%] self-end rounded-[1.25rem] rounded-br-md bg-blue px-4 py-2.5 text-white">
              <p className="whitespace-pre-wrap">{m.text}</p>
            </li>
          ) : (
            <li key={i} data-role="assistant" data-declined={m.declined} className="flex max-w-[92%] flex-col gap-2 self-start rounded-[1.25rem] rounded-bl-md bg-surface px-4 py-3">
              <p className="whitespace-pre-wrap">{m.text}</p>
              {m.citedPage && (
                <Link href={`/guide/${m.citedPage.slug}`} className="inline-flex min-h-9 items-center gap-1.5 self-start text-sm font-semibold text-blue-ink" data-testid="chat-citation">
                  <BookOpen aria-hidden size={14} />
                  Source: {m.citedPage.title}
                </Link>
              )}
            </li>
          ),
        )}
        {pending && (
          <li className="self-start rounded-[1.25rem] bg-surface px-4 py-3 text-sm text-ink-2" role="status">
            Looking it up…
          </li>
        )}
      </ol>
      <div ref={endRef} />

      {error && (
        <Notice tone="red" role="alert">
          {error}
        </Notice>
      )}

      <form
        className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] flex flex-col gap-1.5 lg:bottom-6"
        onSubmit={(e) => {
          e.preventDefault();
          send(draft);
        }}
      >
        <label htmlFor="chat-input" className="sr-only">
          Your question
        </label>
        <div className="flex items-end gap-2 rounded-[1.5rem] border border-line-strong bg-bg p-1.5 pl-4 shadow-card focus-within:border-blue">
          <textarea
            id="chat-input"
            data-testid="chat-input"
            value={draft}
            maxLength={1000}
            rows={1}
            placeholder="Ask how to do anything…"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(draft);
              }
            }}
            className="max-h-40 min-h-10 min-w-0 flex-1 resize-none bg-transparent py-2 text-base outline-none placeholder:text-ink-3 focus-visible:outline-none"
            disabled={remaining === 0}
          />
          <button
            type="submit"
            data-testid="chat-send"
            aria-label="Ask"
            disabled={!draft.trim() || pending || remaining === 0}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-blue text-white transition-colors duration-200 hover:bg-blue-ink disabled:bg-line-strong"
          >
            <ArrowUp aria-hidden size={20} strokeWidth={2.5} />
          </button>
        </div>
        <p className="px-4 text-xs text-ink-2">Don&apos;t paste unaired story plans. {remaining} AI requests left today.</p>
      </form>
    </div>
  );
}
