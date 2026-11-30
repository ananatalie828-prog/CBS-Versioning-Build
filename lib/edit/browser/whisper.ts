/**
 * Talks to the Whisper worker. One worker (and one copy of the model) serves
 * both the footage transcript and the microphone buttons.
 */
import { joinWordPieces, missedSpeech, speechSegments, speechThreshold, splitPoint, trimToSpeech, voicedSeconds } from "../segments";
import type { EnvelopeData, Word } from "../types";
import { isDeviceLost } from "./gpu";
import { SAMPLE_RATE } from "./media";

export interface DownloadProgress {
  loaded: number;
  total: number;
}

type Reply =
  | { id: number; type: "progress"; file: string; loaded: number; total: number }
  | { id: number; type: "done"; words?: Word[]; text?: string; device?: string }
  | { id: number; type: "error"; message: string };

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (r: Extract<Reply, { type: "done" }>) => void; reject: (e: Error) => void; onProgress?: (p: DownloadProgress) => void }>();
const files = new Map<string, { loaded: number; total: number }>();
const listeners = new Set<(p: DownloadProgress) => void>();
let ready = false;
let runningOn: "webgpu" | "wasm" | null = null;

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./whisper.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (e: MessageEvent<Reply>) => {
    const msg = e.data;
    const job = pending.get(msg.id);
    if (msg.type === "progress") {
      files.set(msg.file, { loaded: msg.loaded, total: msg.total });
      const sum = [...files.values()].reduce((a, f) => ({ loaded: a.loaded + f.loaded, total: a.total + f.total }), { loaded: 0, total: 0 });
      job?.onProgress?.(sum);
      listeners.forEach((l) => l(sum));
      return;
    }
    pending.delete(msg.id);
    if (msg.type === "error") job?.reject(new Error(speechError(msg.message)));
    else {
      ready = true;
      if (msg.device === "webgpu" || msg.device === "wasm") runningOn = msg.device;
      job?.resolve(msg);
    }
  };
  return worker;
}

function send(body: Record<string, unknown>, transfer: Transferable[] = [], onProgress?: (p: DownloadProgress) => void) {
  const id = nextId++;
  return new Promise<Extract<Reply, { type: "done" }>>((resolve, reject) => {
    pending.set(id, { resolve, reject, onProgress });
    getWorker().postMessage({ id, ...body }, transfer);
  });
}

export const speechModelReady = () => ready;

/**
 * What the speech model is running on, once it has run: "webgpu" is the
 * graphics card, "wasm" the processor, which is several times slower. Null
 * until the first reply comes back.
 */
export const speechDevice = () => runningOn;

/** Short, for the step the journalist is watching. */
export const deviceNote = (d: "webgpu" | "wasm" | null) => (d === "wasm" ? "on the processor, slower" : d === "webgpu" ? "on the graphics card" : null);

/**
 * The speech model's failures arrive as library text (an ONNX run, a lost
 * graphics device). Say what happened instead, and what to do about it.
 */
export function speechError(message: string): string {
  if (isDeviceLost(message))
    return "The graphics card dropped the speech model part-way through. Reload the page and start the job again; it will finish on the processor if the card keeps failing.";
  if (/network|fetch|load model|failed to load|status 4\d\d|status 5\d\d/i.test(message)) return "Couldn't download the speech model. Check the connection and try again.";
  if (/out of memory|allocation failed|RangeError/i.test(message)) return "The browser ran out of memory for the speech model. Close other tabs and try again.";
  return message;
}

/** Downloads the model if needed (about 250-400 MB the first time; cached after). */
export async function loadSpeechModel(onProgress?: (p: DownloadProgress) => void): Promise<void> {
  await send({ type: "load" }, [], onProgress);
}

