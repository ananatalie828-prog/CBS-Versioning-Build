"use client";
import { Check, ChevronRight, Download, Lock } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { saveStationLogo } from "@/lib/edit/browser/session-store";
import { CAPTION_PUNCTUATION, DEFAULT_TASTE, FIXED_RULES, PACES, saveTaste, tasteMarkdown, type StationTaste } from "@/lib/station-taste";
import { Loading } from "./Loading";
import { LogoSettings, type LogoUpload } from "./LogoSettings";
import { btn, field, Notice, PageHeader } from "./ui";
import { useStationLogo } from "./useStationLogo";
import { useStationTaste } from "./useStationTaste";

const segBtn = (on: boolean) =>
  `inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors duration-200 ${on ? "border-blue bg-blue-soft text-blue-ink" : "border-line-strong text-ink hover:bg-surface"}`;

const today = () => new Date().toISOString().slice(0, 10);

/** Loads the saved profile and logo, then shows the questions. */
export function StationSetupRoute() {
  const saved = useStationTaste();
  const logo = useStationLogo();
  if (saved === undefined || logo === undefined) return <Loading />;
  return (
    <StationSetup
      initial={saved}
      logoUrl={logo?.url ?? null}
      onSave={async (t, upload) => {
        // The image first: settings that point at a logo that didn't save would draw nothing.
        if (upload !== undefined) await saveStationLogo(upload?.blob ?? null);
        saveTaste(t);
      }}
    />
  );
}

/**
 * The station's style page: questions whose answers become its TASTE.md, the
 * profile the Writer and Editor read before they draft. Adapted from
 * b-roll-finder's onboarding (Louise de Sadeleer, MIT), but nothing here is
 * required and nothing waits on it: the hub opens on the projects page, and
 * this page is in the side menu. Anything left alone uses the defaults.
 */
