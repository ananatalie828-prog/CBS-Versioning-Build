/// <reference lib="webworker" />
/**
 * Whisper in the browser, off the main thread. The model is downloaded once
 * from Hugging Face and kept in the browser's cache. Audio never leaves the
 * computer: it's transcribed here.
 *
 * Model: Whisper small (English), the same size used for the first test reel, in a
 * build that returns word timings.
 */
import { pipeline, type AutomaticSpeechRecognitionPipeline } from "@huggingface/transformers";
import { isDeviceLost } from "./gpu";

export const MODEL = "onnx-community/whisper-small.en_timestamped";

type In =
  | { id: number; type: "load" }
  | { id: number; type: "transcribe"; audio: Float32Array; words: boolean };

let asr: Promise<AutomaticSpeechRecognitionPipeline> | null = null;
let device: "webgpu" | "wasm" = "wasm";
/** Set once the graphics card has let us down, so the rest of the job doesn't try it again. */
let gpuRuledOut = false;

async function hasWebGpu(): Promise<boolean> {
  try {
    const gpu = (self.navigator as unknown as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
    return Boolean(gpu && (await gpu.requestAdapter()));
  } catch {
    return false;
  }
}

function load(id: number) {
  asr ??= (async () => {
    device = !gpuRuledOut && (await hasWebGpu()) ? "webgpu" : "wasm";
    const progress = (p: { status?: string; file?: string; loaded?: number; total?: number }) => {
      if (p.status === "progress" && p.file && p.total) self.postMessage({ id, type: "progress", file: p.file, loaded: p.loaded ?? 0, total: p.total });
    };
    const make = (dev: "webgpu" | "wasm") =>
      pipeline("automatic-speech-recognition", MODEL, {
        device: dev,
        // WebGPU runs half-precision; the CPU path uses 8-bit. Both about 250-400 MB, downloaded once.
        dtype: dev === "webgpu" ? { encoder_model: "fp16", decoder_model_merged: "q4" } : { encoder_model: "q8", decoder_model_merged: "q8" },
        progress_callback: progress,
      }) as Promise<AutomaticSpeechRecognitionPipeline>;
    try {
      return await make(device);
    } catch (err) {
      if (device !== "webgpu") throw err;
      gpuRuledOut = true;
      device = "wasm";
      return await make("wasm");
    }
  })().catch((err) => {
    // Don't keep a failed load: without this every later job in the tab fails the same way.
    asr = null;
    throw err;
  });
  return asr;
}

/**
 * Runs the model, and when the graphics card dies mid-run, loads it again on
 * the CPU and runs that piece again. The loaded model holds the dead device, so
 * without this the first failure kills every piece after it until the page is
 * reloaded.
 */
async function run<T>(id: number, call: (m: AutomaticSpeechRecognitionPipeline) => Promise<T>): Promise<T> {
  const model = await load(id);
  try {
    return await call(model);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (device !== "webgpu" || !isDeviceLost(message)) throw err;
    gpuRuledOut = true;
    asr = null;
    await (model as { dispose?: () => Promise<void> }).dispose?.().catch(() => {});
    return await call(await load(id));
  }
}

self.onmessage = async (e: MessageEvent<In>) => {
  const msg = e.data;
  try {
    if (msg.type === "load") {
      await load(msg.id);
      self.postMessage({ id: msg.id, type: "done", device });
      return;
    }
    if (msg.words) {
      // Pieces arrive under 30 s long (cut in pauses: MAX_PIECE_SECONDS in whisper.ts), so each fits
      // one window and no chunk merging happens here.
      const out = (await run(msg.id, (m) => m(msg.audio, { return_timestamps: "word" }))) as { chunks?: { text: string; timestamp: [number, number | null] }[] };
      const words = (out.chunks ?? []).map((c) => ({ t: Math.round(c.timestamp[0] * 100) / 100, w: c.text.trim() })).filter((w) => w.w);
      self.postMessage({ id: msg.id, type: "done", words, device });
    } else {
      const out = (await run(msg.id, (m) => m(msg.audio, { chunk_length_s: 30, stride_length_s: 5 }))) as { text: string };
      self.postMessage({ id: msg.id, type: "done", text: out.text.trim(), device });
    }
  } catch (err) {
    self.postMessage({ id: msg.id, type: "error", message: err instanceof Error ? err.message : String(err) });
  }
};
