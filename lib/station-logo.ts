import { z } from "zod";

/**
 * The station's logos, set on the Station style page and put on every reel the
 * Editor makes: drawn into the preview MP4, and each on its own track in the
 * Premiere XML. A reel turns them all on or off together in Plan review.
 *
 * Each logo is saved the moment it's added, moved or removed, and stays until
 * it's removed: its settings here in localStorage (saveLogos), its image as a
 * PNG in this browser's IndexedDB (saveLogoImage), both under the logo's id.
 *
 * Positions are shares of the 9:16 frame, so they hold at any size the frame
 * is drawn: x and y are the logo's centre, size is its width.
 */

/** The reel's frame (SEQUENCE in lib/edit/types, kept here so this file imports nothing from the Editor). */
const FRAME = { width: 1080, height: 1920 } as const;
const ASPECT = FRAME.width / FRAME.height;

/** PNG and JPEG only, by the newsroom's choice (20261208). */
export const LOGO_ACCEPT = ".png,.jpg,.jpeg,image/png,image/jpeg";
export const LOGO_MAX_BYTES = 20 * 1024 * 1024;
/** The longest side kept. The frame is 1080 wide, so a logo never needs more. */
export const LOGO_MAX_PX = 1080;
/**
 * A logo's width as a share of the frame's. No cap but the frame itself: it can
 * be as wide as the frame, so long as all of it fits (clampLogo). The smallest
 * keeps it big enough to see and grab.
 */
export const LOGO_SIZE = { min: 0.05, max: 1, default: 0.125 } as const;
export const LOGO_OPACITY = { min: 0.1, max: 1, default: 0.7 } as const;
/** The most logos a station keeps. */
export const LOGO_MAX = 5;

export const Logo = z.object({
  /** Joins the settings to the image saved under the same id. */
  id: z.string().min(1).max(64),
  /** The PNG's name: the uploaded file's name ending in .png. The XML names it, so it's what Premiere looks for. */
  fileName: z.string().min(1).max(120),
  /** The PNG's size in pixels, which gives its shape. */
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  /** No see-through pixels at all (a JPEG always), so it shows as a box. */
  opaque: z.boolean().catch(false),
  /** The logo's centre, as a share of the frame's width and height. */
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  /** Its width, as a share of the frame's width. */
  size: z.number().min(LOGO_SIZE.min).max(LOGO_SIZE.max),
  opacity: z.number().min(LOGO_OPACITY.min).max(LOGO_OPACITY.max),
});
export type Logo = z.infer<typeof Logo>;

/** The station's logos, in the order they were added (a later one draws over an earlier one). */
export const StationLogos = z.object({
  version: z.literal(1).catch(1).default(1),
  /** The folder on the edit computer the PNGs are kept in, for the XML. Blank: the XML names the files only. */
  folder: z.string().max(400).catch("").default(""),
  /** A logo whose settings don't read is dropped, not the others with it. */
  logos: z
    .array(z.unknown())
    .catch([])
    .default([])
    .transform((a) =>
      a
        .flatMap((v) => {
          const r = Logo.safeParse(v);
          return r.success ? [r.data] : [];
        })
        .slice(0, LOGO_MAX),
    ),
});
export type StationLogos = z.infer<typeof StationLogos>;
export const NO_LOGOS: StationLogos = StationLogos.parse({});

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The logo's height as a share of the frame's height. */
export const logoHeight = (l: Pick<Logo, "size" | "width" | "height">) => l.size * ASPECT * (l.height / l.width);

/** The box the logo fills, as shares of the frame. */
export function logoBox(l: Pick<Logo, "x" | "y" | "size" | "width" | "height">) {
  const h = logoHeight(l);
  return { left: l.x - l.size / 2, top: l.y - h / 2, width: l.size, height: h };
}

/** The same logo, sized within the limits and moved so all of it stays in the frame. */
export function clampLogo<T extends Pick<Logo, "x" | "y" | "size" | "width" | "height">>(l: T): T {
  // A very tall logo can't be as wide as a short one and still fit the frame's height.
  const size = clamp(l.size, LOGO_SIZE.min, Math.min(LOGO_SIZE.max, 1 / (ASPECT * (l.height / l.width))));
  const h = logoHeight({ ...l, size });
  return { ...l, size, x: clamp(l.x, size / 2, 1 - size / 2), y: clamp(l.y, h / 2, 1 - h / 2) };
}

/**
 * Where Instagram and TikTok draw their own buttons and text over a 9:16
 * video, from the Platform guide's safe-zone margins: TikTok top 13%, bottom
 * 37%, right 22%; Reels top 14%, bottom 35%, sides 6%. Each takes the larger.
 * The guide doesn't say where down the side TikTok's right 22% runs; its like,
 * comment and share buttons sit in the lower half, so that strip starts at 40%
 * here. That start is an estimate.
 */
export const APP_ZONES = [
  { left: 0, top: 0, width: 1, height: 0.14 },
  { left: 0, top: 0.63, width: 1, height: 0.37 },
  { left: 0, top: 0, width: 0.06, height: 1 },
  { left: 0.94, top: 0, width: 0.06, height: 1 },
  { left: 0.78, top: 0.4, width: 0.22, height: 0.6 },
] as const;

/** Whether any of the logo sits where the apps put their buttons, so it may be covered. */
export function underAppButtons(l: Pick<Logo, "x" | "y" | "size" | "width" | "height">): boolean {
  const b = logoBox(l);
  const e = 1e-6;
  return APP_ZONES.some((z) => b.left < z.left + z.width - e && b.left + b.width > z.left + e && b.top < z.top + z.height - e && b.top + b.height > z.top + e);
}

