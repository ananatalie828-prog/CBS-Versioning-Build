/**
 * Reads a file's sound for the transcript a piece at a time. Mediabunny reads
 * the file in small pieces instead of loading it whole, and each decoded piece
 * (about 20 ms) goes straight into the 16 kHz track, so neither the whole file
 * nor its full-rate sound is ever in memory at once.
 */
import { ALL_FORMATS, AudioBufferSink, BlobSource, Input, type InputAudioTrack } from "mediabunny";
import { MonoResampler } from "../resample";

/**
 * The soundtrack as one channel at `rate`, placed by time so it lines up with
 * the picture. Null if this browser can't decode the file's sound this way
 * (no WebCodecs audio, or a container Mediabunny doesn't read).
 */
export async function decodeInPieces(file: File, rate: number): Promise<{ samples: Float32Array; channels: number } | null> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const track = await decodableAudioTrack(input);
    if (!track) return null;
    const duration = await track.computeDuration();
    let resampler: MonoResampler | null = null;
    let channels = 0;
    for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers()) {
      resampler ??= new MonoResampler(buffer.sampleRate, rate, duration);
      if (buffer.sampleRate !== resampler.srcRate) return null; // the rate changed mid-file: let the browser's decoder handle it
      channels = Math.max(channels, buffer.numberOfChannels);
      const data: Float32Array[] = [];
      for (let c = 0; c < buffer.numberOfChannels; c++) data.push(buffer.getChannelData(c));
      resampler.push(data, timestamp);
    }
    const samples = resampler?.finish();
    return samples?.length ? { samples, channels } : null;
  } catch {
    return null;
  } finally {
    input.dispose();
  }
}

/** A phone recording can carry a spatial-audio track alongside the normal one: use one this browser can decode. */
async function decodableAudioTrack(input: Input): Promise<InputAudioTrack | null> {
  const primary = await input.getPrimaryAudioTrack();
  if (primary && (await primary.canDecode())) return primary;
  for (const t of await input.getAudioTracks()) if (await t.canDecode()) return t;
  return null;
}
