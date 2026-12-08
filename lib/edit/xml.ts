import type { Cut } from "./cut";
import { usableFolder } from "./folder";
import { logoMotion, type Logo } from "../station-logo";
import { SEQUENCE, type Caption, type PlanBeat, type SourceInfo } from "./types";

/**
 * Writes the cut as an FCP7 XML (xmeml v4) sequence that Premiere Pro imports.
 * Ported from the generator used for the first test reel. Two conventions were
 * confirmed by a Premiere import on 20261114: Center "horiz" is the offset in
 * sequence pixels divided by the source width, and pan keyframes count frames
 * from the clip's start. Clips point at the full-quality originals by name, so
 * the reel is cut from them, not from the small proxy the browser read. Where
 * the originals are comes from the folder in the brief (see pathUrl).
 */

export interface XmlInput {
  name: string;
  cut: Cut;
  beats: PlanBeat[];
  sources: SourceInfo[];
  captions: Caption[];
  /** The words confirmed in the Words step, by beat number, for the beat markers. Without them the markers quote the plan. */
  lines?: Record<number, string>;
  /** size is the font size in sequence pixels, the same 64 the preview draws. */
  captionStyle?: { font: string; size: number; bold: boolean; vert: number };
  /** The station's logos, each on its own track above the captions for the whole reel, a later one above an earlier one. */
  logos?: Logo[];
  /** The folder on the edit computer the logos' PNGs are in. Blank: the XML names the files only. */
  logoFolder?: string;
}

/**
 * Premiere draws an FCP7 Text generator about 4 times bigger than its Size in this
 * 1080x1920 sequence. Measured from a Premiere screenshot on 20261129: Size 64 was drawn
 * as a 254 px font and ran off both sides. So the XML writes Size as the caption's font
 * size in sequence pixels divided by 4. A second import the same day confirmed the
 * captions fit the frame.
 */
export const PREMIERE_TEXT_SCALE = 4;

/** Text generator Size for a caption drawn at a `px` font size in sequence pixels (as in the preview). */
export const titleSize = (px: number) => Math.round((px / PREMIERE_TEXT_SCALE) * 10) / 10;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const num = (x: number) => String(Math.round(x * 1e6) / 1e6);

/** FCP7 rate for a frame rate: 29.97 is timebase 30 with NTSC on; 30 is timebase 30 with it off. */
export function rateOf(fpsIn: number) {
  const timebase = Math.round(fpsIn);
  const ntsc = Math.abs(fpsIn - (timebase * 1000) / 1001) < 0.01;
  return { fps: ntsc ? (timebase * 1000) / 1001 : timebase, timebase, ntsc };
}

/** The sequence runs at the first video source's rate (the package, usually 29.97). */
export function sequenceRate(sources: SourceInfo[]) {
  return rateOf(sources.find((s) => s.hasVideo)?.fps ?? 29.97);
}

/**
 * Where Premiere should look for a source's original, or null when the brief
 * gave no folder (or one that can't work). With a blank folder this used to
 * return "file://localhost/name": an absolute path to the root of the disk,
 * where the footage never is. An address that is certain to be wrong is worse
 * than none, so the XML now leaves <pathurl> out and names the file only.
 * How Premiere treats a file with no <pathurl> has not been checked in Premiere.
 */
export function pathUrl(s: SourceInfo): string | null {
  return fileUrl(s.originalFolder, s.originalName);
}

/** A file in a folder as a pathurl, or null when the folder is blank or can't be right. */
export function fileUrl(folderInput: string | undefined, name: string): string | null {
  const folder = usableFolder(folderInput ?? "", [name]);
  if (!folder) return null;
  const path = `${folder}/${name}`;
  return "file://localhost" + path.split("/").map(encodeURIComponent).join("/");
}

/** Scale (percent) that fills the 9:16 frame, times the shot's zoom. */
export function fillScale(s: SourceInfo, zoom: number): number {
  return Math.max(SEQUENCE.width / s.width, SEQUENCE.height / s.height) * 100 * zoom;
}

