import { describe, expect, it } from "vitest";
import { parseCsv, validateStoryCsv } from "@/lib/csv";

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, commas and CRLF", () => {
    expect(parseCsv('a,b\r\n"x, y","say ""hi"""\r\n')).toEqual([
      ["a", "b"],
      ["x, y", 'say "hi"'],
    ]);
  });
  it("skips blank lines", () => {
    expect(parseCsv("a\n\n b \n")).toEqual([["a"], [" b "]]);
  });
});

describe("validateStoryCsv", () => {
  it("accepts a Chartbeat-style export with header aliases", () => {
    const r = validateStoryCsv('Page Title,Path,Section,Concurrent Visitors\n"Fire, overnight",example.com/boston/fire,crime;local-news,"1,204"\n');
    expect(r.rejected).toEqual([]);
    expect(r.accepted[0]).toMatchObject({ title: "Fire, overnight", url: "https://example.com/boston/fire", sections: ["crime", "local-news"], concurrents: 1204 });
  });

  it("reports missing columns instead of guessing", () => {
    expect(validateStoryCsv("headline,clicks\nx,1").missingColumns).toEqual(["url"]);
    expect(validateStoryCsv("").missingColumns).toEqual(["title", "url"]);
  });

  it("rejects bad rows with a reason and line number", () => {
    const r = validateStoryCsv("title,url,concurrents\n,https://e.com/a,1\nB,not a url,1\nC,https://e.com/c,lots\n");
    expect(r.accepted).toHaveLength(0);
    expect(r.rejected).toEqual([
      { line: 2, reason: "missing title" },
      { line: 3, reason: "missing or invalid url" },
      { line: 4, reason: 'concurrents "lots" is not a whole number' },
    ]);
  });

  it("reports duplicates after normalization", () => {
    const r = validateStoryCsv("title,url\nA,https://e.com/a\nA again,https://E.com/a/?x=1\n");
    expect(r.accepted).toHaveLength(1);
    expect(r.duplicates).toEqual([{ line: 3, url: "https://e.com/a", firstLine: 2 }]);
  });

  it("resolves bare paths with the configured host", () => {
    const r = validateStoryCsv("title,path\nA,/boston/a\n", "example.com");
    expect(r.accepted[0].url).toBe("https://example.com/boston/a");
  });
});
