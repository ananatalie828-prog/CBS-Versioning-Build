"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { errorMessage } from "@/lib/messages";
import type { ActionResult } from "@/lib/types";
import type { ChatMessageVM, ChatView } from "@/lib/view-models";

type Ask = (question: string, history: { role: "user" | "assistant"; text: string }[]) => Promise<ActionResult<{ message: ChatMessageVM; remaining: number }>>;

/** The conversation lives only in this component; the server keeps none of it. */
export function ChatScreen({ view, onAsk }: { view: ChatView; onAsk: Ask }) {
  const [messages, setMessages] = useState<ChatMessageVM[]>([]);
  const [draft, setDraft] = useState("");
  const [remaining, setRemaining] = useState(Math.max(0, view.limit - view.usedToday));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const send = (question: string) => {
    const q = question.trim();
    if (!q || pending) return;
    const history = messages.map((m) => ({ role: m.role, text: m.text }));
    setMessages((m) => [...m, { role: "user", text: q, citedPage: null, declined: false }]);
    setDraft("");
    setError(null);
    start(async () => {
      const r = await onAsk(q, history);
      if (r.ok) {
        setMessages((m) => [...m, r.data.message]);
        setRemaining(r.data.remaining);
      } else {
        setError(errorMessage(r));
        if (r.error === "rate_limited") setRemaining(0);
      }
    });
  };

  if (!view.enabled) {
    return (
      <div className="flex flex-col gap-3">
        <h1 className="text-xl font-semibold">Ask</h1>
        <p data-testid="chat-disabled">
          The assistant isn&apos;t set up yet. Browse the <Link href="/guide">guide</Link> instead.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Ask</h1>
      <p className="text-sm">Answers come only from the guide, with the page they&apos;re from.</p>

      {messages.length === 0 && (
        <ul className="flex flex-col gap-2" data-testid="chat-examples">
          {view.examples.map((ex) => (
            <li key={ex}>
              <button type="button" className="min-h-11 rounded border px-3 text-left" onClick={() => send(ex)}>
                {ex}
              </button>
            </li>
          ))}
        </ul>
      )}

      <ol className="flex flex-col gap-3" data-testid="chat-log" aria-live="polite">
        {messages.map((m, i) => (
          <li key={i} data-role={m.role} data-declined={m.declined} className={m.role === "user" ? "self-end rounded border p-2" : "rounded border p-2"}>
            <p className="whitespace-pre-wrap">{m.text}</p>
            {m.citedPage && (
              <Link href={`/guide/${m.citedPage.slug}`} className="text-sm" data-testid="chat-citation">
                From: {m.citedPage.title}
              </Link>
            )}
          </li>
        ))}
        {pending && <li className="text-sm">Looking it up…</li>}
      </ol>

      {error && <p role="alert">{error}</p>}

      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          send(draft);
        }}
      >
        <label className="flex flex-col text-sm">
          Your question
          <textarea
            data-testid="chat-input"
            value={draft}
            maxLength={1000}
            rows={3}
            onChange={(e) => setDraft(e.target.value)}
            className="w-full min-w-0 rounded border px-2"
            disabled={remaining === 0}
          />
        </label>
        <p className="text-xs">Don&apos;t paste unaired story plans. {remaining} questions left today.</p>
        <button type="submit" data-testid="chat-send" disabled={!draft.trim() || pending || remaining === 0} className="min-h-11 rounded border px-3 disabled:opacity-50">
          Ask
        </button>
      </form>
    </div>
  );
}
