import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { wordsToScript } from "@/components/VideoToScript";
import { EditScreen } from "@/components/edit/EditScreen";
import { heldPackage, holdPackage } from "@/lib/edit/browser/handoff";
import * as F from "@/lib/fixtures/views";

const ok = async () => ({ ok: true as const });

describe("aired video into the script", () => {
  it("turns transcript words into paragraphs at long pauses", () => {
    const words = [
      { t: 0, w: "Good" }, { t: 0.3, w: "evening." }, { t: 0.7, w: "Tonight," },
      { t: 3, w: "the" }, { t: 3.2, w: "regatta." },
    ];
    expect(wordsToScript(words)).toBe("Good evening. Tonight,\n\nthe regatta.");
    expect(wordsToScript([])).toBe("");
  });

  it("hands the video to Edit only for the same story", () => {
    const file = new File(["x"], "package_proxy.mp4", { type: "video/mp4" });
    holdPackage("story-1", file);
    expect(heldPackage("story-1")).toBe(file);
    expect(heldPackage("story-2")).toBeNull();
    expect(heldPackage(undefined)).toBeNull();
  });

  it("Edit starts with the handed-over video as the package", () => {
    const file = new File(["x"], "regatta_proxy.mp4", { type: "video/mp4" });
    const html = renderToString(createElement(EditScreen, { view: F.editReady, onPlan: ok as never, onRevise: ok as never, initialFiles: [file] }));
    expect(html).toContain("regatta_proxy.mp4");
  });
});
