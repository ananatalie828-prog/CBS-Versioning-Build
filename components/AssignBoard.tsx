"use client";
import { GripVertical, LoaderCircle, Plus, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState, useTransition, type DragEvent } from "react";
import { errorMessage, STATUS_LABEL } from "@/lib/messages";
import type { ActionResult, Tone } from "@/lib/types";
import type { AssignActions, AssignView, RosterMsjVM, StoryListItemVM } from "@/lib/view-models";
import { Avatar, btn, field, Notice, Pill } from "./ui";

const DRAG_TYPE = "application/x-msj";
type Assignee = { id: string; name: string } | null;

/**
 * The social team's morning board: Chartbeat's top stories beside the list the
 * team types in from the editorial meeting, and the MSJs on staff. Drag an MSJ onto a story to
 * assign it (max 2 each), or tap an MSJ and then tap "Assign" on a story.
 */
export function AssignBoard({ view, actions }: { view: AssignView; actions: AssignActions }) {
  // Optimistic assignments while a drop is saving; cleared once the server answers.
  const [overrides, setOverrides] = useState<Map<string, Assignee>>(new Map());
  const [selected, setSelected] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "red" | "blue"; text: string } | null>(null);
  const [, start] = useTransition();

  const all = [...view.editorial, ...view.chartbeat];
  const assigneeOf = (s: StoryListItemVM): Assignee => (overrides.has(s.storyId) ? overrides.get(s.storyId)! : s.assignee);
  const load = (m: RosterMsjVM) => {
    let n = m.load;
    for (const s of all) {
      if (!overrides.has(s.storyId)) continue;
      const next = overrides.get(s.storyId);
      if (next?.id === m.id && s.assignee?.id !== m.id) n++;
      if (s.assignee?.id === m.id && next?.id !== m.id) n--;
    }
    return n;
  };
  const byId = new Map(view.roster.map((m) => [m.id, m]));

  const run = (storyId: string, next: Assignee, act: () => Promise<ActionResult>) => {
    setMessage(null);
    setOverrides((o) => new Map(o).set(storyId, next));
    start(async () => {
      const r = await act();
      setOverrides((o) => {
        const copy = new Map(o);
        copy.delete(storyId);
        return copy;
      });
      if (!r.ok) setMessage({ tone: "red", text: errorMessage(r) });
    });
  };

  const assign = (story: StoryListItemVM, msjId: string) => {
    const m = byId.get(msjId);
    if (!m) return;
    if (assigneeOf(story)?.id === msjId) return;
    if (story.status === "posted") return setMessage({ tone: "red", text: "That story is already posted." });
    if (load(m) >= m.max) return setMessage({ tone: "red", text: `${m.name} already has ${m.max} stories today. Unassign one first.` });
    setSelected(null);
    run(story.storyId, { id: m.id, name: m.name }, () => actions.assign(story.storyId, m.id));
  };

  const unassign = (story: StoryListItemVM) => {
    if (!story.pickupId) return;
    const pickupId = story.pickupId;
    run(story.storyId, null, () => actions.unassign(pickupId));
  };

  const selectedMsj = selected ? byId.get(selected) : undefined;

  return (
    <section aria-labelledby="assign" data-testid="assign-board" className="flex flex-col gap-4" onKeyDown={(e) => e.key === "Escape" && setSelected(null)}>
      <div>
        <h2 id="assign" className="text-lg font-semibold tracking-tight">
          Assign stories
        </h2>
        <p className="text-sm text-ink-2">Drag an MSJ onto a story, or tap an MSJ and then tap Assign. Each MSJ can have {view.roster[0]?.max ?? 2} stories a day.</p>
      </div>

      <div className="sticky top-0 z-10 -mx-4 flex flex-col gap-2 bg-bg/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10">
        <p className="text-xs font-bold tracking-[0.08em] text-ink-3 uppercase">MSJs on staff</p>
        <ul className="flex gap-2 overflow-x-auto pb-1" aria-label="MSJs on staff">
          {view.roster.map((m) => {
            const n = load(m);
            const full = n >= m.max;
            const isSel = selected === m.id;
            return (
              <li key={m.id} className="shrink-0">
                <button
                  type="button"
                  draggable={!full}
                  data-testid={`msj-${m.id}`}
                  aria-pressed={isSel}
                  aria-label={`${m.name}, ${n} of ${m.max} stories${full ? ", full" : ""}`}
                  onClick={() => setSelected(isSel ? null : m.id)}
                  onDragStart={(e) => {
                    e.dataTransfer.setData(DRAG_TYPE, m.id);
                    e.dataTransfer.setData("text/plain", m.name);
                    e.dataTransfer.effectAllowed = "move";
                    setDragging(m.id);
                  }}
                  onDragEnd={() => setDragging(null)}
                  className={`inline-flex min-h-11 items-center gap-2 rounded-full border py-1 pr-3 pl-1 text-sm font-semibold transition-colors duration-200 ${
                    isSel ? "border-blue bg-blue text-white" : full ? "border-line bg-surface text-ink-3" : "cursor-grab border-line-strong bg-bg hover:border-blue active:cursor-grabbing"
                  }`}
                >
                  <Avatar name={m.name} size={30} />
                  {m.name}
                  <span className={`rounded-full px-1.5 text-xs tabular-nums ${isSel ? "bg-white/20" : full ? "bg-surface-2" : "bg-green-soft text-green"}`}>
                    {n}/{m.max}
                  </span>
                  {!full && !isSel && <GripVertical aria-hidden size={14} className="hidden text-ink-3 sm:block" />}
                </button>
              </li>
            );
          })}
        </ul>
        {selectedMsj && (
          <p role="status" className="text-sm text-blue-ink">
            Tap <span className="font-semibold">Assign</span> on a story to give it to {selectedMsj.name}.{" "}
            <button type="button" onClick={() => setSelected(null)} className="font-semibold underline">
              Cancel
            </button>
          </p>
        )}
        {message && (
          <Notice tone={message.tone} role="alert">
            {message.text}
          </Notice>
        )}
      </div>

      <div className="grid gap-8 lg:grid-cols-2 lg:gap-6">
        <div className="flex flex-col gap-3" data-testid="chartbeat-column">
          <ColumnHead title="Trending on Chartbeat" count={view.chartbeat.length} note="Ranked automatically from Chartbeat" />
          {view.chartbeat.length === 0 && <Notice>No Chartbeat stories right now.</Notice>}
          <ul className="flex flex-col gap-2">
            {view.chartbeat.map((s) => (
              <DropStory
                key={s.storyId}
                story={s}
                assignee={assigneeOf(s)}
                dragging={dragging !== null}
                selected={selectedMsj}
                onAssign={(id) => assign(s, id)}
                onUnassign={() => unassign(s)}
              />
            ))}
          </ul>
        </div>

        <div className="order-first flex flex-col gap-3 lg:order-none" data-testid="editorial-column">
          <ColumnHead title="From the editorial meeting" count={view.editorial.length} note="Typed in by the social team" />
          <WriteInForm onAdd={actions.addWriteIn} full={view.editorial.length >= view.maxEditorial} max={view.maxEditorial} />
          {view.editorial.length === 0 ? (
            <p data-testid="editorial-empty" className="rounded-2xl border border-dashed border-line-strong px-4 py-6 text-center text-sm text-ink-2">
              Nothing yet. Type each story from this morning&apos;s meeting above, then drag an MSJ onto it.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {view.editorial.map((s) => (
                <DropStory
                  key={s.storyId}
                  story={s}
                  assignee={assigneeOf(s)}
                  dragging={dragging !== null}
                  selected={selectedMsj}
                  onAssign={(id) => assign(s, id)}
                  onUnassign={() => unassign(s)}
                  onRemove={() => {
                    if (!window.confirm(`Take "${s.title}" off today's list?`)) return;
                    start(async () => {
                      const r = await actions.removeWriteIn(s.storyId);
                      if (!r.ok) setMessage({ tone: "red", text: errorMessage(r) });
                    });
                  }}
                />
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

function ColumnHead({ title, count, note }: { title: string; count: number; note: string }) {
  return (
    <div className="border-b border-line pb-2">
      <h3 className="font-semibold">
        {title} <span className="font-normal text-ink-2 tabular-nums">({count})</span>
      </h3>
      <p className="text-xs text-ink-3">{note}</p>
    </div>
  );
}

function DropStory({
  story,
  assignee,
  dragging,
  selected,
  onAssign,
  onUnassign,
  onRemove,
}: {
  story: StoryListItemVM;
  assignee: Assignee;
  dragging: boolean;
  selected: RosterMsjVM | undefined;
  onAssign: (msjId: string) => void;
  onUnassign: () => void;
  onRemove?: () => void;
}) {
  const [over, setOver] = useState(false);
  const posted = story.status === "posted";
  const saving = assignee?.id !== story.assignee?.id;
  const accepts = (e: DragEvent) => !posted && e.dataTransfer.types.includes(DRAG_TYPE);

  return (
    <li
      data-testid="drop-story"
      data-story-id={story.storyId}
      onDragOver={(e) => {
        if (!accepts(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        if (!accepts(e)) return;
        e.preventDefault();
        onAssign(e.dataTransfer.getData(DRAG_TYPE));
      }}
      className={`flex flex-col gap-2 rounded-2xl p-4 transition-colors duration-150 ${
        over ? "bg-blue-soft ring-2 ring-blue" : dragging && !posted ? "bg-surface outline-2 outline-offset-2 outline-blue/40 outline-dashed" : "bg-surface"
      }`}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        {story.tone && <Pill tone={story.tone === "light" ? "amber" : "neutral"}>{story.tone === "light" ? "Light" : "Serious"}</Pill>}
        {story.concurrents !== null && story.concurrents > 0 && <span className="text-xs text-ink-2 tabular-nums">{story.concurrents.toLocaleString()} reading now</span>}
        {story.status !== "open" && <Pill tone={posted ? "green" : story.status === "editing" ? "amber" : "blue"}>{STATUS_LABEL[story.status]}</Pill>}
      </div>
      <div className="flex items-start gap-2">
        <Link href={`/story/${story.storyId}`} className="min-w-0 flex-1 leading-snug font-semibold text-pretty hover:text-blue-ink">
          {story.title}
        </Link>
        {onRemove && !posted && (
          <button type="button" onClick={onRemove} aria-label={`Remove ${story.title}`} className="-m-1.5 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-red">
            <Trash2 aria-hidden size={16} />
          </button>
        )}
      </div>
      {story.angle && <p className="text-sm text-ink-2">Angle: {story.angle}</p>}

      <div className="flex flex-wrap items-center gap-2">
        {assignee ? (
          <span data-testid="assignee" className="inline-flex min-h-10 items-center gap-2 rounded-full bg-bg py-1 pr-1 pl-1 text-sm font-semibold ring-1 ring-line">
            <Avatar name={assignee.name} size={28} />
            {assignee.name}
            {saving ? (
              <LoaderCircle aria-hidden size={16} className="mr-2 animate-spin text-ink-3" />
            ) : (
              !posted && (
                <button type="button" onClick={onUnassign} aria-label={`Unassign ${assignee.name}`} className="inline-flex size-8 items-center justify-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink">
                  <X aria-hidden size={14} />
                </button>
              )
            )}
          </span>
        ) : (
          <span className="inline-flex min-h-10 items-center rounded-full border border-dashed border-line-strong px-3 text-sm text-ink-3">Drop an MSJ here</span>
        )}
        {selected && !posted && assignee?.id !== selected.id && (
          <button type="button" data-testid="assign-selected" onClick={() => onAssign(selected.id)} className={`${btn.base} ${btn.primary} min-h-10 text-sm`}>
            Assign {selected.name.split(" ")[0]}
          </button>
        )}
      </div>
    </li>
  );
}

/** Type a story and press Enter. Tone, angle and link are optional extras. */
function WriteInForm({ onAdd, full, max }: { onAdd: AssignActions["addWriteIn"]; full: boolean; max: number }) {
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [angle, setAngle] = useState("");
  const [tone, setTone] = useState<Tone | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const titleRef = useRef<HTMLInputElement>(null);

  if (full) return <Notice>Today&apos;s list is full ({max} stories). Remove one to add another.</Notice>;

  return (
    <form
      data-testid="write-in-form"
      className="flex flex-col gap-2 rounded-2xl bg-surface p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim() || pending) return;
        setError(null);
        start(async () => {
          const r = await onAdd({ title, url, angle, tone });
          if (!r.ok) return setError(errorMessage(r));
          setTitle("");
          setUrl("");
          setAngle("");
          setTone(null);
          setMore(false);
          titleRef.current?.focus();
        });
      }}
    >
      <label htmlFor="write-in-title" className="sr-only">
        Story from the editorial meeting
      </label>
      <div className="flex gap-2">
        <input
          ref={titleRef}
          id="write-in-title"
          data-testid="write-in-title"
          required
          maxLength={300}
          autoComplete="off"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Type a story, press Enter"
          className={`${field} min-w-0 flex-1 bg-bg`}
        />
        <button type="submit" data-testid="write-in-add" disabled={pending || !title.trim()} aria-label="Add story" className={`${btn.base} ${btn.primary} shrink-0 px-4`}>
          {pending ? <LoaderCircle aria-hidden size={18} className="animate-spin" /> : <Plus aria-hidden size={18} />}
          <span className="hidden sm:inline">Add</span>
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="text-ink-2" id="write-in-tone">
          Tone
        </span>
        <div role="group" aria-labelledby="write-in-tone" className="flex gap-1.5">
          {(["light", "serious"] as Tone[]).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={tone === t}
              data-testid={`write-in-tone-${t}`}
              onClick={() => setTone(tone === t ? null : t)}
              className={`inline-flex min-h-9 items-center rounded-full border px-3 font-semibold transition-colors duration-200 ${
                tone === t ? "border-blue bg-blue-soft text-blue-ink" : "border-line-strong bg-bg text-ink-2 hover:text-ink"
              }`}
            >
              {t === "light" ? "Light" : "Serious"}
            </button>
          ))}
        </div>
        <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="ml-auto min-h-9 font-semibold text-blue-ink">
          {more ? "Hide angle and link" : "+ Angle or link"}
        </button>
      </div>
      {more && (
        <div className="flex flex-col gap-2 pt-1">
          <label className="flex flex-col gap-1 text-sm font-medium">
            Angle for the MSJ
            <input maxLength={500} value={angle} onChange={(e) => setAngle(e.target.value)} placeholder="e.g. POV shot of the line, ask people why they came" className={`${field} bg-bg`} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Link
            <input type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" className={`${field} bg-bg`} />
          </label>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-red">
          {error}
        </p>
      )}
    </form>
  );
}
