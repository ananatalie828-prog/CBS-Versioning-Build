import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { aiConfigured, completeJson, completeText, extractJson, LlmTooLongError, streamText } from "@/lib/llm";
import { lengthBlock } from "@/lib/ai";
import { recommendedRange } from "@/lib/story-input";
import { cleanDraft } from "@/lib/draft-text";
import { mapTones, toneForSections } from "@/lib/tone-map";
import type { Story } from "@/lib/types";

afterEach(() => vi.unstubAllEnvs());

describe("Parley client", () => {
  it("stays off until both the key and base URL are set", () => {
    vi.stubEnv("PARLEY_API_KEY", "");
    vi.stubEnv("PARLEY_BASE_URL", "https://parley.example/v1");
    expect(aiConfigured()).toBe(false);
    vi.stubEnv("PARLEY_API_KEY", "k");
    expect(aiConfigured()).toBe(true);
  });

  it("parses JSON wrapped in fences or prose", () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Here you go: {"a":2} hope that helps')).toEqual({ a: 2 });
    expect(() => extractJson("no json")).toThrow();
  });

  it("takes the first value when the model keeps writing after it", () => {
    // What cost a journalist a 54-second revise: the plan, then a second object.
    // Reading to the last "}" swallowed both and threw a SyntaxError.
    expect(extractJson('{"beats":[{"n":1}]}\n\n{"note":"and here is an alternative"}')).toEqual({ beats: [{ n: 1 }] });
    expect(extractJson('{"a":1}\nThat covers it. Let me know if {anything} needs changing.')).toEqual({ a: 1 });
    expect(extractJson('```json\n{"a":1}\n```\nHappy to revise further.')).toEqual({ a: 1 });
  });

  it("ignores braces inside strings, so a caption can hold one", () => {
    expect(extractJson('{"caption":"the brace } stays","n":2} trailing words')).toEqual({ caption: "the brace } stays", n: 2 });
    expect(extractJson('{"caption":"escaped \\" quote then }","n":3}')).toEqual({ caption: 'escaped " quote then }', n: 3 });
  });

  it("skips an opening brace that starts no value at all", () => {
    expect(extractJson('Sure {not json} here it is: {"a":9}')).toEqual({ a: 9 });
  });

  it("still reads a whole plan, nesting and all", () => {
    const plan = { version: 4, beats: [{ n: 1, quote: "a", video: { source: "s1" } }], names: [] };
    expect(extractJson(`Here: ${JSON.stringify(plan)} done`)).toEqual(plan);
    expect(extractJson(`[${JSON.stringify(plan)}] and more text`)).toEqual([plan]);
  });

  it("posts an OpenAI-style request with the bearer key and model", async () => {
    vi.stubEnv("PARLEY_API_KEY", "secret");
    vi.stubEnv("PARLEY_BASE_URL", "https://parley.example/v1/");
    vi.stubEnv("PARLEY_MODEL", "gemini-test");
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] })));
    const out = await completeJson({ system: "s", messages: [{ role: "user", content: "q" }], schema: z.object({ ok: z.boolean() }), fetchImpl });
    expect(out).toEqual({ ok: true });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://parley.example/v1/chat/completions");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer secret");
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe("gemini-test");
    expect(body.messages[0]).toEqual({ role: "system", content: "s" });
  });

  it("says so when the model runs out of room before replying (all thinking, no draft)", async () => {
    vi.stubEnv("PARLEY_API_KEY", "k");
    vi.stubEnv("PARLEY_BASE_URL", "https://parley.example/v1");
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: "" }, finish_reason: "length" }] })));
    await expect(completeText({ system: "s", messages: [{ role: "user", content: "q" }], fetchImpl })).rejects.toBeInstanceOf(LlmTooLongError);
  });

  it("streams the reply as it's written, from server-sent events split at odd places", async () => {
    vi.stubEnv("PARLEY_API_KEY", "k");
    vi.stubEnv("PARLEY_BASE_URL", "https://parley.example/v1");
    const sse = [
      'data: {"choices":[{"delta":{"role":"assistant"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"1. Hook"}}]}\n\ndata: {"choi',
      'ces":[{"delta":{"content":" one"}}]}\n\n',
      'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
    ];
    const body = new ReadableStream({ start(c) { for (const s of sse) c.enqueue(new TextEncoder().encode(s)); c.close(); } });
    const fetchImpl = vi.fn(async () => new Response(body));
    const out: string[] = [];
    for await (const chunk of streamText({ system: "s", messages: [{ role: "user", content: "q" }], fetchImpl })) out.push(chunk);
    expect(out).toEqual(["1. Hook", " one"]);
    expect(JSON.parse(String((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body)).stream).toBe(true);
  });

  it("a stream that ends with no words because it ran out of room is a too-long error", async () => {
    vi.stubEnv("PARLEY_API_KEY", "k");
    vi.stubEnv("PARLEY_BASE_URL", "https://parley.example/v1");
    const fetchImpl = vi.fn(async () => new Response('data: {"choices":[{"delta":{},"finish_reason":"length"}]}\n\ndata: [DONE]\n\n'));
    const run = async () => {
      for await (const _ of streamText({ system: "s", messages: [{ role: "user", content: "q" }], fetchImpl })) void _;
    };
    await expect(run()).rejects.toBeInstanceOf(LlmTooLongError);
  });

  it("tidies a draft and lists its [CHECK] items", () => {
    expect(cleanDraft("```\n**Slide 1** [CHECK: date]\nmore [CHECK: date]\n```")).toEqual({ text: "Slide 1 [CHECK: date]\nmore [CHECK: date]", checks: ["[CHECK: date]"] });
  });

  it("surfaces HTTP errors", async () => {
    vi.stubEnv("PARLEY_API_KEY", "secret");
    vi.stubEnv("PARLEY_BASE_URL", "https://parley.example/v1");
    const fetchImpl = vi.fn(async () => new Response("nope", { status: 401 }));
    await expect(completeJson({ system: "s", messages: [], schema: z.object({}), fetchImpl })).rejects.toThrow(/401/);
  });

  it("passes image parts through and lets Edit use its own model", async () => {
    vi.stubEnv("PARLEY_API_KEY", "secret");
    vi.stubEnv("PARLEY_BASE_URL", "https://parley.example/v1");
    vi.stubEnv("PARLEY_MODEL", "claude-haiku-4-5");
    vi.stubEnv("PARLEY_EDIT_MODEL", "claude-sonnet-test");
    const { editModel } = await import("@/lib/llm");
    expect(editModel()).toBe("claude-sonnet-test");
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] })));
    const parts = [
      { type: "text" as const, text: "Shot s1-V01" },
      { type: "image_url" as const, image_url: { url: "data:image/jpeg;base64,AAAA" } },
    ];
    await completeJson({ system: "s", messages: [{ role: "user", content: parts }], schema: z.object({ ok: z.boolean() }), model: editModel(), fetchImpl });
    const body = JSON.parse((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.model).toBe("claude-sonnet-test");
    expect(body.messages[1].content).toEqual(parts);
    vi.stubEnv("PARLEY_EDIT_MODEL", "");
    expect(editModel()).toBe("claude-haiku-4-5");
  });
});