export function onModelProgress(fn: (p: DownloadProgress) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * Word-timed transcript of 16 kHz mono audio. Whisper gives up on stretches with
 * long pauses, so the audio goes in pieces cut in the pauses, trimmed to the
 * speech. A piece that comes back with far fewer words than it has speech is
 * split at its longest pause and transcribed again.
 */

/**
 * Longest piece, in seconds. Whisper's encoder always reads a 30-second window
 * whatever it is given, so a 15-second piece costs a full window and spends
 * half of it on padding: filling the window instead roughly halves the number
 * of runs, and with them the time this takes.
 *
 * It sat at 15 because 25-second pieces once dropped a key soundbite from a
 * test package. The net below (a piece with too few words for its speech is
 * split at its longest pause and run again), the second pass over speech with
 * no words, and suspectWords in segments.ts all post-date that, and each
 * catches the way long pieces fail. 28 leaves a little room under the window.
 *
 * Worth re-checking against a real package if a soundbite ever goes missing:
 * dropping this back to 15 is the first thing to try.
 */
export const MAX_PIECE_SECONDS = 28;

export const MIN_WORDS_PER_VOICED_SECOND = 1.2;
const MAX_SPLITS = 3;

/**
 * `maxPiece` is here so the piece length can be checked against real footage:
 * transcribe the same file at two lengths and compare the transcripts, which is
 * the only way to tell whether Whisper is dropping speech. The app never passes
 * it; leave it alone outside that test.
 */
export async function transcribeWords(audio: Float32Array, env: EnvelopeData, onPiece?: (done: number, total: number) => void, maxPiece = MAX_PIECE_SECONDS): Promise<Word[]> {
  const duration = audio.length / SAMPLE_RATE;
  const thr = speechThreshold(env, duration);
  const queue: { a: number; b: number; depth: number }[] = speechSegments(env, duration, maxPiece).map(([a, b]) => ({ a, b, depth: 0 }));
  const words: Word[] = [];
  while (queue.length) {
    const piece = queue.shift()!;
    const span = trimToSpeech(env, piece.a, piece.b, thr);
    if (span) {
      const [a, b] = span;
      const slice = audio.slice(Math.floor(a * SAMPLE_RATE), Math.ceil(b * SAMPLE_RATE));
      const r = await send({ type: "transcribe", audio: slice, words: true }, [slice.buffer]);
      const got = (r.words ?? []).filter((w) => w.t + a < b + 0.2).map((w) => ({ t: Math.round((w.t + a) * 100) / 100, w: w.w }));
      const voiced = voicedSeconds(env, a, b, thr);
      if (got.length < MIN_WORDS_PER_VOICED_SECOND * voiced && piece.depth < MAX_SPLITS && b - a > 2) {
        const mid = splitPoint(env, a, b, thr);
        queue.unshift({ a: piece.a, b: mid, depth: piece.depth + 1 }, { a: mid, b: piece.b, depth: piece.depth + 1 });
        continue;
      }
      words.push(...got);
    }
    onPiece?.(piece.b, duration); // seconds of audio done so far
  }
  // Second pass: any stretch of speech still without words gets transcribed on its own.
  for (const [ga, gb] of missedSpeech(env, words, thr, duration)) {
    // Give Whisper a little context either side, but keep only words inside the gap.
    const a = Math.max(0, ga - 0.6);
    const b = Math.min(duration, gb + 0.6);
    const slice = audio.slice(Math.floor(a * SAMPLE_RATE), Math.ceil(b * SAMPLE_RATE));
    const r = await send({ type: "transcribe", audio: slice, words: true }, [slice.buffer]);
    for (const w of r.words ?? []) {
      const t = Math.round((w.t + a) * 100) / 100;
      if (t >= ga - 0.25 && t < gb && !words.some((x) => Math.abs(x.t - t) < 0.2)) words.push({ t, w: w.w });
    }
  }
  onPiece?.(duration, duration);
  return joinWordPieces(words.sort((x, y) => x.t - y.t));
}

/** Plain text, for the microphone buttons. */
export async function transcribeText(audio: Float32Array, onProgress?: (p: DownloadProgress) => void): Promise<string> {
  const copy = audio.slice();
  const r = await send({ type: "transcribe", audio: copy, words: false }, [copy.buffer], onProgress);
  return r.text ?? "";
}