/** Scale (percent) that shows the whole source frame inside 9:16 ("fit"): a 16:9 shot spans the width. */
export function fitScale(s: SourceInfo): number {
  return Math.min(SEQUENCE.width / s.width, SEQUENCE.height / s.height) * 100;
}

/** Scale and Center horiz for a clip, whichever way it's framed. */
export function placement(c: { fit?: "fill" | "fit"; zoom: number; cx: number; cx_end: number | null }, s: SourceInfo) {
  if (c.fit === "fit") return { scale: fitScale(s), h0: 0, h1: null as number | null };
  const scale = fillScale(s, c.zoom);
  return { scale, h0: horiz(c.cx, scale, s), h1: c.cx_end == null ? null : horiz(c.cx_end, scale, s) };
}

/** Premiere's Center horiz for a subject at cx (fraction of source width), kept inside the frame. */
export function horiz(cx: number, scalePct: number, s: SourceInfo): number {
  const visible = SEQUENCE.width / (scalePct / 100) / s.width; // share of the source width on screen
  const half = Math.min(0.5, visible / 2);
  const c = Math.min(1 - half, Math.max(half, cx));
  return Math.round((0.5 - c) * (scalePct / 100) * 1e6) / 1e6;
}

class X {
  out: string[] = [];
  private depth = 0;
  open(tag: string, attrs: Record<string, string> = {}) {
    const a = Object.entries(attrs)
      .map(([k, v]) => ` ${k}="${esc(v)}"`)
      .join("");
    this.out.push(`${"  ".repeat(this.depth)}<${tag}${a}>`);
    this.depth++;
  }
  close(tag: string) {
    this.depth--;
    this.out.push(`${"  ".repeat(this.depth)}</${tag}>`);
  }
  leaf(tag: string, value: string | number, attrs: Record<string, string> = {}) {
    const a = Object.entries(attrs)
      .map(([k, v]) => ` ${k}="${esc(v)}"`)
      .join("");
    this.out.push(`${"  ".repeat(this.depth)}<${tag}${a}>${esc(String(value))}</${tag}>`);
  }
  empty(tag: string, attrs: Record<string, string>) {
    const a = Object.entries(attrs)
      .map(([k, v]) => ` ${k}="${esc(v)}"`)
      .join("");
    this.out.push(`${"  ".repeat(this.depth)}<${tag}${a}/>`);
  }
}

/**
 * A logo: one still, the whole length of the reel, on its own video track
 * above the captions, with Basic Motion for its size and place and Opacity for
 * how faint it is. The file is the PNG from the Station style page, named as
 * it was downloaded. None of this has been checked in Premiere yet: whether it
 * takes the still this way, places and fades it as the preview does, and where
 * it looks when there's no folder.
 */
