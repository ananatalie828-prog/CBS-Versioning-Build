import type { ReelStyle } from "../station-taste";
/**
 * Edit: turn a package (or clips, or a reporter's recap) into a vertical reel.
 * The footage never leaves the journalist's browser. Only the transcript, a
 * shot list and one small frame per shot go to the model, and only for the
 * plan. Everything here is plain data shared by the browser and the server.
 *
 * Times are seconds in the source file unless a name says otherwise
 * (reel_in / reel_out are seconds in the finished reel).
 */

export type AudioKind = "SOT" | "VO" | "CAM";
export type SourceRole = "package" | "clip" | "recap" | "voiceover";
export type ReporterRecording = "none" | "voiceover" | "recap_video";

/** One footage file the journalist added, plus what they told us about the original it stands in for. */
export interface SourceInfo {
  id: string; // "s1", "s2", ...
  role: SourceRole;
  /** File name of the full-quality original on the edit machine (the XML points Premiere at it). */
  originalName: string;
  /** Folder of the original, e.g. /Volumes/News/Harbor Ferry. Blank (or not a full path) leaves the location out of the XML, and the clip has to be linked by hand in Premiere. */
  originalFolder: string;
  width: number; // original frame size
  height: number;
  fps: number; // original frame rate, e.g. 29.97
  duration: number; // seconds
  hasVideo: boolean;
  audioRate: number;
  audioChannels: number;
}

export interface Word {
  t: number; // start time, source seconds
  w: string;
}

/** 20 ms loudness trace in dB, for snapping cuts and captions to real pauses. */
export interface EnvelopeData {
  t0: number;
  step: number;
  db: number[];
}

export interface Shot {
  id: string; // "s1-V12"
  sourceId: string;
  start: number;
  end: number;
  /**
   * Which edges were found to the frame: start or end is then the time of the
   * first frame of the new shot. Without it an edge is an estimate, up to 1/8 s
   * off (a dissolve, a browser that can't decode the picture, or a shot list
   * saved before this existed). The file's own start and end are always real.
   */
  exact?: ShotEdges;
}

export interface ShotEdges {
  start?: boolean;
  end?: boolean;
}

/** What the browser learned about one source. Thumbnails stay in the browser; frames sent to the model are separate. */
export interface SourceAnalysis {
  sourceId: string;
  words: Word[];
  env: EnvelopeData;
  shots: Shot[];
}

export interface Brief {
  slug: string;
  lengthS: number;
  source: "package" | "clips";
  reporter: ReporterRecording;
  reporterName: string;
  reporterWords: string; // optional script of the reporter's recording, as recorded
  mustInclude: string;
  mustAvoid: string;
  direction: string;
  /** Optional caption font for this reel, and whether the station's logos show; unset choices use the defaults. Missing in briefs saved before this existed. */
  style?: ReelStyle;
}

export interface Trim {
  kind: "um" | "pause";
  src_at: number;
  dur: number;
}

/**
 * How a shot sits in the 9:16 frame. "fill" crops it to fill the frame (one
 * person, one subject). "fit" shows the whole frame smaller, with space above
 * and below, for pictures a crop would ruin: a group photo, two people side by
 * side, a wide shot, on-screen text.
 */
export type ShotFit = "fill" | "fit";

export interface PlanShot {
  shot: string; // shot id, e.g. "s1-V12"
  source: string;
  src_in: number;
  src_out: number;
  /** Where the shot itself starts and ends in the source, so a cut never runs into the next shot. Missing in plans saved before these existed. */
  shot_start?: number;
  shot_end?: number;
  label: string;
  framing: string;
  /** Crop to fill 9:16, or show the whole frame smaller. Missing (fill) in plans saved before this existed. */
  fit?: ShotFit;
  cx: number; // subject's horizontal center, fraction of source width (0..1); ignored for "fit"
  cx_end: number | null; // set for a slow pan
  zoom: number; // 1 = fill height; 1.12 = punch-in
  cue?: string; // the word this shot lands just after (b-roll-finder's cut timing); empty for a beat's first shot
}

export interface PlanAudio {
  kind: AudioKind;
  speaker: string;
  text: string; // exact words, from the transcript
  source: string;
  src_in: number;
  src_out: number;
  verified: boolean; // the words were found in the transcript at these times
}

export interface Alternate {
  kind: AudioKind;
  speaker: string;
  text: string;
  source: string;
  src_in: number;
  src_out: number;
  why_not: string;
}

export interface PlanBeat {
  n: number;
  reel_in: number;
  reel_out: number;
  audio: PlanAudio;
  video: PlanShot[];
  keep_pauses: boolean;
  trims: Trim[];
  note: string;
  alternates: Alternate[];
}

export interface PlanName {
  name: string;
  who: string;
  source: string; // where the spelling came from
  beats: number[];
  /** What the transcript says, when Whisper misheard the name ("pea body" for Peabody). */
  heard_as: string | null;
}

export interface PlanCheck {
  level: "ok" | "warn" | "info";
  text: string;
}

export interface Feedback {
  overall: string;
  beats: { n: number; comment: string }[];
  names: { name: string; corrected: string }[];
}

export interface Plan {
  version: number;
  target_s: number;
  duration_s: number;
  changed: string | null;
  feedback: Feedback | null;
  why: string[];
  beats: PlanBeat[];
  checks: PlanCheck[];
  names: PlanName[];
}

export interface Caption {
  in: number; // reel seconds
  out: number;
  text: string;
  /** The beat whose words these are. Missing in captions saved before the Words step existed. */
  beat?: number;
}

export const SEQUENCE = { width: 1080, height: 1920 } as const;
