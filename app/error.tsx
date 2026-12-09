"use client";
import { useEffect } from "react";

/** Anything a page didn't catch: say so plainly and offer a way on, instead of a blank error page. Work in this browser is kept. */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <div className="flex flex-col items-start gap-3 py-10" role="alert">
      <h1 className="text-2xl font-bold">This page hit a problem</h1>
      <p className="text-ink-2">Your projects and drafts are saved in this browser, so nothing is lost. If the Hub was just updated, reloading fixes it.</p>
      <div className="flex gap-2">
        <button type="button" onClick={() => reset()} className="min-h-11 rounded bg-ink px-4 font-semibold text-bg">
          Try again
        </button>
        <button type="button" onClick={() => window.location.reload()} className="min-h-11 rounded border border-line px-4 font-semibold">
          Reload
        </button>
      </div>
    </div>
  );
}