function logoTrack(x: X, logo: Logo, n: number, folder: string, total: number, rate: () => void) {
  const { scale, horiz, vert } = logoMotion(logo, SEQUENCE);
  x.open("track");
  x.open("clipitem", { id: `clipitem-logo-${n}` });
  x.leaf("name", logo.fileName);
  x.leaf("enabled", "TRUE");
  x.leaf("duration", total);
  rate();
  x.leaf("start", 0);
  x.leaf("end", total);
  x.leaf("in", 0);
  x.leaf("out", total);
  x.open("file", { id: `file-logo-${n}` });
  x.leaf("name", logo.fileName);
  const url = fileUrl(folder, logo.fileName);
  if (url) x.leaf("pathurl", url);
  rate();
  x.leaf("duration", total);
  x.open("media");
  x.open("video");
  x.open("samplecharacteristics");
  x.leaf("width", logo.width);
  x.leaf("height", logo.height);
  x.leaf("anamorphic", "FALSE");
  x.leaf("pixelaspectratio", "square");
  x.leaf("fielddominance", "none");
  x.close("samplecharacteristics");
  x.close("video");
  x.close("media");
  x.close("file");
  const effect = (name: string, id: string, params: () => void) => {
    x.open("filter");
    x.open("effect");
    x.leaf("name", name);
    x.leaf("effectid", id);
    x.leaf("effectcategory", "motion");
    x.leaf("effecttype", "motion");
    x.leaf("mediatype", "video");
    params();
    x.close("effect");
    x.close("filter");
  };
  effect("Basic Motion", "basic", () => {
    x.open("parameter", { authoringApp: "PremierePro" });
    x.leaf("parameterid", "scale");
    x.leaf("name", "Scale");
    x.leaf("valuemin", 0);
    x.leaf("valuemax", 1000);
    x.leaf("value", num(scale));
    x.close("parameter");
    x.open("parameter", { authoringApp: "PremierePro" });
    x.leaf("parameterid", "center");
    x.leaf("name", "Center");
    x.open("value");
    x.leaf("horiz", num(horiz));
    x.leaf("vert", num(vert));
    x.close("value");
    x.close("parameter");
  });
  effect("Opacity", "opacity", () => {
    x.open("parameter", { authoringApp: "PremierePro" });
    x.leaf("parameterid", "opacity");
    x.leaf("name", "opacity");
    x.leaf("valuemin", 0);
    x.leaf("valuemax", 100);
    x.leaf("value", num(logo.opacity * 100));
    x.close("parameter");
  });
  x.close("clipitem");
  x.close("track");
}

/** How the caption titles are set: the reel's font, at the 64 px the preview draws. */
export const CAPTION_TITLE = { font: "Arial", size: 64, bold: true, vert: 0.18 } as const;