/** The logo at a new size: at a spot it stays at that spot, placed by hand it keeps its centre, and all of it stays in the frame. */
export function resizeLogo<T extends Pick<Logo, "x" | "y" | "size" | "width" | "height">>(l: T, size: number): T {
  const spot = spotOf(l);
  const sized = clampLogo({ ...l, size });
  return spot ? clampLogo({ ...sized, ...atSpot(sized, spot) }) : sized;
}

/** The spots offered on the sample frame, all just inside the apps' buttons. The station drags from there. */
export const LOGO_SPOTS = { top_left: "Top left", top_middle: "Top middle", top_right: "Top right" } as const;
export type LogoSpot = keyof typeof LOGO_SPOTS;

const TOP = 0.145; // just under the apps' top 14%
const SIDE = 0.07; // just inside Reels' 6% sides

/** The logo's centre at a spot, for its current size and shape. */
export function atSpot(l: Pick<Logo, "size" | "width" | "height">, spot: LogoSpot): { x: number; y: number } {
  const y = TOP + logoHeight(l) / 2;
  const x = spot === "top_left" ? SIDE + l.size / 2 : spot === "top_middle" ? 0.5 : 1 - SIDE - l.size / 2;
  return { x, y };
}

/**
 * The spot the logo is at, or null once it's been dragged somewhere else. A
 * logo 86% of the frame wide is at all three at once; the middle wins then, so
 * resizing it from there keeps it centred instead of sliding it to one side.
 */
export function spotOf(l: Pick<Logo, "x" | "y" | "size" | "width" | "height">): LogoSpot | null {
  return (["top_middle", "top_left", "top_right"] as const).find((s) => {
    const p = atSpot(l, s);
    return Math.abs(p.x - l.x) < 0.002 && Math.abs(p.y - l.y) < 0.002;
  }) ?? null;
}

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

/**
 * A new logo's settings: an eighth of the frame's width, at 70%, in the first
 * spot no other logo is at: top right, then top left, then top middle. With all
 * three taken it starts in the middle of the frame, to be dragged from there.
 */
export function newLogo(img: { fileName: string; width: number; height: number; opaque: boolean }, others: Logo[] = [], id = newId()): Logo {
  const base = { ...img, id, size: LOGO_SIZE.default, opacity: LOGO_OPACITY.default, x: 0.5, y: 0.5 };
  const taken = new Set(others.map(spotOf));
  const spot = (["top_right", "top_left", "top_middle"] as const).find((s) => !taken.has(s));
  return clampLogo(spot ? { ...base, ...atSpot(base, spot) } : base);
}

/** The PNG's name: the uploaded name with its ending changed to .png, and only characters every computer accepts. */
export function pngName(uploaded: string): string {
  const stem = uploaded
    .replace(/\.[a-z0-9]{1,5}$/i, "")
    .replace(/[^\w .-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
  return `${stem || "station-logo"}.png`;
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

/** One logo as TASTE.md says it. */
export function logoLine(l: Logo): string {
  const spot = spotOf(l);
  const where = spot ? LOGO_SPOTS[spot].toLowerCase() : `placed by hand, its centre ${pct(l.x)} across and ${pct(l.y)} down`;
  return `- **${l.fileName}:** ${where}, ${pct(l.size)} of the frame's width, at ${pct(l.opacity)} opacity.`;
}

/** The logos as TASTE.md says them. */
export function logoLines(s: StationLogos | null | undefined): string[] {
  if (!s?.logos.length) return ["- **Logos:** none."];
  return [
    ...s.logos.map(logoLine),
    `- On every reel unless a reel turns ${s.logos.length > 1 ? "them" : "it"} off.`,
    `- **Where Premiere finds ${s.logos.length > 1 ? "them" : "it"}:** ${s.folder.trim() || "not given, so Premiere looks by name"}.`,
  ];
}

/* ---------- Kept in this browser ---------- */

export const LOGOS_KEY = "msjhub:station-logos";
/** Sent on this page when the logos change, so what shows them updates. Other tabs hear of it from the storage event. */
export const LOGO_EVENT = "msjhub:station-logos";

/** The saved logos as stored text, or null. Stable between calls, so React can subscribe to it. */
export function rawLogos(): string | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage.getItem(LOGOS_KEY);
  } catch {
    return null;
  }
}

export function parseLogos(raw: string | null): StationLogos {
  if (!raw) return NO_LOGOS;
  try {
    const parsed = StationLogos.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : NO_LOGOS;
  } catch {
    return NO_LOGOS;
  }
}

export const loadLogos = (): StationLogos => parseLogos(rawLogos());

/** Saves the logos' settings and tells this page. False when the browser won't keep them. */
export function saveLogos(s: StationLogos): boolean {
  try {
    localStorage.setItem(LOGOS_KEY, JSON.stringify(s));
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(LOGO_EVENT));
  return true;
}

/**
 * The logo in Premiere's terms, for the XML's Basic Motion: Scale is a
 * percentage of the PNG's own size, and Center is the offset from the middle
 * of the frame in sequence pixels divided by the PNG's width (horiz) and
 * height (vert). The horiz rule was confirmed by a Premiere import on
 * 20261114 for footage; that it holds for a still, and the vert rule, have
 * not been checked in Premiere.
 */
export function logoMotion(l: Logo, frame: { width: number; height: number } = FRAME) {
  return {
    scale: ((l.size * frame.width) / l.width) * 100,
    horiz: ((l.x - 0.5) * frame.width) / l.width,
    vert: ((l.y - 0.5) * frame.height) / l.height,
  };
}
