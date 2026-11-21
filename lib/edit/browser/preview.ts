/**
 * Plays the cut in the browser and can record it as a review copy. It reads the
 * same proxy files, so it looks softer than the final export from Premiere. Each
 * clip waits for its picture and sound to be ready before the clock moves, so a
 * recording has no stutters at the cuts.
 */
import type { Cut, VideoClip, AudioClip } from "../cut";
import { horiz, fillScale } from "../xml";
import type { Caption, SourceInfo } from "../types";

export const PREVIEW_W = 540;
export const PREVIEW_H = 960;

interface Media {
  picture: HTMLVideoElement;
  sound: HTMLVideoElement;
  url: string;
}

const seekTo = (el: HTMLMediaElement, t: number) =>
  new Promise<void>((resolve) => {
    if (Math.abs(el.currentTime - t) < 0.02 && el.readyState >= 2) return resolve();
    const done = () => resolve();
    el.addEventListener("seeked", done, { once: true });
    setTimeout(done, 1500);
    el.currentTime = t;
  });

export class PreviewPlayer {
  private media = new Map<string, Media>();
  private ctx: CanvasRenderingContext2D;
  private raf = 0;
  private playing = false;
  private reel = 0; // current reel time
  private clockStart = 0; // performance.now() at reel = clockReel
  private clockReel = 0;
  private curV: VideoClip | null = null;
  private curA: AudioClip | null = null;
  private audioCtx: AudioContext | null = null;
  private audioDest: MediaStreamAudioDestinationNode | null = null;
  private recorder: MediaRecorder | null = null;
  onTime: (t: number) => void = () => {};
  onEnd: () => void = () => {};

  constructor(
    private canvas: HTMLCanvasElement,
    files: Map<string, File>,
    private sources: Map<string, SourceInfo>,
    private cut: Cut,
    private captions: Caption[],
  ) {
    canvas.width = PREVIEW_W;
    canvas.height = PREVIEW_H;
    this.ctx = canvas.getContext("2d")!;
    for (const [id, file] of files) {
      const url = URL.createObjectURL(file);
      const mk = (muted: boolean) => {
        const v = document.createElement("video");
        v.src = url;
        v.muted = muted;
        v.playsInline = true;
        // Two elements per clip: buffering every file in full up front adds up fast. They load as they're cued.
        v.preload = "metadata";
        v.crossOrigin = "anonymous";
        return v;
      };
      this.media.set(id, { picture: mk(true), sound: mk(false), url });
    }
    this.draw();
  }

  get duration() {
    return this.cut.duration;
  }

  private clipAt<T extends { reel_in: number; reel_out: number }>(list: T[], t: number): T | null {
    return list.find((c) => t >= c.reel_in && t < c.reel_out) ?? null;
  }

  /** Puts picture and sound for reel time t in place. Returns once both have seeked. */
  private async cue(t: number) {
    const v = this.clipAt(this.cut.video, t);
    const a = this.clipAt(this.cut.audio, t);
    const jobs: Promise<void>[] = [];
    if (v) jobs.push(seekTo(this.media.get(v.source)!.picture, v.src_in + (t - v.reel_in)));
    if (a) jobs.push(seekTo(this.media.get(a.source)!.sound, a.src_in + (t - a.reel_in)));
    for (const [id, m] of this.media) {
      if (id !== v?.source) m.picture.pause();
      if (id !== a?.source) m.sound.pause();
    }
    await Promise.all(jobs);
    this.curV = v;
    this.curA = a;
  }

  async play() {
    if (this.playing) return;
    if (this.reel >= this.cut.duration - 0.05) this.reel = 0;
    this.playing = true;
    await this.cue(this.reel);
    await this.startElements();
    this.clockReel = this.reel;
    this.clockStart = performance.now();
    this.tick();
  }

  private async startElements() {
    const ps: Promise<void>[] = [];
    if (this.curV) ps.push(this.media.get(this.curV.source)!.picture.play().catch(() => {}));
    if (this.curA) ps.push(this.media.get(this.curA.source)!.sound.play().catch(() => {}));
    await Promise.all(ps);
  }

  pause() {
    this.playing = false;
    cancelAnimationFrame(this.raf);
    for (const m of this.media.values()) {
      m.picture.pause();
      m.sound.pause();
    }
  }

  async seek(t: number) {
    const was = this.playing;
    this.pause();
    this.reel = Math.max(0, Math.min(this.cut.duration, t));
    await this.cue(this.reel);
    this.draw();
    this.onTime(this.reel);
    if (was) await this.play();
  }

