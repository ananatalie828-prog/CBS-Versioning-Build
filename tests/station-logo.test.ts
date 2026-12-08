import { describe, expect, it } from "vitest";
import { APP_ZONES, atSpot, clampLogo, Logo, LOGO_MAX, LOGO_SIZE, logoBox, logoHeight, logoLines, logoMotion, newLogo, NO_LOGOS, parseLogos, pngName, resizeLogo, spotOf, StationLogos, underAppButtons } from "@/lib/station-logo";
import { DEFAULT_TASTE, parseTaste, reelLogos, StationTaste, tasteMarkdown } from "@/lib/station-taste";
import { LogoError, logoToPng } from "@/lib/edit/browser/logo-image";

// A wide logo, 400 x 200, like most station bugs.
const img = { fileName: "WBZ News.png", width: 400, height: 200, opaque: false };
const inside = (l: Logo) => {
  const b = logoBox(l);
  return b.left >= -1e-9 && b.top >= -1e-9 && b.left + b.width <= 1 + 1e-9 && b.top + b.height <= 1 + 1e-9;
};

describe("the station's logos", () => {
  it("starts top right, an eighth of the frame wide, at 70%, clear of the apps' buttons", () => {
    const l = newLogo(img);
    expect(l).toMatchObject({ size: 0.125, opacity: 0.7 });
    expect(l.id).not.toBe("");
    expect(spotOf(l)).toBe("top_right");
    expect(inside(l)).toBe(true);
    expect(underAppButtons(l)).toBe(false);
    // Its shape follows the image: half as tall as wide, in a 9:16 frame.
    expect(logoHeight(l)).toBeCloseTo(0.125 * (9 / 16) * 0.5, 6);
  });

  it("offers three spots, all clear of the apps' buttons, and knows when it's been moved off one", () => {
    const l = newLogo(img);
    for (const s of ["top_left", "top_middle", "top_right"] as const) {
      const at = { ...l, ...atSpot(l, s) };
      expect(spotOf(at)).toBe(s);
      expect(underAppButtons(at)).toBe(false);
    }
    expect(spotOf({ ...l, x: l.x - 0.05 })).toBeNull();
  });

  it("starts each new logo at the next free spot, then in the middle once all three are taken", () => {
    const a = newLogo(img);
    const b = newLogo(img, [a]);
    const c = newLogo(img, [a, b]);
    const d = newLogo(img, [a, b, c]);
    expect([a, b, c].map(spotOf)).toEqual(["top_right", "top_left", "top_middle"]);
    expect(d).toMatchObject({ x: 0.5, y: 0.5 });
    expect(new Set([a, b, c, d].map((l) => l.id)).size).toBe(4);
    // A spot freed by moving a logo off it is offered again.
    expect(spotOf(newLogo(img, [{ ...a, x: 0.4, y: 0.4 }, b]))).toBe("top_right");
  });

  it("keeps all of the logo in the frame, however it's dragged, and lets it grow to the frame's whole width", () => {
    const l = newLogo(img);
    expect(inside(clampLogo({ ...l, x: 1.5, y: -0.3 }))).toBe(true);
    // No cap short of the frame: 90% stays 90%, and the most is the whole width.
    expect(clampLogo({ ...l, size: 0.9 }).size).toBe(0.9);
    expect(LOGO_SIZE.max).toBe(1);
    const whole = clampLogo({ ...l, size: 1.5 });
    expect(whole.size).toBe(1);
    expect(inside(whole)).toBe(true);
    expect(clampLogo({ ...l, size: 0.01 }).size).toBe(LOGO_SIZE.min);
    // A big size still reads back, rather than dropping the logo.
    expect(parseLogos(JSON.stringify({ logos: [{ ...l, size: 0.8 }] })).logos[0].size).toBe(0.8);
    // A very tall logo can't be as wide, or it would run off the top and bottom.
    const tall = clampLogo({ ...l, width: 100, height: 1000, size: 0.5 });
    expect(logoHeight(tall)).toBeLessThanOrEqual(1 + 1e-9);
    expect(inside(tall)).toBe(true);
  });

  it("resizes from the keyboard the way the corners can't: at a spot it stays there, placed by hand it keeps its centre", () => {
    const l = newLogo(img);
    const bigger = resizeLogo(l, 0.3);
    expect(bigger.size).toBe(0.3);
    expect(spotOf(bigger)).toBe("top_right");
    const byHand = { ...l, x: 0.4, y: 0.5 };
    expect(resizeLogo(byHand, 0.2)).toMatchObject({ size: 0.2, x: 0.4, y: 0.5 });
    expect(inside(resizeLogo(byHand, 3))).toBe(true);
    // Shrunk step by step from the whole width, it stays centred: at 86% wide all three spots meet, and the middle wins.
    let l2 = clampLogo({ ...l, size: 1 });
    l2 = { ...l2, ...atSpot(l2, "top_middle") };
    for (let i = 0; i < 40; i++) l2 = resizeLogo(l2, l2.size - 0.01);
    expect(l2.x).toBeCloseTo(0.5, 9);
    expect(spotOf(l2)).toBe("top_middle");
  });

  it("says when the logo is where Instagram or TikTok put their buttons", () => {
    const l = newLogo(img);
    expect(underAppButtons({ ...l, y: 0.05 })).toBe(true); // the top bar, as in the WBZ example
    expect(underAppButtons({ ...l, y: 0.8 })).toBe(true); // over the caption and post text
    expect(underAppButtons({ ...l, x: 0.9, y: 0.5 })).toBe(true); // TikTok's like and share buttons
    expect(underAppButtons({ ...l, x: 0.3, y: 0.3 })).toBe(false);
    expect(APP_ZONES.length).toBeGreaterThan(0);
  });

  it("takes a PNG or JPEG only, and says so before trying to read anything else", async () => {
    for (const f of [new File(["x"], "logo.heic", { type: "image/heic" }), new File(["x"], "logo.gif", { type: "image/gif" }), new File(["x"], "logo.svg", { type: "image/svg+xml" })]) {
      await expect(logoToPng(f)).rejects.toThrow(LogoError);
      await expect(logoToPng(f)).rejects.toThrow("Upload a PNG or JPEG.");
    }
  });

  it("names the PNG after the upload, so Premiere looks for a name the station recognizes", () => {
    expect(pngName("WBZ News Logo.jpeg")).toBe("WBZ News Logo.png");
    expect(pngName("logo.final.JPG")).toBe("logo.final.png");
    expect(pngName("bug:/\\*?.png")).toBe("bug.png");
    expect(pngName(".png")).toBe("station-logo.png");
  });

  it("gives Premiere the logo's scale and centre in its terms", () => {
    const l = { ...newLogo(img), x: 0.5, y: 0.5, size: 0.25 };
    // 25% of 1080 is 270 px wide, from a 400 px PNG.
    expect(logoMotion(l)).toEqual({ scale: 67.5, horiz: 0, vert: 0 });
    const r = logoMotion({ ...l, x: 0.75, y: 0.25 });
    expect(r.horiz).toBeCloseTo((0.25 * 1080) / 400, 6); // 270 px right, over the PNG's width
    expect(r.vert).toBeCloseTo((-0.25 * 1920) / 200, 6); // 480 px up, over the PNG's height
  });

  it("are part of TASTE.md, every logo with its place, and the folder Premiere looks in", () => {
    const a = newLogo(img);
    const b = { ...newLogo({ ...img, fileName: "CBS Eye.png" }, [a]), x: 0.4, y: 0.3 };
    const md = tasteMarkdown(StationTaste.parse({ station: "WBZ-TV" }), StationLogos.parse({ folder: "/Volumes/Graphics/Logos", logos: [a, b] }));
    expect(md).toContain("### Logos\n\n- **WBZ News.png:** top right, 13% of the frame's width, at 70% opacity.");
    expect(md).toContain("- **CBS Eye.png:** placed by hand, its centre 40% across and 30% down");
    expect(md).toContain("- On every reel unless a reel turns them off.");
    expect(md).toContain("- **Where Premiere finds them:** /Volumes/Graphics/Logos.");
    expect(logoLines(StationLogos.parse({ logos: [a] }))).toContain("- **Where Premiere finds it:** not given, so Premiere looks by name.");
    expect(tasteMarkdown(DEFAULT_TASTE)).toContain("- **Logos:** none.");
    expect(tasteMarkdown(DEFAULT_TASTE, NO_LOGOS)).toContain("- **Logos:** none.");
  });

  it("are kept apart from the profile, so a profile saved with the old single logo still loads", () => {
    const old = parseTaste(JSON.stringify({ station: "KPIX", logo: { fileName: "x.png", size: 0.2 } }));
    expect(old).toMatchObject({ station: "KPIX" });
    expect(old).not.toHaveProperty("logo");
  });

  it("read back from this browser, dropping only a logo whose settings don't read, and never more than the limit", () => {
    const a = newLogo(img);
    const saved = JSON.stringify({ version: 1, folder: "/Logos", logos: [a, { id: "x", fileName: "broken.png", size: "big" }] });
    expect(parseLogos(saved)).toEqual({ version: 1, folder: "/Logos", logos: [a] });
    const many = Array.from({ length: LOGO_MAX + 2 }, () => newLogo(img));
    expect(parseLogos(JSON.stringify({ logos: many })).logos).toHaveLength(LOGO_MAX);
    expect(parseLogos(null)).toEqual(NO_LOGOS);
    expect(parseLogos("not json")).toEqual(NO_LOGOS);
    expect(parseLogos(JSON.stringify({ logos: "nope", folder: 7 }))).toEqual(NO_LOGOS);
  });

  it("go on every reel unless that reel turns them all off", () => {
    const logos = [newLogo(img), newLogo(img)];
    expect(reelLogos(logos, {})).toEqual(logos);
    expect(reelLogos(logos, { logo: true })).toEqual(logos);
    expect(reelLogos(logos, { logo: false })).toEqual([]);
    expect(reelLogos(logos, null)).toEqual(logos);
    expect(reelLogos([], {})).toEqual([]);
  });
});