export function buildXml(input: XmlInput): string {
  const { cut, sources } = input;
  const style = input.captionStyle ?? CAPTION_TITLE;
  const seq = sequenceRate(sources);
  const { fps } = seq;
  const byId = new Map(sources.map((s) => [s.id, s]));
  const f = (t: number) => Math.round(t * fps);
  const total = f(cut.duration);
  const x = new X();
  type Rate = { fps: number; timebase: number; ntsc: boolean };
  // Each file keeps its own rate (an iPhone records 30 fps, a package is 29.97); the sequence uses its own.
  const srcRate = (s: SourceInfo): Rate => rateOf(s.fps);
  const rate = (r: Rate = seq) => {
    x.open("rate");
    x.leaf("timebase", r.timebase);
    x.leaf("ntsc", r.ntsc ? "TRUE" : "FALSE");
    x.close("rate");
  };
  const timecode = (r: Rate = seq) => {
    x.open("timecode");
    rate(r);
    x.leaf("string", "00:00:00:00");
    x.leaf("frame", 0);
    x.leaf("displayformat", "NDF");
    x.close("timecode");
  };
  const written = new Set<string>();
  const fileEl = (s: SourceInfo) => {
    const id = `file-${s.id}`;
    if (written.has(id)) return x.empty("file", { id });
    written.add(id);
    const r = srcRate(s);
    x.open("file", { id });
    x.leaf("name", s.originalName);
    const url = pathUrl(s);
    if (url) x.leaf("pathurl", url);
    rate(r);
    x.leaf("duration", Math.round(s.duration * r.fps));
    timecode(r);
    x.open("media");
    if (s.hasVideo) {
      x.open("video");
      x.open("samplecharacteristics");
      rate(r);
      x.leaf("width", s.width);
      x.leaf("height", s.height);
      x.leaf("anamorphic", "FALSE");
      x.leaf("pixelaspectratio", "square");
      x.leaf("fielddominance", "none");
      x.close("samplecharacteristics");
      x.close("video");
    }
    x.open("audio");
    x.open("samplecharacteristics");
    x.leaf("depth", 16);
    x.leaf("samplerate", s.audioRate);
    x.close("samplecharacteristics");
    x.leaf("channelcount", s.audioChannels);
    x.close("audio");
    x.close("media");
    x.close("file");
  };
  /** start/end are sequence frames; in/out are frames of the file at its own rate. Returns the clip's length in file frames. */
  const clipHead = (id: string, label: string, s: SourceInfo, start: number, end: number, srcInSec: number): number => {
    const r = srcRate(s);
    const inF = Math.round(srcInSec * r.fps);
    const len = Math.max(1, Math.round(((end - start) / fps) * r.fps));
    x.open("clipitem", { id });
    x.leaf("name", label);
    x.leaf("enabled", "TRUE");
    x.leaf("duration", Math.round(s.duration * r.fps));
    rate(r);
    x.leaf("start", start);
    x.leaf("end", end);
    x.leaf("in", inF);
    x.leaf("out", inF + len);
    fileEl(s);
    return len;
  };

  x.out.push('<?xml version="1.0" encoding="UTF-8"?>', "<!DOCTYPE xmeml>");
  x.open("xmeml", { version: "4" });
  x.open("sequence", { id: "sequence-1" });
  x.leaf("name", input.name);
  x.leaf("duration", total);
  rate();
  timecode();
  for (const b of cut.beats) {
    const beat = input.beats.find((p) => p.n === b.n);
    x.open("marker");
    x.leaf("name", `${b.n} ${beat?.audio.speaker ?? ""}`.trim());
    x.leaf("comment", input.lines?.[b.n] ?? beat?.audio.text ?? "");
    x.leaf("in", f(b.reel_in));
    x.leaf("out", -1);
    x.close("marker");
  }
  x.open("media");

  // Video: picture on V1, captions on V2
  x.open("video");
  x.open("format");
  x.open("samplecharacteristics");
  rate();
  x.leaf("width", SEQUENCE.width);
  x.leaf("height", SEQUENCE.height);
  x.leaf("anamorphic", "FALSE");
  x.leaf("pixelaspectratio", "square");
  x.leaf("fielddominance", "none");
  x.close("samplecharacteristics");
  x.close("format");
  x.open("track");
  cut.video.forEach((c, i) => {
    const s = byId.get(c.source);
    if (!s) return;
    const start = f(c.reel_in);
    const end = f(c.reel_out);
    if (end <= start) return;
    const len = clipHead(`clipitem-v${i + 1}`, c.label, s, start, end, c.src_in);
    const { scale, h0, h1 } = placement(c, s);
    x.open("filter");
    x.open("effect");
    x.leaf("name", "Basic Motion");
    x.leaf("effectid", "basic");
    x.leaf("effectcategory", "motion");
    x.leaf("effecttype", "motion");
    x.leaf("mediatype", "video");
    x.open("parameter", { authoringApp: "PremierePro" });
    x.leaf("parameterid", "scale");
    x.leaf("name", "Scale");
    x.leaf("valuemin", 0);
    x.leaf("valuemax", 1000);
    x.leaf("value", num(scale));
    x.close("parameter");
    x.open("parameter", { authoringApp: "PremierePro" });
    x.leaf("parameterid", "center");
    x.leaf("name", "Center");
    x.open("value");
    x.leaf("horiz", num(h0));
    x.leaf("vert", 0);
    x.close("value");
    if (h1 != null) {
      for (const [when, h] of [
        [0, h0],
        [len, h1],
      ] as const) {
        x.open("keyframe");
        x.leaf("when", when);
        x.open("value");
        x.leaf("horiz", num(h));
        x.leaf("vert", 0);
        x.close("value");
        x.close("keyframe");
      }
    }
    x.close("parameter");
    x.close("effect");
    x.close("filter");
    x.close("clipitem");
  });
  x.close("track");
  if (input.captions.length) {
    x.open("track");
    input.captions.forEach((cap, i) => {
      const start = f(cap.in);
      const end = f(cap.out);
      if (end <= start) return;
      x.open("generatoritem", { id: `caption-${i + 1}` });
      x.leaf("name", cap.text);
      x.leaf("duration", end - start);
      rate();
      x.leaf("in", 0);
      x.leaf("out", end - start);
      x.leaf("start", start);
      x.leaf("end", end);
      x.leaf("enabled", "TRUE");
      x.leaf("anamorphic", "FALSE");
      x.leaf("alphatype", "black");
      x.open("effect");
      x.leaf("name", "Text");
      x.leaf("effectid", "Text");
      x.leaf("effectcategory", "Text");
      x.leaf("effecttype", "generator");
      x.leaf("mediatype", "video");
      const param = (id: string, name: string, body: () => void) => {
        x.open("parameter");
        x.leaf("parameterid", id);
        x.leaf("name", name);
        body();
        x.close("parameter");
      };
      const range = (min: number, max: number) => {
        x.leaf("valuemin", min);
        x.leaf("valuemax", max);
      };
      const choices = (list: [string, number][]) => {
        x.open("valuelist");
        for (const [label, v] of list) {
          x.open("valueentry");
          x.leaf("name", label);
          x.leaf("value", v);
          x.close("valueentry");
        }
        x.close("valuelist");
      };
      param("str", "Text", () => x.leaf("value", cap.text));
      param("fontname", "Font", () => x.leaf("value", style.font));
      param("fontsize", "Size", () => {
        range(0, 1000);
        x.leaf("value", titleSize(style.size));
      });
      param("fontstyle", "Style", () => {
        range(1, 4);
        choices([
          ["Plain", 1],
          ["Bold", 2],
          ["Italic", 3],
          ["Bold/Italic", 4],
        ]);
        x.leaf("value", style.bold ? 2 : 1);
      });
      param("fontalign", "Alignment", () => {
        range(1, 3);
        choices([
          ["Left", 1],
          ["Center", 2],
          ["Right", 3],
        ]);
        x.leaf("value", 2);
      });
      param("fontcolor", "Font Color", () => {
        x.open("value");
        for (const k of ["alpha", "red", "green", "blue"]) x.leaf(k, 255);
        x.close("value");
      });
      param("origin", "Origin", () => {
        x.open("value");
        x.leaf("horiz", 0);
        x.leaf("vert", style.vert);
        x.close("value");
      });
      param("fonttrack", "Tracking", () => {
        range(-200, 200);
        x.leaf("value", 1);
      });
      param("leading", "Leading", () => {
        range(-100, 100);
        x.leaf("value", 0);
      });
      param("aspect", "Aspect", () => {
        range(0.1, 5);
        x.leaf("value", 1);
      });
      param("autokern", "Auto Kerning", () => x.leaf("value", "TRUE"));
      param("subpixel", "Use Subpixel", () => x.leaf("value", "TRUE"));
      x.close("effect");
      x.open("sourcetrack");
      x.leaf("mediatype", "video");
      x.close("sourcetrack");
      x.close("generatoritem");
    });
    x.close("track");
  }
  if (total > 0) (input.logos ?? []).forEach((l, i) => logoTrack(x, l, i + 1, input.logoFolder ?? "", total, rate));
  x.close("video");

  // Audio: channel 1 and 2 on their own tracks, as in the first test reel's XML
  x.open("audio");
  x.leaf("numOutputChannels", 2);
  x.open("format");
  x.open("samplecharacteristics");
  x.leaf("depth", 16);
  x.leaf("samplerate", 48000);
  x.close("samplecharacteristics");
  x.close("format");
  for (const ch of [1, 2]) {
    x.open("track");
    cut.audio.forEach((c, i) => {
      const s = byId.get(c.source);
      if (!s || (ch === 2 && s.audioChannels < 2)) return;
      const start = f(c.reel_in);
      const end = f(c.reel_out);
      if (end <= start) return;
      clipHead(`clipitem-a${ch}-${i + 1}`, c.label, s, start, end, c.src_in);
      x.open("sourcetrack");
      x.leaf("mediatype", "audio");
      x.leaf("trackindex", ch);
      x.close("sourcetrack");
      x.close("clipitem");
    });
    x.close("track");
  }
  x.close("audio");
  x.close("media");
  x.close("sequence");
  x.close("xmeml");
  return x.out.join("\n") + "\n";
}
