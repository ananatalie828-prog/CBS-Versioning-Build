/**
 * A video decoder for interlaced H.264 in Chrome, which can't decode it through mediabunny 1.66 (found 20261215 in
 * Chrome 157 on three packages; the same code is in 1.66.7).
 *
 * In these files each packet holds both fields of a frame, the second after its own access unit delimiter.
 * mediabunny's fix-up of the first packet on Chromium takes a second delimiter for the end of the packet, so Chrome
 * gets half a picture and stops with "Decoding error". The shot finder, the frame check and the preview then fall
 * back to seeking a hidden video, about 30 times slower (7 s against 225 s for one frame check).
 *
 * This decoder hands Chrome each packet whole. Everything that isn't interlaced H.264 on Chromium keeps mediabunny's
 * own decoder. Frames keep Chrome's own timestamps.
 */
import { CustomVideoDecoder, registerDecoder, VideoSample, type EncodedPacket, type VideoCodec } from "mediabunny";

const AUD = 9;

/** Each NAL unit of a packet whose units are length-prefixed (MP4), as [start, length] after the prefix. */
export function nalUnits(data: Uint8Array, lengthSize: number): [number, number][] {
  const out: [number, number][] = [];
  let i = 0;
  while (i + lengthSize <= data.length) {
    let n = 0;
    for (let k = 0; k < lengthSize; k++) n = n * 256 + data[i + k];
    i += lengthSize;
    if (n === 0 || i + n > data.length) break;
    out.push([i, n]);
    i += n;
  }
  return out;
}

/**
 * The first packet after the decoder starts or flushes, cleaned the way mediabunny does for Chrome's key-frame check,
 * but never cut short: NAL units before the first delimiter go (mediabunny issue 396), as do types 20 to 31
 * (crbug 470109459). A delimiter after picture data starts the second field, so it stays, with all that follows.
 */
export function wholeFirstPacket(data: Uint8Array, lengthSize: number): Uint8Array {
  const keep: [number, number][] = [];
  let pictures = false;
  for (const [start, n] of nalUnits(data, lengthSize)) {
    const type = data[start] & 31;
    if (type === AUD && !pictures) keep.length = 0;
    pictures ||= type >= 1 && type <= 5;
    if (type < 20) keep.push([start, n]);
  }
  const out = new Uint8Array(keep.reduce((sum, [, n]) => sum + lengthSize + n, 0));
  let o = 0;
  for (const [start, n] of keep) {
    for (let k = lengthSize - 1, v = n; k >= 0; k--, v = Math.floor(v / 256)) out[o + k] = v & 255;
    out.set(data.subarray(start, start + n), o + lengthSize);
    o += lengthSize + n;
  }
  return out;
}

function bytes(b: AllowSharedBufferSource): Uint8Array {
  return ArrayBuffer.isView(b) ? new Uint8Array(b.buffer, b.byteOffset, b.byteLength) : new Uint8Array(b);
}

/** The NAL length size and first SPS from an MP4's avcC record (the decoder config's description). */
export function avcRecord(description: AllowSharedBufferSource): { lengthSize: number; sps: Uint8Array } | null {
  const d = bytes(description);
  if (d.length < 8 || d[0] !== 1 || (d[5] & 31) === 0) return null;
  const n = (d[6] << 8) | d[7];
  if (8 + n > d.length) return null;
  return { lengthSize: (d[4] & 3) + 1, sps: d.subarray(8, 8 + n) };
}

