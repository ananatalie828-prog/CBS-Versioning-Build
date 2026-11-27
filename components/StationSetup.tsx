"use client";
import { ArrowLeft, Check, Download, Lock } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, type ReactNode } from "react";
import {
  BRIDGE_GAPS,
  BROLL_TYPES,
  COVERAGE,
  CUE_LEADS,
  DEFAULT_TASTE,
  FIXED_RULES,
  isConfirmed,
  NAT_SOUND,
  PACES,
  saveTaste,
  STILLS,
  tasteMarkdown,
  type BrollType,
  type StationTaste,
} from "@/lib/station-taste";
import { Loading } from "./Loading";
import { btn, field, Notice, PageHeader } from "./ui";
import { useStationTaste } from "./useStationTaste";

const segBtn = (on: boolean) =>
  `inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors duration-200 ${on ? "border-blue bg-blue-soft text-blue-ink" : "border-line-strong text-ink hover:bg-surface"}`;

const today = () => new Date().toISOString().slice(0, 10);

/** Loads the saved profile, then shows the setup questions. */
export function StationSetupRoute() {
  const saved = useStationTaste();
  const router = useRouter();
  if (saved === undefined) return <Loading />;
  return (
    <StationSetup
      initial={saved}
      onConfirm={(t) => {
        saveTaste(t);
        router.push("/");
      }}
    />
  );
}

/**
 * The station's sign-up: questions whose answers become its TASTE.md, the style
 * profile the Editor reads before planning a reel. Modeled on b-roll-finder's
 * onboarding (Louise de Sadeleer, MIT): nothing counts as the station's profile
 * until a person confirms it, and the defaults are only a starting point.
 */
