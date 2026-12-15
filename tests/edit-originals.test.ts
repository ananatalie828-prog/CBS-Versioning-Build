import { describe, expect, it } from "vitest";
import { matchOriginals, sourcesInCut } from "@/lib/edit/originals";

const file = (name: string) => ({ name });

describe("finding the originals for the full-quality MP4", () => {
  it("finds each source's original by the name the XML gives it, ignoring case", () => {
    const { found, missing } = matchOriginals(
      [{ id: "s1", originalName: "HARBOR FERRY PKG.mp4" }, { id: "s2", originalName: "stand-up.mov" }],
      [file("harbor ferry pkg.MP4"), file("Stand-Up.mov"), file("notes.txt")],
    );
    expect(found.get("s1")?.name).toBe("harbor ferry pkg.MP4");
    expect(found.get("s2")?.name).toBe("Stand-Up.mov");
    expect(missing).toEqual([]);
  });

  it("names what isn't there, once each, and won't take another extension for it", () => {
    const { found, missing } = matchOriginals(
      [{ id: "s1", originalName: "pkg.mp4" }, { id: "s2", originalName: "vo.mp4" }, { id: "s3", originalName: "vo.mp4" }],
      [file("pkg.mxf"), file("pkg_proxy.mp4")],
    );
    expect(found.size).toBe(0);
    expect(missing).toEqual(["pkg.mp4", "vo.mp4"]);
  });

  it("asks only for the sources the reel uses, picture or sound", () => {
    const cut = { video: [{ source: "s1" }, { source: "s2" }, { source: "s1" }], audio: [{ source: "s1" }, { source: "s3" }] };
    expect(sourcesInCut(cut as never)).toEqual(["s1", "s2", "s3"]);
  });
});
