"use client";
import { LoaderCircle, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { errorMessage } from "@/lib/messages";
import type { ActionResult, Tone } from "@/lib/types";
import type { RemovedStoryVM, RosterMsjVM, StoryListItemVM, WriteInInput } from "@/lib/view-models";
import { StoryRow } from "./StoryRow";
import { Avatar, btn, field } from "./ui";

export interface EditorialActions {
  addWriteIn: (input: WriteInInput) => Promise<ActionResult<{ storyId: string }>>;
  removeWriteIn: (storyId: string) => Promise<ActionResult>;
  restoreWriteIn: (storyId: string) => Promise<ActionResult>;
}

const NO_PROGRESS: StoryListItemVM["progress"] = { done: 0, total: 0, platforms: [] };

/**
 * The social team types in a story from the editorial meeting by answering a
 * few questions. A preview shows the bubble everyone will see on Today.
 */
export function AddEditorialStory({ roster, full, max, onAdd }: { roster: RosterMsjVM[]; full: boolean; max: number; onAdd: EditorialActions["addWriteIn"] }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [tone, setTone] = useState<Tone | null>(null);
  const [angle, setAngle] = useState("");
  const [url, setUrl] = useState("");
  const [msjId, setMsjId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const titleRef = useRef<HTMLInputElement>(null);

  if (full) return <p className="text-sm text-ink-2">Today&apos;s list is full ({max} stories). Delete one to add another.</p>;

  if (!open)
    return (
      <button
        type="button"
        data-testid="add-story-open"
        onClick={() => {
          setOpen(true);
          setAdded(null);
        }}
        className={`${btn.base} ${btn.primary} self-start`}
      >
        <Plus aria-hidden size={18} />
        Add a story from the meeting
      </button>
    );

  const msj = roster.find((m) => m.id === msjId);
  const preview: StoryListItemVM = {
    storyId: "preview",
    title: title.trim() || "Your story's headline shows here",
    url: null,
    origin: "editorial",
    rank: null,
    angle: angle.trim() || null,
    tone,
    concurrents: null,
    assignee: msj ? { id: msj.id, name: msj.name } : null,
    pickupId: null,
    status: msj ? "picked_up" : "open",
    isMine: false,
    progress: NO_PROGRESS,
  };
  const reset = () => {
    setTitle("");
    setTone(null);
    setAngle("");
    setUrl("");
    setMsjId(null);
  };

  return (
    <form
      data-testid="add-story-form"
      className="flex flex-col gap-5 rounded-2xl border border-line p-4 sm:p-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim() || !tone || pending) return;
        setError(null);
        start(async () => {
          const r = await onAdd({ title, url, angle, tone, msjId });
          if (!r.ok) return setError(errorMessage(r));
          setAdded(title.trim());
          reset();
          titleRef.current?.focus();
        });
      }}
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-semibold">New story from the editorial meeting</h3>
        <button
          type="button"
          onClick={() => {
            reset();
            setError(null);
            setOpen(false);
          }}
          className="min-h-9 text-sm font-semibold text-ink-2 hover:text-ink"
        >
          {added ? "Done" : "Cancel"}
        </button>
      </div>

      {added && (
        <p role="status" data-testid="add-story-added" className="rounded-xl bg-green-soft px-3.5 py-2.5 text-sm text-green">
          Added &ldquo;{added}&rdquo; to today&apos;s list. Add another, or tap Done.
        </p>
      )}

      <Question n={1} label="What's the story?" htmlFor="story-title">
        <input
          ref={titleRef}
          id="story-title"
          data-testid="add-story-title"
          autoFocus
          required
          maxLength={300}
          autoComplete="off"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Neighbors push back on a proposed cell tower"
          className={field}
        />
      </Question>

      <Question n={2} label="Is it light or serious?" hint="Decides which accounts it posts to.">
        <div role="radiogroup" aria-label="Tone" className="flex gap-2">
          {(["light", "serious"] as Tone[]).map((t) => (
            <Choice key={t} on={tone === t} onClick={() => setTone(t)} testId={`add-story-tone-${t}`} role="radio">
              {t === "light" ? "Light" : "Serious"}
            </Choice>
          ))}
        </div>
      </Question>

      <Question n={3} label="What should the MSJ go after?" hint="Optional. The angle, a shot, a question to ask." htmlFor="story-angle">
        <input
          id="story-angle"
          data-testid="add-story-angle"
          maxLength={500}
          value={angle}
          onChange={(e) => setAngle(e.target.value)}
          placeholder="e.g. Explain the vote in 30 seconds: who decides and when"
          className={field}
        />
      </Question>

      <Question n={4} label="Who's on it?" hint="Optional. You can also drag an MSJ onto it later.">
        <div role="radiogroup" aria-label="MSJ" className="flex flex-wrap gap-2">
          <Choice on={msjId === null} onClick={() => setMsjId(null)} role="radio">
            Decide later
          </Choice>
          {roster.map((m) => {
            const isFull = m.load >= m.max;
            return (
              <Choice key={m.id} on={msjId === m.id} disabled={isFull} onClick={() => setMsjId(m.id)} role="radio" testId={`add-story-msj-${m.id}`}>
                <Avatar name={m.name} size={22} />
                {m.name.split(" ")[0]}
                <span className="text-xs font-normal tabular-nums opacity-80">
                  {m.load}/{m.max}
                </span>
              </Choice>
            );
          })}
        </div>
      </Question>

      <Question n={5} label="Link to the web story" hint="Optional." htmlFor="story-url">
        <input id="story-url" type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" className={field} />
      </Question>

      <div className="flex flex-col gap-2">
        <p className="text-xs font-bold tracking-[0.08em] text-ink-3 uppercase">What everyone will see</p>
        <StoryRow story={preview} preview />
      </div>

      {error && (
        <p role="alert" className="text-sm text-red">
          {error}
        </p>
      )}
      <button type="submit" data-testid="add-story-submit" disabled={pending || !title.trim() || !tone} className={`${btn.base} ${btn.primary} self-start`}>
        {pending ? <LoaderCircle aria-hidden size={18} className="animate-spin" /> : <Plus aria-hidden size={18} />}
        Add to today&apos;s list
      </button>
      {(!title.trim() || !tone) && <p className="-mt-3 text-xs text-ink-3">Answer questions 1 and 2 to add it.</p>}
    </form>
  );
}

