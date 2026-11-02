import { describe, expect, it } from "vitest";
import { normalizeUrl } from "@/lib/url";

describe("normalizeUrl", () => {
  it.each([
    ["https://WWW.Example.com/boston/news/x/?utm=1#top", "https://www.example.com/boston/news/x"],
    ["http://example.com/a", "https://example.com/a"],
    ["example.com/boston/news/y", "https://example.com/boston/news/y"],
    ["https://example.com/", "https://example.com"],
    ["  https://example.com/a//  ", "https://example.com/a"],
  ])("%s → %s", (input, expected) => {
    expect(normalizeUrl(input)).toBe(expected);
  });

  it("resolves a bare path against a host", () => {
    expect(normalizeUrl("/boston/news/z/", "example.com")).toBe("https://example.com/boston/news/z");
    expect(normalizeUrl("/boston/news/z")).toBeNull();
  });

  it.each(["", "javascript:alert(1)", "ftp://example.com/x", "not a url", "localhost/x"])("rejects %j", (input) => {
    expect(normalizeUrl(input)).toBeNull();
  });
});
