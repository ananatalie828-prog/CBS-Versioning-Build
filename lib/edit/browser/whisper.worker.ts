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

export const MODEL = "onnx-community/whisper-small.en_timestamped";

type In =
  | { id: number; type: "load" }
  | { id: number; type: "transcribe"; audio: Float32Array; words: boolean };

let asr: Promise<AutomaticSpeechRecognitionPipeline> | null = null;
let device: "webgpu" | "wasm" = "wasm";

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
    device = (await hasWebGpu()) ? "webgpu" : "wasm";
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
      device = "wasm";
      return await make("wasm");
    }
  })();
  return asr;
}

self.onmessage = async (e: MessageEvent<In>) => {
  const msg = e.data;
  try {
    const model = await load(msg.id);
    if (msg.type === "load") {
      self.postMessage({ id: msg.id, type: "done", device });
      return;
    }
    if (msg.words) {
      // Pieces arrive at most 25 s long (cut in pauses), so each fits one 30 s window: no chunk merging.
      const out = (await model(msg.audio, { return_timestamps: "word" })) as { chunks?: { text: string; timestamp: [number, number | null] }[] };
      const words = (out.chunks ?? []).map((c) => ({ t: Math.round(c.timestamp[0] * 100) / 100, w: c.text.trim() })).filter((w) => w.w);
      self.postMessage({ id: msg.id, type: "done", words, device });
    } else {
      const out = (await model(msg.audio, { chunk_length_s: 30, stride_length_s: 5 })) as { text: string };
      self.postMessage({ id: msg.id, type: "done", text: out.text.trim(), device });
    }
  } catch (err) {
    self.postMessage({ id: msg.id, type: "error", message: err instanceof Error ? err.message : String(err) });
  }
};
