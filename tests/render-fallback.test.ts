import { describe, expect, it } from "vitest";
import { RenderError, isDecodeFailure } from "@/lib/edit/browser/render";

describe("preview render decoder fallback", () => {
  it("falls back on a decoder Chrome refuses (as reported from the deployed app)", () => {
    const e = Object.assign(new Error("Decoding error."), { name: "EncodingError" });
    expect(isDecodeFailure(e)).toBe(true);
    expect(isDecodeFailure(Object.assign(new Error("Unsupported configuration"), { name: "NotSupportedError" }))).toBe(true);
  });

  it("doesn't retry our own errors", () => {
    expect(isDecodeFailure(new RenderError("A source file is missing. Start again from the brief."))).toBe(false);
    expect(isDecodeFailure(new TypeError("x is undefined"))).toBe(false);
  });
});
