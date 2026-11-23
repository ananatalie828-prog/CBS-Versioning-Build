"use client";
import { Film, LoaderCircle } from "lucide-react";
import { useId, useState } from "react";
import { checkFileSize, decodeAudio, envelopeOf, isSilent, silentMessage } from "@/lib/edit/browser/media";
import { holdPackage } from "@/lib/edit/browser/handoff";
import type { Word } from "@/lib/edit/types";

const isVideo = (f: File) => f.type.startsWith("video/") || /\.(mp4|mov|m4v)$/i.test(f.name);

/** Words to paragraphs: a pause of more than a second starts a new one. */
export function wordsToScript(words: Word[]): string {
  let out = "";
  words.forEach((w, i) => {
    const gap = i ? w.t - words[i - 1].t : 0;
    out += i === 0 ? w.w : gap > 1.2 ? `\n\n${w.w}` : ` ${w.w}`;
  });
  return out.trim();
}

/**
 * Drop the aired package (downloaded from Mimir, or from the desktop). It's
 * transcribed on this computer, the transcript fills the script, and the file
 * is kept for Edit so it doesn't have to be added twice.
 */
export function VideoToScript({ storyId, onScript }: { storyId: string; onScript: (text: string) => void }) {
  const [over, setOver] = useState(false);
  const [status, setStatus] = useState<{ kind: "idle" | "working" | "done" | "error"; text: string }>({ kind: "idle", text: "" });
  const inputId = useId();
  const working = status.kind === "working";

  async function take(list: FileList | null) {
    const file = Array.from(list ?? []).find(isVideo);
    if (!file) return setStatus({ kind: "error", text: "That isn't a video. Use an MP4 or MOV." });
    if (working) return;
    let stopped = false; // once it stops (silent file, error), the download's progress mustn't overwrite the message
    try {
      checkFileSize(file);
      setStatus({ kind: "working", text: `Reading ${file.name}…` });
      // Loaded only when a video is dropped, so the story page stays light. The
      // model downloads while the video is read, not after.
      const whisper = import("@/lib/edit/browser/whisper");
      const model = whisper.then((w) =>
        w.speechModelReady() ? undefined : w.loadSpeechModel((p) => !stopped && p.total && setStatus({ kind: "working", text: `Loading the speech model, first time only (${Math.round((p.loaded / p.total) * 100)}%)…` })),
      );
      model.catch(() => {}); // a failure is reported where it's awaited below
      const { samples } = await decodeAudio(file);
      if (isSilent(samples)) return ((stopped = true), setStatus({ kind: "error", text: silentMessage(file.name) }));
      const env = envelopeOf(samples);
      const { transcribeWords } = await whisper;
      await model;
      const words = await transcribeWords(samples, env, (done, total) =>
        setStatus({ kind: "working", text: `Transcribing… ${Math.min(100, Math.round((done / total) * 100))}%` }),
      );
      const text = wordsToScript(words);
      if (!text) return setStatus({ kind: "error", text: "Couldn't hear any speech in that video." });
      holdPackage(storyId, file, words);
      onScript(text);
      setStatus({ kind: "done", text: `Transcribed ${file.name}. Check names and spellings, since the transcript is machine-made. Edit will start with this video as the package.` });
    } catch (err) {
      stopped = true;
      setStatus({ kind: "error", text: err instanceof Error && err.message ? err.message : "Couldn't read that video. Export it as an H.264 MP4 and try again." });
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={inputId}
        data-testid="video-drop"
        onDragOver={(e) => (e.preventDefault(), setOver(true))}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void take(e.dataTransfer.files);
        }}
        className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed px-4 py-3 text-sm transition-colors ${over ? "border-blue bg-blue-soft" : "border-line hover:border-blue/50"} ${working ? "pointer-events-none opacity-70" : ""}`}
      >
        {working ? <LoaderCircle aria-hidden size={20} className="shrink-0 animate-spin text-blue" /> : <Film aria-hidden size={20} className="shrink-0 text-blue" />}
        <span>
          <span className="font-semibold">Or drop the aired video here</span>
          <span className="text-ink-2">, or click to choose. Download the proxy from Mimir, or use a file on your desktop. We&apos;ll turn it into the script.</span>
        </span>
        <input id={inputId} type="file" accept="video/*,.mp4,.mov,.m4v" className="sr-only" disabled={working} onChange={(e) => (void take(e.target.files), (e.target.value = ""))} />
      </label>
      {status.text && (
        <p role="status" data-testid="video-drop-status" className={`text-sm ${status.kind === "error" ? "text-red" : "text-ink-2"}`}>
          {status.text}
        </p>
      )}
    </div>
  );
}