export function StationSetup({ initial, onConfirm }: { initial: StationTaste | null; onConfirm: (t: StationTaste) => void }) {
  const [t, setT] = useState<StationTaste>(() => initial ?? DEFAULT_TASTE);
  const [tried, setTried] = useState(false);
  const ids = { station: useId(), market: useId(), name: useId(), role: useId(), off: useId(), brand: useId() };
  const set = <K extends keyof StationTaste>(k: K, v: StationTaste[K]) => setT((x) => ({ ...x, [k]: v }));
  const toggleType = (b: BrollType) => set("brollTypes", t.brollTypes.includes(b) ? t.brollTypes.filter((x) => x !== b) : [...t.brollTypes, b]);
  const returning = isConfirmed(initial);
  const missing = [!t.station.trim() && "your station", !t.confirmedBy.trim() && "your name"].filter(Boolean) as string[];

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
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (missing.length) return;
        onConfirm({ ...t, station: t.station.trim(), confirmedBy: t.confirmedBy.trim(), confirmedAt: today() });
      }}
    >
      {returning && (
        <Link href="/" className="-mb-6 inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-semibold text-blue-ink">
          <ArrowLeft aria-hidden size={16} />
          Back to projects
        </Link>
      )}
      <PageHeader
        eyebrow="MSJ Hub"
        title={returning ? "Your station's style" : "Set up your station"}
        subtitle="Every station cuts differently. Your answers become your station's TASTE.md: the pace, cut timing and b-roll choices the Editor follows. You can change them any time. Saved on this device for now."
      />

      <Section title="Your station" n={1}>
        <Text id={ids.station} label="Station" value={t.station} onChange={(v) => set("station", v)} placeholder="e.g. WBZ-TV" error={tried && !t.station.trim() ? "Enter your station." : ""} testId="taste-station" />
        <Text id={ids.market} label="Market" optional value={t.market} onChange={(v) => set("market", v)} placeholder="e.g. Boston" />
        <Text id={ids.name} label="Your name" value={t.confirmedBy} onChange={(v) => set("confirmedBy", v)} placeholder="Who is confirming this profile" error={tried && !t.confirmedBy.trim() ? "Enter your name." : ""} testId="taste-name" />
        <Text id={ids.role} label="Your role" optional value={t.role} onChange={(v) => set("role", v)} placeholder="e.g. Social media lead" />
      </Section>

      <Section title="The b-roll you use" n={2} hint="Think of your best-performing reels, not what you'd like to do. What you post is the truest guide.">
        <Choices legend="Kinds of b-roll in your reels" hint="Pick all that apply.">
          {(Object.keys(BROLL_TYPES) as BrollType[]).map((b) => (
            <button key={b} type="button" role="checkbox" aria-checked={t.brollTypes.includes(b)} onClick={() => toggleType(b)} className={segBtn(t.brollTypes.includes(b))}>
              {t.brollTypes.includes(b) && <Check aria-hidden size={16} />}
              {BROLL_TYPES[b]}
            </button>
          ))}
        </Choices>
        <Radio legend="How much of a reel is b-roll?" options={(Object.keys(COVERAGE) as (keyof typeof COVERAGE)[]).map((k) => ({ value: k, label: `${COVERAGE[k].label} (${COVERAGE[k].range})`, hint: COVERAGE[k].hint }))} value={t.coverage} onChange={(v) => set("coverage", v)} />
      </Section>

      <Section title="Pace" n={3}>
        <Radio legend="How long does a b-roll shot usually run?" options={(Object.keys(PACES) as (keyof typeof PACES)[]).map((k) => ({ value: k, label: PACES[k].label, hint: PACES[k].hint }))} value={t.pace} onChange={(v) => set("pace", v)} testId="taste-pace" />
        <Radio
          legend="Quick montages (3 to 4 fast shots on a list)"
          options={[
            { value: "once", label: "At most one per reel" },
            { value: "never", label: "Never" },
          ]}
          value={t.montage}
          onChange={(v) => set("montage", v)}
        />
        <Radio
          legend="Long holds on one shot (over 5 seconds)"
          options={[
            { value: "once", label: "At most one per reel", hint: "Only on a shot that explains something, like a map." },
            { value: "never", label: "Never" },
          ]}
          value={t.longHold}
          onChange={(v) => set("longHold", v)}
        />
        <p className="text-sm text-ink-2">No shot runs under 1.2 seconds outside a montage. Shorter can&apos;t be read on a phone.</p>
      </Section>

      <Section title="Cut timing" n={4}>
        <Radio legend="When should b-roll come in?" hint="Relative to the word it illustrates. B-roll never comes in before the word." options={CUE_LEADS.map((c) => ({ value: c.value, label: c.label, hint: c.hint }))} value={t.cueLead} onChange={(v) => set("cueLead", v)} testId="taste-cue" />
        <Radio
          legend="Gaps between cutaways"
          hint="When the speaker's face would flash on screen between two cutaways for less than this, the first cutaway keeps running instead. A soundbite still always opens on the person talking."
          options={BRIDGE_GAPS.map((g) => ({ value: g.value, label: g.label, hint: "hint" in g ? g.hint : undefined }))}
          value={t.bridgeGap}
          onChange={(v) => set("bridgeGap", v)}
          testId="taste-gap"
        />
      </Section>

      <Section title="Look and sound" n={5} hint="Saved in your TASTE.md now; the Editor will use these in a later version.">
        <Radio legend="Natural sound under b-roll" options={(Object.keys(NAT_SOUND) as (keyof typeof NAT_SOUND)[]).map((k) => ({ value: k, label: NAT_SOUND[k] }))} value={t.natSound} onChange={(v) => set("natSound", v)} />
        <Radio legend="Photos and stills" options={(Object.keys(STILLS) as (keyof typeof STILLS)[]).map((k) => ({ value: k, label: STILLS[k] }))} value={t.stills} onChange={(v) => set("stills", v)} />
        <Radio
          legend={'Courtesy credits ("Courtesy: family")'}
          options={[
            { value: true, label: "On" },
            { value: false, label: "Off" },
          ]}
          value={t.credits}
          onChange={(v) => set("credits", v)}
        />
      </Section>

      <Section title="Guardrails" n={6}>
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

      {tried && missing.length > 0 && (
        <Notice tone="red" role="alert">
          Add {missing.join(" and ")} to confirm.
        </Notice>
      )}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className={`${btn.base} ${btn.primary}`} data-testid="taste-confirm">
          <Check aria-hidden size={18} />
          {returning ? "Save changes" : "Confirm and continue"}
        </button>
        <button type="button" onClick={download} className={`${btn.base} ${btn.secondary}`}>
          <Download aria-hidden size={18} />
          Download TASTE.md
        </button>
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

function Text({ id, label, value, onChange, placeholder, optional, error, testId }: { id: string; label: string; value: string; onChange: (v: string) => void; placeholder?: string; optional?: boolean; error?: string; testId?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {label} {optional && <span className="font-normal text-ink-3">(optional)</span>}
      </label>
      <input id={id} className={field} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} maxLength={80} autoComplete="off" aria-invalid={Boolean(error)} data-testid={testId} />
      {error && <p className="text-xs text-red">{error}</p>}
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

function Choices({ legend, hint, children }: { legend: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-semibold">{legend}</legend>
      {hint && <p className="-mt-1 text-xs text-ink-2">{hint}</p>}
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}

function Radio<V extends string | number | boolean>({ legend, hint, options, value, onChange, testId }: { legend: string; hint?: string; options: { value: V; label: string; hint?: string }[]; value: V; onChange: (v: V) => void; testId?: string }) {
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
