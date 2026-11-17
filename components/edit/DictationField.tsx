"use client";
import { LoaderCircle, Mic, Square } from "lucide-react";
import { useEffect, useId, useRef, useState, type TextareaHTMLAttributes } from "react";
import { onModelProgress, speechModelReady, transcribeText } from "@/lib/edit/browser/whisper";
import { SAMPLE_RATE } from "@/lib/edit/browser/media";

/**
 * A text box with a microphone button. Speech is transcribed on this computer
 * with the same Whisper model Edit uses for footage; the recording never leaves
 * the browser. Tap to start, tap again to stop; the words are added to the box.
 */
export function DictationField({
  label,
  optional,
  value,
  onChange,
  hint,
  testId,
  ...rest
}: { label: string; optional?: boolean; value: string; onChange: (v: string) => void; hint?: string; testId?: string } & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange">) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {label} {optional && <span className="font-normal text-ink-2">(optional)</span>}
      </label>
      <DictationBox id={id} value={value} onChange={onChange} testId={testId} {...rest} />
      {hint && <p className="text-xs text-ink-2">{hint}</p>}
    </div>
  );
}

export function DictationBox({ id, value, onChange, testId, className = "", ...rest }: { id: string; value: string; onChange: (v: string) => void; testId?: string } & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange" | "id">) {
  return (
    <div className="relative">
      <textarea
        id={id}
        data-testid={testId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={3}
        className={`w-full min-w-0 rounded-2xl border border-line-strong bg-bg py-3 pr-14 pl-4 text-base leading-relaxed text-ink transition-colors duration-200 placeholder:text-ink-3 focus:border-blue focus:outline-none ${className}`}
        {...rest}
      />
      <div className="absolute top-1.5 right-1.5">
        <MicButton onText={(t) => onChange(value.trim() ? `${value.trimEnd()} ${t}` : t)} />
      </div>
    </div>
  );
}

type State = "idle" | "recording" | "working" | "error";

export function MicButton({ onText }: { onText: (text: string) => void }) {
  const [state, setState] = useState<State>("idle");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState<number | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const statusId = useId();

  useEffect(
    () =>
      onModelProgress((p) => {
        if (!speechModelReady() && p.total) setLoading(Math.round((p.loaded / p.total) * 100));
      }),
    [],
  );

  async function start() {
    setMessage("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      chunks.current = [];
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setState("working");
        try {
          const audio = await toMono16k(new Blob(chunks.current, { type: r.mimeType }));
          const text = (await transcribeText(audio)).replace(/\s+/g, " ").trim();
          setLoading(null);
          if (text && !/^\[?(blank_audio|silence|music)\]?$/i.test(text)) onText(text);
          else setMessage("Didn't catch that. Try again a little closer to the mic.");
          setState("idle");
        } catch {
          setMessage("Couldn't turn that into text. Try again, or type it.");
          setState("error");
        }
      };
      r.start();
      rec.current = r;
      setState("recording");
    } catch {
      setMessage("The browser blocked the microphone. Allow it in the address bar, or type instead.");
      setState("error");
    }
  }

  function stop() {
    rec.current?.stop();
    rec.current = null;
  }

  const label = state === "recording" ? "Stop and add what you said" : state === "working" ? "Turning speech into text" : "Speak instead of typing";
  return (
    <div className="flex flex-col items-end">
      <button
        type="button"
        aria-label={label}
        aria-describedby={message || state === "working" ? statusId : undefined}
        title={label}
        disabled={state === "working"}
        onClick={() => (state === "recording" ? stop() : start())}
        className={`inline-flex size-11 items-center justify-center rounded-full transition-colors duration-200 ${
          state === "recording" ? "bg-red text-white motion-safe:animate-pulse" : "text-ink-2 hover:bg-surface-2 hover:text-blue-ink"
        }`}
        data-testid="mic"
      >
        {state === "working" ? <LoaderCircle aria-hidden size={20} className="animate-spin" /> : state === "recording" ? <Square aria-hidden size={16} fill="currentColor" /> : <Mic aria-hidden size={20} />}
      </button>
      {(message || state === "working") && (
        <p id={statusId} role="status" className="absolute top-12 right-0 z-10 w-56 rounded-xl bg-ink px-3 py-2 text-xs text-bg shadow-card">
          {state === "working" ? (loading != null && loading < 100 ? `Loading the speech model, one time only: ${loading}%` : "Turning speech into text…") : message}
        </p>
      )}
    </div>
  );
}

async function toMono16k(blob: Blob): Promise<Float32Array> {
  const ctx = new AudioContext();
  try {
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
    const off = new OfflineAudioContext(1, Math.ceil(decoded.duration * SAMPLE_RATE), SAMPLE_RATE);
    const src = off.createBufferSource();
    src.buffer = decoded;
    src.connect(off.destination);
    src.start();
    return (await off.startRendering()).getChannelData(0);
  } finally {
    void ctx.close();
  }
}
