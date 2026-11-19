import type { Cut } from "./cut";
import { SEQUENCE, type Caption, type PlanBeat, type SourceInfo } from "./types";

/**
 * Writes the cut as an FCP7 XML (xmeml v4) sequence that Premiere Pro imports.
 * Ported from the generator used for the first test reel. Two conventions were
 * confirmed by a Premiere import on 20261114: Center "horiz" is the offset in
 * sequence pixels divided by the source width, and pan keyframes count frames
 * from the clip's start. Clips point at the full-quality originals by name, so
 * the reel is cut from them, not from the small proxy the browser read.
 */

export interface XmlInput {
  name: string;
  cut: Cut;
  beats: PlanBeat[];
  sources: SourceInfo[];
  captions: Caption[];
  captionStyle?: { font: string; size: number; bold: boolean; vert: number };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const num = (x: number) => String(Math.round(x * 1e6) / 1e6);

export function sequenceRate(sources: SourceInfo[]) {
  const fps = sources.find((s) => s.hasVideo)?.fps ?? 29.97;
  const timebase = Math.round(fps);
  const ntsc = Math.abs(fps - (timebase * 1000) / 1001) < 0.01;
  return { fps: ntsc ? (timebase * 1000) / 1001 : timebase, timebase, ntsc };
}

export function pathUrl(s: SourceInfo): string {
  const folder = s.originalFolder.trim().replace(/\/+$/, "");
  const path = `${folder}/${s.originalName}`;
  return "file://localhost" + path.split("/").map(encodeURIComponent).join("/");
}

/** Scale (percent) that fills the 9:16 frame, times the shot's zoom. */
export function fillScale(s: SourceInfo, zoom: number): number {
  return Math.max(SEQUENCE.width / s.width, SEQUENCE.height / s.height) * 100 * zoom;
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

export function buildXml(input: XmlInput): string {
  const { cut, sources } = input;
  const style = input.captionStyle ?? { font: "Arial", size: 64, bold: true, vert: 0.18 };
  const { fps, timebase, ntsc } = sequenceRate(sources);
  const byId = new Map(sources.map((s) => [s.id, s]));
  const f = (t: number) => Math.round(t * fps);
  const total = f(cut.duration);
  const x = new X();
  const rate = () => {
    x.open("rate");
    x.leaf("timebase", timebase);
    x.leaf("ntsc", ntsc ? "TRUE" : "FALSE");
    x.close("rate");
  };
  const timecode = () => {
    x.open("timecode");
    rate();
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
    x.open("file", { id });
    x.leaf("name", s.originalName);
    x.leaf("pathurl", pathUrl(s));
    rate();
    x.leaf("duration", f(s.duration));
    timecode();
    x.open("media");
    if (s.hasVideo) {
      x.open("video");
      x.open("samplecharacteristics");
      rate();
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
  const clipHead = (id: string, label: string, s: SourceInfo, start: number, end: number, srcIn: number) => {
    x.open("clipitem", { id });
    x.leaf("name", label);
    x.leaf("enabled", "TRUE");
    x.leaf("duration", f(s.duration));
    rate();
    x.leaf("start", start);
    x.leaf("end", end);
    x.leaf("in", srcIn);
    x.leaf("out", srcIn + (end - start));
    fileEl(s);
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
    x.leaf("comment", beat?.audio.text ?? "");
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
    clipHead(`clipitem-v${i + 1}`, c.label, s, start, end, Math.round(c.src_in * fps));
    const scale = fillScale(s, c.zoom);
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
    const h0 = horiz(c.cx, scale, s);
    x.open("value");
    x.leaf("horiz", num(h0));
    x.leaf("vert", 0);
    x.close("value");
    if (c.cx_end != null) {
      for (const [when, cx] of [
        [0, c.cx],
        [end - start, c.cx_end],
      ] as const) {
        x.open("keyframe");
        x.leaf("when", when);
        x.open("value");
        x.leaf("horiz", num(horiz(cx, scale, s)));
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
        x.leaf("value", style.size);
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
      clipHead(`clipitem-a${ch}-${i + 1}`, c.label, s, start, end, Math.round(c.src_in * fps));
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
