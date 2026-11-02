"use client";
import { useState, useTransition } from "react";
import { errorMessage } from "@/lib/messages";
import type { ActionResult } from "@/lib/types";
import type { ProfileView } from "@/lib/view-models";
import { btn, field, Notice, PageHeader } from "./ui";

export function ProfileScreen({
  view,
  onSave,
  onSignOut,
}: {
  view: ProfileView;
  onSave: (name: string, beats: string[]) => Promise<ActionResult>;
  onSignOut: () => Promise<void>;
}) {
  const [name, setName] = useState(view.name);
  const [beats, setBeats] = useState<string[]>(view.beats);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const toggle = (b: string) => setBeats((all) => (all.includes(b) ? all.filter((x) => x !== b) : [...all, b]));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Profile" subtitle={view.email} />
      <label className="flex flex-col gap-1 text-sm font-medium">
        Name
        <input data-testid="profile-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className={field} />
      </label>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-2 text-sm font-medium">Your beats <span className="font-normal text-ink-2">(used to suggest stories)</span></legend>
        <div className="grid grid-cols-2 gap-2">
          {view.allBeats.map((b) => (
            <label key={b} className="flex min-h-11 items-center gap-2.5 rounded-xl bg-surface px-3 capitalize has-[:checked]:bg-blue-soft has-[:checked]:font-semibold has-[:checked]:text-blue-ink">
              <input type="checkbox" className="size-4 accent-[var(--blue)]" checked={beats.includes(b)} onChange={() => toggle(b)} data-testid={`beat-${b}`} />
              {b}
            </label>
          ))}
        </div>
      </fieldset>
      <button
        type="button"
        data-testid="profile-save"
        disabled={pending}
        className={`${btn.base} ${btn.primary}`}
        onClick={() =>
          start(async () => {
            const r = await onSave(name, beats);
            setMessage(r.ok ? "Saved." : errorMessage(r));
          })
        }
      >
        Save
      </button>
      {message && <Notice role="status">{message}</Notice>}
      <form action={onSignOut}>
        <button type="submit" data-testid="sign-out" className={`${btn.base} ${btn.secondary} w-full`}>
          Sign out
        </button>
      </form>
    </div>
  );
}