describe("tone map (no AI on Chartbeat data)", () => {
  it("prefers serious when sections conflict and returns null when unknown", () => {
    expect(toneForSections(["Crime", "Local News"])).toBe("serious");
    expect(toneForSections(["food"])).toBe("light");
    expect(toneForSections(["crime", "pets"])).toBe("serious");
    expect(toneForSections(["misc"])).toBeNull();
  });

  it("only tags Chartbeat stories", () => {
    const base = { title: "t", url: null, concurrents: 0, capturedAt: "", tone: null, toneSource: null } as unknown as Story;
    expect(mapTones([{ ...base, id: "1", source: "chartbeat", sections: ["food"] }, { ...base, id: "2", source: "watchlist", sections: ["food"] }])).toEqual([{ id: "1", tone: "light" }]);
  });
});

describe("Write's target length", () => {
  it("goes to the AI as its own instruction with a word budget, for the video scripts only", () => {
    const block = lengthBlock(30, ["tiktok", "x"]);
    expect(block).toContain("Target length for the tiktok script: about 30 seconds read aloud, so about 75 spoken words");
    expect(block).toContain("replaces the usual length in the platform rules");
    expect(block).toContain("never pad or add facts");
    expect(lengthBlock(90, ["instagram", "facebook"])).toContain("facebook, instagram scripts: about 90 seconds read aloud, so about 225 spoken words");
    // No length, or only an X post or a long YouTube video: nothing to time.
    expect(lengthBlock(null, ["tiktok"])).toBe("");
    expect(lengthBlock(30, ["x", "youtube"])).toBe("");
  });

  it("recommends the range every picked platform with guidance agrees on", () => {
    expect(recommendedRange(["tiktok", "youtube_shorts"])).toEqual([30, 60]);
    expect(recommendedRange(["instagram", "tiktok"])).toEqual([30, 70]);
    expect(recommendedRange(["x", "tiktok"])).toEqual([30, 70]);
    expect(recommendedRange(["x"])).toBeNull();
    expect(recommendedRange([])).toBeNull();
  });
});

describe("a JSON reply that can't be read", () => {
  it("asks once more, and reports a reply cut off at the token limit as too long", async () => {
    vi.stubEnv("PARLEY_API_KEY", "k");
    vi.stubEnv("PARLEY_BASE_URL", "https://parley.example/v1");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const replies = ["Here are your drafts, I hope they help!", '{"ok": true}'];
    const reply = (content: string, finish = "stop") => new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason: finish }] }));
    let calls = 0;
    const fetchImpl = (async () => reply(replies[calls++])) as unknown as typeof fetch;
    await expect(completeJson({ system: "s", messages: [], schema: z.object({ ok: z.boolean() }), fetchImpl })).resolves.toEqual({ ok: true });
    expect(calls).toBe(2);
    const cut = (async () => reply('{"versions": [{"platform": "tiktok", "script": "We wait', "length")) as unknown as typeof fetch;
    await expect(completeJson({ system: "s", messages: [], schema: z.object({}), fetchImpl: cut })).rejects.toBeInstanceOf(LlmTooLongError);
  });
});
