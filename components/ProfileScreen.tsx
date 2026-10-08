"use client";
import { useState, useTransition } from "react";
import { errorMessage } from "@/lib/messages";
import type { ActionResult } from "@/lib/types";
import type { ProfileView } from "@/lib/view-models";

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
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Profile</h1>
      <p className="text-sm">{view.email}</p>
      <label className="flex flex-col text-sm">
        Name
        <input data-testid="profile-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className="min-h-11 w-full min-w-0 rounded border px-2" />
      </label>
      <fieldset className="flex flex-col gap-1">
        <legend className="text-sm">Your beats (used to suggest stories)</legend>
        <div className="grid grid-cols-2 gap-1">
          {view.allBeats.map((b) => (
            <label key={b} className="flex min-h-11 items-center gap-2">
              <input type="checkbox" checked={beats.includes(b)} onChange={() => toggle(b)} data-testid={`beat-${b}`} />
              {b}
            </label>
          ))}
        </div>
      </fieldset>
      <button
        type="button"
        data-testid="profile-save"
        disabled={pending}
        className="min-h-11 rounded border px-3 disabled:opacity-50"
        onClick={() =>
          start(async () => {
            const r = await onSave(name, beats);
            setMessage(r.ok ? "Saved." : errorMessage(r));
          })
        }
      >
        Save
      </button>
      {message && <p role="status">{message}</p>}
      <form action={onSignOut}>
        <button type="submit" data-testid="sign-out" className="min-h-11 rounded border px-3">
          Sign out
        </button>
      </form>
    </div>
  );
}
