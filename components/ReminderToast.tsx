"use client";
import { Video, X } from "lucide-react";
import { useEffect, useState } from "react";

const KEY = (id: string) => `msjhub:reminder:${id}`;

/**
 * Pops up on an assigned story: "record a vertical shot". "Got it" hides it for
 * this story for good; the X hides it until the page is opened again.
 */
export function ReminderToast({ storyId, title, body }: { storyId: string; title: string; body: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(KEY(storyId)) === "1";
    } catch {
      /* storage blocked: show it */
    }
    if (dismissed) return;
    const t = setTimeout(() => setShow(true), 350);
    return () => clearTimeout(t);
  }, [storyId]);
  if (!show) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="reminder-toast"
      className="toast-in fixed inset-x-3 top-[calc(env(safe-area-inset-top)+0.75rem)] z-40 mx-auto flex max-w-md items-start gap-3 rounded-2xl border border-line bg-bg p-4 shadow-card lg:left-auto lg:right-6 lg:mx-0"
    >
      <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-red-soft text-red">
        <Video aria-hidden size={20} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="font-semibold">{title}</p>
        <p className="text-sm text-ink-2">{body}</p>
        <button
          type="button"
          onClick={() => {
            try {
              localStorage.setItem(KEY(storyId), "1");
            } catch {
              /* ignore */
            }
            setShow(false);
          }}
          className="inline-flex min-h-10 items-center self-start rounded-full bg-blue px-4 text-sm font-semibold text-white transition-colors duration-200 hover:bg-blue-ink"
        >
          Got it
        </button>
      </div>
      <button type="button" aria-label="Dismiss for now" onClick={() => setShow(false)} className="-m-1 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink-3 hover:bg-surface">
        <X aria-hidden size={18} />
      </button>
    </div>
  );
}