/** Whether an H.264 SPS (with its NAL header byte) says the video is interlaced: frame_mbs_only_flag is 0. */
export function spsInterlaced(sps: Uint8Array): boolean | null {
  // Emulation prevention: 00 00 03 in the stream stands for 00 00.
  const raw: number[] = [];
  for (let i = 1, zeros = 0; i < sps.length; i++) {
    if (zeros >= 2 && sps[i] === 3) { zeros = 0; continue; }
    raw.push(sps[i]);
    zeros = sps[i] === 0 ? zeros + 1 : 0;
  }
  let bit = 0;
  const u1 = () => {
    if (bit >= raw.length * 8) throw new RangeError("SPS ended early");
    const v = (raw[bit >> 3] >> (7 - (bit & 7))) & 1;
    bit++;
    return v;
  };
  const u = (n: number) => { let v = 0; for (let k = 0; k < n; k++) v = v * 2 + u1(); return v; };
  const ue = () => { let zeros = 0; while (u1() === 0) zeros++; return 2 ** zeros - 1 + u(zeros); };
  const se = () => { const k = ue(); return k % 2 ? (k + 1) / 2 : -k / 2; };
  try {
    const profile = u(8);
    u(16); // constraint flags, level
    ue(); // seq_parameter_set_id
    if ([100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134, 135].includes(profile)) {
      const chroma = ue();
      if (chroma === 3) u1();
      ue(); ue(); u1(); // bit depths, qpprime_y_zero_transform_bypass
      if (u1()) {
        for (let i = 0; i < (chroma === 3 ? 12 : 8); i++) {
          if (!u1()) continue;
          let last = 8, next = 8;
          for (let j = 0; j < (i < 6 ? 16 : 64); j++) {
            if (next !== 0) next = (last + se() + 256) % 256;
            last = next === 0 ? last : next;
          }
        }
      }
    }
    ue(); // log2_max_frame_num_minus4
    const poc = ue();
    if (poc === 0) ue();
    else if (poc === 1) {
      u1(); se(); se();
      for (let n = ue(), k = 0; k < n; k++) se();
    }
    ue(); u1(); ue(); ue(); // max_num_ref_frames, gaps, width, height
    return u1() === 0;
  } catch {
    return null;
  }
}

function chromium(): boolean {
  return typeof navigator !== "undefined" && /Chrome\//.test(navigator.userAgent);
}

class WholeFieldsDecoder extends CustomVideoDecoder {
  private decoder: VideoDecoder | null = null;
  private lengthSize = 4;
  private first = true;
  private waiting: (() => void)[] = [];

  static override supports(codec: VideoCodec, config: VideoDecoderConfig): boolean {
    if (codec !== "avc" || !config.description || !chromium()) return false;
    const record = avcRecord(config.description);
    return Boolean(record && spsInterlaced(record.sps));
  }

  init() {
    this.lengthSize = avcRecord(this.config.description!)!.lengthSize;
    const wake = () => this.waiting.splice(0).forEach((f) => f());
    this.decoder = new VideoDecoder({
      output: (frame) => this.onSample(new VideoSample(frame)),
      error: (e) => { wake(); this.onError(e); },
    });
    this.decoder.addEventListener("dequeue", wake);
    const cs = this.config.colorSpace;
    this.decoder.configure({
      ...this.config,
      // As mediabunny does for interlaced H.264 on Chromium (crbug 456919096).
      hardwareAcceleration: "prefer-software",
      // As mediabunny does on Chromium: Chrome drops a colour space that is only partly filled in.
      colorSpace: { primaries: cs?.primaries ?? "bt709", matrix: cs?.matrix ?? "bt709", transfer: cs?.transfer ?? "bt709", fullRange: cs?.fullRange ?? false },
    });
  }

  async decode(packet: EncodedPacket) {
    const d = this.decoder!;
    if (this.first) {
      packet = packet.clone({ data: wholeFirstPacket(packet.data, this.lengthSize) });
      this.first = false;
    }
    d.decode(packet.toEncodedVideoChunk());
    // mediabunny paces itself on how many decode calls are pending; this keeps Chrome's own queue short too.
    while (d.state === "configured" && d.decodeQueueSize > 4) await new Promise<void>((r) => this.waiting.push(r));
  }

  async flush() {
    await this.decoder!.flush();
    this.first = true;
  }

  close() {
    if (this.decoder && this.decoder.state !== "closed") this.decoder.close();
    this.waiting.splice(0).forEach((f) => f());
  }
}

let registered = false;

/** Lets mediabunny use WholeFieldsDecoder for interlaced H.264 on Chromium. Safe to call more than once. */
export function registerWholeFieldsDecoder() {
  if (registered) return;
  registered = true;
  registerDecoder(WholeFieldsDecoder);
}
