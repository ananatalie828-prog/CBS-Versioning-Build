"use client";
import { Clapperboard, LoaderCircle, X } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { errorMessage } from "@/lib/messages";
import type { ActionResult } from "@/lib/types";
import { btn, field } from "./ui";

const MAX = 1000;

/** "Notify social team to check b-roll": an MSJ flags footage worth its own post. */
export function BrollButton({ storyId, storyTitle, onSend }: { storyId: string; storyTitle: string; onSend: (storyId: string, message: string) => Promise<ActionResult> }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [pending, start] = useTransition();
  const close = () => ref.current?.close();

  return (
    <>
      <button
        type="button"
        data-testid="broll-open"
        onClick={() => {
          setSent(false);
          setError(null);
          ref.current?.showModal();
        }}
        className={`${btn.base} ${btn.secondary} w-full justify-center`}
      >
        <Clapperboard aria-hidden size={18} />
        Notify social team to check b-roll for additional content
      </button>
      {sent && (
        <p role="status" className="text-center text-sm font-semibold text-green">
          Sent. The social team will see it on their page.
        </p>
      )}

      <dialog ref={ref} aria-labelledby="broll-title" className="sheet m-auto w-[min(32rem,calc(100vw-2rem))] rounded-3xl bg-bg p-0 text-ink shadow-card">
        <form
          className="flex flex-col gap-4 p-5"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            start(async () => {
              const r = await onSend(storyId, message);
              if (!r.ok) return setError(errorMessage(r));
              setMessage("");
              setSent(true);
              close();
            });
          }}
        >
          <div className="flex items-start gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <h2 id="broll-title" className="text-lg font-semibold tracking-tight">
                Check my b-roll
              </h2>
              <p className="text-sm text-ink-2">
                Story: <span className="font-semibold text-ink">{storyTitle}</span>
              </p>
            </div>
            <button type="button" aria-label="Close" onClick={close} className="-m-1 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink-3 hover:bg-surface">
              <X aria-hidden size={18} />
            </button>
          </div>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            What&apos;s in the b-roll that could work on social?
            <textarea
              data-testid="broll-message"
              required
              rows={5}
              maxLength={MAX}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="e.g. Drone pass over the beach at 0:45, kids reacting at 2:10. Mimir clip SEAWEED_RAW_02."
              className={`${field} py-2`}
            />
            <span className="text-xs font-normal text-ink-3">Say what it shows, roughly where (timecode), and where to find it in Mimir.</span>
          </label>
          {error && (
            <p role="alert" className="text-sm text-red">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={close} className={`${btn.base} ${btn.ghost}`}>
              Cancel
            </button>
            <button type="submit" data-testid="broll-send" disabled={pending || !message.trim()} className={`${btn.base} ${btn.primary}`}>
              {pending && <LoaderCircle aria-hidden size={16} className="animate-spin" />}
              Send to social team
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
