import { describe, expect, it } from "vitest";
import { APP_ZONES, atSpot, clampLogo, Logo, LOGO_SIZE, logoBox, logoHeight, logoLines, logoMotion, newLogo, pngName, spotOf, underAppButtons } from "@/lib/station-logo";
import { DEFAULT_TASTE, parseTaste, reelLogo, StationTaste, tasteMarkdown } from "@/lib/station-taste";
import { LogoError, logoToPng } from "@/lib/edit/browser/logo-image";

// A wide logo, 400 x 200, like most station bugs.
const img = { fileName: "WBZ News.png", width: 400, height: 200, opaque: false };
const inside = (l: Logo) => {
  const b = logoBox(l);
  return b.left >= -1e-9 && b.top >= -1e-9 && b.left + b.width <= 1 + 1e-9 && b.top + b.height <= 1 + 1e-9;
};

describe("the station's logo", () => {
  it("starts top right, an eighth of the frame wide, at 70%, clear of the apps' buttons", () => {
    const l = newLogo(img);
    expect(l).toMatchObject({ size: 0.125, opacity: 0.7, folder: "" });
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

  it("keeps all of the logo in the frame and its size within limits, however it's dragged", () => {
    const l = newLogo(img);
    expect(inside(clampLogo({ ...l, x: 1.5, y: -0.3 }))).toBe(true);
    expect(clampLogo({ ...l, size: 0.9 }).size).toBe(LOGO_SIZE.max);
    expect(clampLogo({ ...l, size: 0.01 }).size).toBe(LOGO_SIZE.min);
    // A very tall logo can't be as wide, or it would run off the top and bottom.
    const tall = clampLogo({ ...l, width: 100, height: 1000, size: 0.5 });
    expect(logoHeight(tall)).toBeLessThanOrEqual(1 + 1e-9);
    expect(inside(tall)).toBe(true);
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

  it("is part of TASTE.md, and a profile saved before there was a logo still loads", () => {
    const t = StationTaste.parse({ station: "WBZ-TV", confirmedAt: "2026-12-08", logo: newLogo(img, "/Volumes/Graphics/Logos") });
    const md = tasteMarkdown(t);
    expect(md).toContain("### Logo\n\n- **Logo:** WBZ News.png, top right, 13% of the frame's width, at 70% opacity.");
    expect(md).toContain("- **Where Premiere finds it:** /Volumes/Graphics/Logos.");
    expect(tasteMarkdown(DEFAULT_TASTE)).toContain("- **Logo:** none.");
    expect(logoLines({ ...newLogo(img), x: 0.4, y: 0.3 })[0]).toContain("placed by hand, its centre 40% across and 30% down");
    expect(parseTaste(JSON.stringify({ station: "KPIX" }))?.logo).toBeNull();
    // A broken logo setting drops the logo rather than the whole profile.
    expect(parseTaste(JSON.stringify({ station: "KPIX", logo: { fileName: "x.png", size: "big" } }))).toMatchObject({ station: "KPIX", logo: null });
  });

  it("goes on every reel unless that reel turns it off", () => {
    const t = StationTaste.parse({ logo: newLogo(img) });
    expect(reelLogo(t, {})).toEqual(t.logo);
    expect(reelLogo(t, { logo: true })).toEqual(t.logo);
    expect(reelLogo(t, { logo: false })).toBeNull();
    expect(reelLogo(DEFAULT_TASTE, {})).toBeNull();
    expect(reelLogo(null, {})).toBeNull();
  });
});
