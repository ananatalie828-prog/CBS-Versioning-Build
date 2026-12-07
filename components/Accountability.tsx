"use client";
import { ShieldCheck } from "lucide-react";
import {
  createContext,
  useContext,
  useId,
  useState,
  type ReactNode,
} from "react";

/**
 * The journalist's sign-off, asked for by Kari Patey (CBS, Nov 20 office hour):
 * a boldly shown line that CBS standards apply and the journalist stays in control,
 * ticked before any content leaves the hub (downloads in Edit, copy buttons on drafts).
 * Wording agreed with Ana, Dec 7. Change it here only.
 */
export const ACCOUNTABILITY_TEXT =
  "I've watched or read this version in full and I take responsibility for it. It meets CBS News standards: the facts, names and quotes match what I reported and I'll make the final edits and post it myself.";

type Gate = { accepted: boolean; setAccepted: (v: boolean) => void };
const AccountabilityContext = createContext<Gate | null>(null);

/** Wrap a screen whose content can be downloaded or copied. One tick covers the whole screen. */
export function AccountabilityProvider({ children }: { children: ReactNode }) {
  const [accepted, setAccepted] = useState(false);
  return (
    <AccountabilityContext.Provider value={{ accepted, setAccepted }}>
      {children}
    </AccountabilityContext.Provider>
  );
}

/** True once the journalist has ticked the box (or when there is no gate on this screen). */
export function useAccountable(): boolean {
  const gate = useContext(AccountabilityContext);
  return gate ? gate.accepted : true;
}

export function AccountabilityCheck({
  testId = "accountability",
}: {
  testId?: string;
}) {
  const gate = useContext(AccountabilityContext);
  const id = useId();
  if (!gate) return null;
  return (
    <section
      className="flex flex-col gap-2 rounded-2xl border-2 border-blue bg-blue-soft p-4"
      aria-labelledby={`${id}-h`}
      data-testid={testId}
    >
      <h3 id={`${id}-h`} className="flex items-center gap-2 font-bold text-ink">
        <ShieldCheck aria-hidden size={18} className="text-blue-ink" />{" "}
        You&apos;re the journalist on this story.
      </h3>
      <label className="flex items-start gap-3 text-sm text-ink">
        <input
          type="checkbox"
          checked={gate.accepted}
          onChange={(e) => gate.setAccepted(e.target.checked)}
          className="mt-0.5 size-5 shrink-0 accent-[var(--blue)]"
          data-testid={`${testId}-box`}
        />
        <span>{ACCOUNTABILITY_TEXT}</span>
      </label>
      <p className="text-xs text-ink-2">
        The hub&apos;s AI helps with the formatting. You make the editorial
        calls.
        {!gate.accepted && " Tick the box to download or copy."}
      </p>
    </section>
  );
}