function Question({ n, label, hint, htmlFor, children }: { n: number; label: string; hint?: string; htmlFor?: string; children: React.ReactNode }) {
  const Label = htmlFor ? "label" : "p";
  return (
    <div className="flex flex-col gap-2">
      <div>
        <Label htmlFor={htmlFor} className="flex items-baseline gap-2 font-semibold">
          <span className="text-sm text-ink-3 tabular-nums">{n}</span>
          {label}
        </Label>
        {hint && <p className="pl-5 text-sm text-ink-2">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function Choice({ on, disabled, onClick, testId, role, children }: { on: boolean; disabled?: boolean; onClick: () => void; testId?: string; role?: "radio"; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={role ? on : undefined}
      disabled={disabled}
      data-testid={testId}
      onClick={onClick}
      className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-40 ${
        on ? "border-blue bg-blue-soft text-blue-ink" : "border-line-strong bg-bg text-ink hover:border-blue"
      }`}
    >
      {children}
    </button>
  );
}

/** Trash button on an editorial story. Deleting is undoable, so there's no confirm. */
export function DeleteStoryButton({ story, onRemove, onError }: { story: { storyId: string; title: string }; onRemove: EditorialActions["removeWriteIn"]; onError?: (msg: string) => void }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      data-testid="delete-story"
      aria-label={`Delete ${story.title}`}
      title="Delete (you can recover it below)"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await onRemove(story.storyId);
          if (!r.ok) onError?.(errorMessage(r));
        })
      }
      className="inline-flex size-11 items-center justify-center rounded-full text-ink-3 transition-colors duration-200 hover:bg-bg hover:text-red disabled:opacity-50"
    >
      {pending ? <LoaderCircle aria-hidden size={16} className="animate-spin" /> : <Trash2 aria-hidden size={16} />}
    </button>
  );
}

/** Small button under the editorial list that brings back stories deleted today. */
export function RecoverDeleted({ removed, onRestore }: { removed: RemovedStoryVM[]; onRestore: EditorialActions["restoreWriteIn"] }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  if (removed.length === 0) return null;
  return (
    <div data-testid="recover-deleted" className="flex flex-col gap-2">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="inline-flex min-h-9 items-center gap-1.5 self-start text-sm font-semibold text-ink-2 hover:text-ink">
        <RotateCcw aria-hidden size={14} />
        Recover deleted ({removed.length})
      </button>
      {open && (
        <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line">
          {removed.map((r) => (
            <li key={r.storyId} className="flex items-center gap-3 px-4 py-2">
              <span className="min-w-0 flex-1 text-sm text-ink-2">{r.title}</span>
              <button
                type="button"
                data-testid="restore-story"
                disabled={pending}
                onClick={() => {
                  setError(null);
                  setBusy(r.storyId);
                  start(async () => {
                    const res = await onRestore(r.storyId);
                    setBusy(null);
                    if (!res.ok) setError(errorMessage(res));
                  });
                }}
                className={`${btn.base} ${btn.secondary} min-h-9 shrink-0 px-3 text-sm`}
              >
                {busy === r.storyId ? <LoaderCircle aria-hidden size={14} className="animate-spin" /> : <RotateCcw aria-hidden size={14} />}
                Restore
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="text-sm text-red">
          {error}
        </p>
      )}
    </div>
  );
}

/** Today's editorial section for the social team: add, delete, recover. */
export function EditorialSection({
  stories,
  roster,
  removed,
  max,
  actions,
}: {
  stories: StoryListItemVM[];
  roster: RosterMsjVM[];
  removed: RemovedStoryVM[];
  max: number;
  actions: EditorialActions;
}) {
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-3">
      <AddEditorialStory roster={roster} full={stories.length >= max} max={max} onAdd={actions.addWriteIn} />
      {error && (
        <p role="alert" className="text-sm text-red">
          {error}
        </p>
      )}
      {stories.length === 0 ? (
        <p data-testid="editorial-empty" className="rounded-2xl border border-dashed border-line-strong px-4 py-6 text-center text-sm text-ink-2">
          Nothing yet. Add each story from this morning&apos;s meeting and it shows up here for everyone.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {stories.map((s) => (
            <StoryRow key={s.storyId} story={s} action={s.status === "posted" ? undefined : <DeleteStoryButton story={s} onRemove={actions.removeWriteIn} onError={setError} />} />
          ))}
        </ul>
      )}
      <RecoverDeleted removed={removed} onRestore={actions.restoreWriteIn} />
    </div>
  );
}