  private tick = () => {
    if (!this.playing) return;
    this.reel = this.clockReel + (performance.now() - this.clockStart) / 1000;
    if (this.reel >= this.cut.duration) {
      this.reel = this.cut.duration;
      this.pause();
      this.draw();
      this.onTime(this.reel);
      this.onEnd();
      return;
    }
    const v = this.clipAt(this.cut.video, this.reel);
    const a = this.clipAt(this.cut.audio, this.reel);
    if (v !== this.curV || a !== this.curA) {
      // A cut: hold the clock while the next clip gets ready, so nothing stutters.
      const at = this.reel;
      this.pause();
      this.playing = true;
      if (this.recorder?.state === "recording") this.recorder.pause();
      void this.cue(at).then(async () => {
        if (!this.playing) return;
        await this.startElements();
        if (this.recorder?.state === "paused") this.recorder.resume();
        this.clockReel = at;
        this.clockStart = performance.now();
        this.raf = requestAnimationFrame(this.tick);
      });
      return;
    }
    this.draw();
    this.onTime(this.reel);
    this.raf = requestAnimationFrame(this.tick);
  };

  private draw() {
    const { ctx } = this;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, PREVIEW_W, PREVIEW_H);
    const v = this.curV ?? this.clipAt(this.cut.video, this.reel);
    if (v) {
      const el = this.media.get(v.source)!.picture;
      const src = this.sources.get(v.source);
      if (el.readyState >= 2 && src && el.videoWidth) {
        const f = (this.reel - v.reel_in) / Math.max(0.001, v.reel_out - v.reel_in);
        const cx = v.cx_end == null ? v.cx : v.cx + (v.cx_end - v.cx) * Math.min(1, Math.max(0, f));
        const scale = fillScale(src, v.zoom);
        const h = (src.height * scale) / 100 / 2; // canvas is half the 1080x1920 sequence
        const w = h * (el.videoWidth / el.videoHeight);
        const offset = (horiz(cx, scale, src) * src.width) / 2;
        ctx.drawImage(el, PREVIEW_W / 2 + offset - w / 2, PREVIEW_H / 2 - h / 2, w, h);
      }
    }
    const cap = this.captions.find((c) => this.reel >= c.in && this.reel < c.out);
    if (cap) {
      ctx.font = "bold 32px Arial, Helvetica, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.lineWidth = 5;
      ctx.strokeStyle = "rgba(0,0,0,0.9)";
      ctx.fillStyle = "#fff";
      const y = PREVIEW_H * 0.68;
      ctx.strokeText(cap.text, PREVIEW_W / 2, y);
      ctx.fillText(cap.text, PREVIEW_W / 2, y);
    }
  }

  /** Records the whole cut in real time. Resolves with the file and its extension. */
  async record(onProgress: (f: number) => void): Promise<{ blob: Blob; ext: string }> {
    this.pause();
    this.audioCtx ??= new AudioContext();
    this.audioDest ??= this.audioCtx.createMediaStreamDestination();
    for (const m of this.media.values()) {
      if (!(m.sound as HTMLVideoElement & { __routed?: boolean }).__routed) {
        const node = this.audioCtx.createMediaElementSource(m.sound);
        node.connect(this.audioDest);
        node.connect(this.audioCtx.destination);
        (m.sound as HTMLVideoElement & { __routed?: boolean }).__routed = true;
      }
    }
    await this.audioCtx.resume();
    const stream = new MediaStream([...this.canvas.captureStream(30).getVideoTracks(), ...this.audioDest.stream.getAudioTracks()]);
    const mime = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 4_000_000 } : undefined);
    this.recorder = rec;
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const stopped = new Promise<void>((r) => (rec.onstop = () => r()));
    const prevTime = this.onTime;
    const prevEnd = this.onEnd;
    this.onTime = (t) => {
      prevTime(t);
      onProgress(t / this.cut.duration);
    };
    const ended = new Promise<void>((r) => (this.onEnd = () => r()));
    await this.seek(0);
    rec.start(500);
    await this.play();
    await ended;
    rec.stop();
    await stopped;
    this.recorder = null;
    this.onTime = prevTime;
    this.onEnd = prevEnd;
    const type = rec.mimeType || mime || "video/webm";
    return { blob: new Blob(chunks, { type }), ext: type.includes("mp4") ? "mp4" : "webm" };
  }

  destroy() {
    this.pause();
    for (const m of this.media.values()) {
      m.picture.removeAttribute("src");
      m.sound.removeAttribute("src");
      URL.revokeObjectURL(m.url);
    }
    void this.audioCtx?.close();
  }
}