export function StationSetup({ initial, logoUrl, onSave }: { initial: StationTaste | null; logoUrl: string | null; onSave: (t: StationTaste, upload?: LogoUpload) => Promise<void> }) {
  const [t, setT] = useState<StationTaste>(() => initial ?? DEFAULT_TASTE);
  // "Saved" shows until the next change.
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");
  // A logo picked or removed here and not saved yet. undefined: the saved one stands.
  const [upload, setUpload] = useState<LogoUpload | undefined>(undefined);
  const ids = { station: useId(), market: useId(), name: useId(), role: useId(), off: useId(), brand: useId() };
  const set = <K extends keyof StationTaste>(k: K, v: StationTaste[K]) => {
    setSaved(false);
    setT((x) => ({ ...x, [k]: v }));
  };

  function download() {
    const url = URL.createObjectURL(new Blob([tasteMarkdown(t)], { type: "text/markdown" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "TASTE.md";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <form
      className="flex flex-col gap-10"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const next = { ...t, station: t.station.trim(), market: t.market.trim(), confirmedBy: t.confirmedBy.trim(), role: t.role.trim(), confirmedAt: today(), logo: t.logo && { ...t.logo, folder: t.logo.folder.trim() } };
        setSaveError("");
        try {
          await onSave(next, upload);
        } catch (err) {
          console.error(err);
          setSaveError("The logo couldn't be saved in this browser, so nothing was saved. Try again, or try a smaller logo.");
          return;
        }
        setT(next);
        setUpload(undefined);
        setSaved(true);
      }}
    >
      <PageHeader
        eyebrow="MSJ Hub"
        title="Your station's style"
        subtitle="Every station cuts differently. Your answers become your station's TASTE.md: the pace, captions and guardrails the Writer and Editor follow. Every question is optional, and anything you leave alone uses the defaults. Cut timing and look and sound are chosen reel by reel in the Editor. You can change these any time. Saved on this device for now."
      />

      <details className="group -mt-6 rounded-2xl bg-surface px-4 py-3" data-testid="taste-explainer">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
          <ChevronRight aria-hidden size={16} className="shrink-0 text-ink-2 transition-transform duration-200 group-open:rotate-90" />
          What is TASTE.md?
        </summary>
        <div className="flex flex-col gap-2 pt-1 pb-1 pl-6 text-sm text-ink-2">
          <p>Think of it as the note you would hand a new editor on their first day: &ldquo;Here is how we cut reels at our station.&rdquo;</p>
          <p>It is a short page in plain English, filled in by your answers on this page:</p>
          <ul className="flex list-disc flex-col gap-1 pl-5">
            <li>
              <b className="text-ink">Pace:</b> how long a shot usually stays on screen.
            </li>
            <li>
              <b className="text-ink">Editor:</b> how the reel looks: whether a caption keeps the comma or period it ends on, and your station&apos;s logo, where it goes and how big and faint it is.
            </li>
            <li>
              <b className="text-ink">Guardrails:</b> what your station never shows (off-limits) and how it wants to come across (on-brand).
            </li>
          </ul>
          <p>
            When the Writer drafts hooks, scripts and captions, it writes as your station and follows your guardrails. When the Editor drafts a reel, it reads the whole page first, the way a new hire would, so the draft looks like your station&apos;s work instead of a generic one.
          </p>
          <p>It only covers taste. CBS rules stay fixed, and a journalist still checks and approves every cut before anything posts. You can read the page below, download it, or change your answers any time.</p>
        </div>
      </details>

      <Section title="Your station" n={1}>
        <Text id={ids.station} label="Station" value={t.station} onChange={(v) => set("station", v)} placeholder="e.g. WBZ-TV" testId="taste-station" />
        <Text id={ids.market} label="Market" value={t.market} onChange={(v) => set("market", v)} placeholder="e.g. Boston" />
        <Text id={ids.name} label="Your name" value={t.confirmedBy} onChange={(v) => set("confirmedBy", v)} placeholder="Who is filling this in" testId="taste-name" />
        <Text id={ids.role} label="Your role" value={t.role} onChange={(v) => set("role", v)} placeholder="e.g. Social media lead" />
      </Section>

      <Section title="Pace" n={2}>
        <Radio legend="How long does a b-roll shot usually run?" options={(Object.keys(PACES) as (keyof typeof PACES)[]).map((k) => ({ value: k, label: PACES[k].label, hint: PACES[k].hint }))} value={t.pace} onChange={(v) => set("pace", v)} testId="taste-pace" />
        <p className="text-sm text-ink-2">No shot runs under 1.2 seconds outside a quick montage. Shorter can&apos;t be read on a phone.</p>
      </Section>

      <Section title="Editor" n={3} hint="How the Editor's reels look: their captions and your logo.">
        <Sub title="Captions" n={3}>
          <Radio
            legend="Punctuation at the end of a caption"
            hint="Captions break at commas and periods, so this decides whether those marks show at all."
            options={(Object.keys(CAPTION_PUNCTUATION) as (keyof typeof CAPTION_PUNCTUATION)[]).map((k) => ({ value: k, label: CAPTION_PUNCTUATION[k].label, hint: CAPTION_PUNCTUATION[k].hint }))}
            value={t.captionPunctuation}
            onChange={(v) => set("captionPunctuation", v)}
            testId="taste-punctuation"
          />
        </Sub>
        <Sub title="Logo" n={3}>
          <LogoSettings
            logo={t.logo}
            src={upload !== undefined ? (upload?.url ?? null) : logoUrl}
            missing={upload === undefined && !logoUrl}
            onChange={(logo, next) => {
              set("logo", logo);
              if (next === undefined) return;
              // A logo picked here and then replaced or removed is never needed again.
              setUpload((prev) => {
                if (prev?.url) URL.revokeObjectURL(prev.url);
                return next;
              });
            }}
          />
        </Sub>
      </Section>

      <Section title="Guardrails" n={4}>
        <Area id={ids.off} label="Off-limits" value={t.offLimits} onChange={(v) => set("offLimits", v)} placeholder="e.g. No faces of minors without a parent's OK. No crash or crime-scene victims." />
        <Area id={ids.brand} label="On-brand" value={t.onBrand} onChange={(v) => set("onBrand", v)} placeholder="e.g. Neighborly, local first. Lead with Boston places people recognize." />
        <div className="flex flex-col gap-2 rounded-2xl bg-surface p-4">
          <p className="inline-flex items-center gap-2 text-sm font-semibold">
            <Lock aria-hidden size={16} className="text-ink-2" />
            Fixed by CBS, for every station
          </p>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-ink-2">
            {FIXED_RULES.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      </Section>

      <details className="rounded-2xl bg-surface p-4">
        <summary className="cursor-pointer text-sm font-semibold">Preview your TASTE.md</summary>
        <pre className="mt-3 overflow-x-auto text-xs whitespace-pre-wrap text-ink-2" data-testid="taste-preview">
          {tasteMarkdown(t)}
        </pre>
      </details>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={`${btn.base} ${btn.primary}`} data-testid="taste-save">
          <Check aria-hidden size={18} />
          Save
        </button>
        <button type="button" onClick={download} className={`${btn.base} ${btn.secondary}`}>
          <Download aria-hidden size={18} />
          Download TASTE.md
        </button>
        {saveError && (
          <Notice tone="red" role="alert">
            {saveError}
          </Notice>
        )}
        <p role="status" className="text-sm font-semibold text-ink-2" data-testid="taste-saved">
          {saved ? "Saved. The Writer and Editor use it from now on." : ""}
        </p>
      </div>
    </form>
  );
}

function Section({ title, n, hint, children }: { title: string; n: number; hint?: string; children: ReactNode }) {
  const id = `taste-s${n}`;
  return (
    <section className="flex flex-col gap-5" aria-labelledby={id}>
      <div>
        <h2 id={id} className="text-lg font-semibold tracking-tight">
          <span className="text-ink-3">{n}.</span> {title}
        </h2>
        {hint && <p className="text-sm text-ink-2">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

/** A part of a section, like Captions under Editor. */
function Sub({ title, n, children }: { title: string; n: number; children: ReactNode }) {
  const id = `taste-s${n}-${title.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <div className="flex flex-col gap-4" role="group" aria-labelledby={id}>
      <h3 id={id} className="text-base font-semibold">
        {title}
      </h3>
      {children}
    </div>
  );
}

/** Every question on this page is optional, so each says so. */
function Text({ id, label, value, onChange, placeholder, testId }: { id: string; label: string; value: string; onChange: (v: string) => void; placeholder?: string; testId?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {label} <span className="font-normal text-ink-3">(optional)</span>
      </label>
      <input id={id} className={field} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} maxLength={80} autoComplete="off" data-testid={testId} />
    </div>
  );
}

function Area({ id, label, value, onChange, placeholder }: { id: string; label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {label} <span className="font-normal text-ink-3">(optional)</span>
      </label>
      <textarea id={id} className={`${field} py-2`} rows={3} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} maxLength={1000} />
    </div>
  );
}

export function Radio<V extends string | number | boolean>({ legend, hint, options, value, onChange, testId }: { legend: string; hint?: string; options: { value: V; label: string; hint?: string }[]; value: V; onChange: (v: V) => void; testId?: string }) {
  const chosen = options.find((o) => o.value === value);
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-semibold">{legend}</legend>
      {hint && <p className="-mt-1 text-xs text-ink-2">{hint}</p>}
      <div role="radiogroup" aria-label={legend} className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={String(o.value)} type="button" role="radio" aria-checked={o.value === value} onClick={() => onChange(o.value)} className={segBtn(o.value === value)} data-testid={testId ? `${testId}-${String(o.value)}` : undefined}>
            {o.value === value && <Check aria-hidden size={16} />}
            {o.label}
          </button>
        ))}
      </div>
      {chosen?.hint && <p className="text-xs text-ink-2">{chosen.hint}</p>}
    </fieldset>
  );
}
