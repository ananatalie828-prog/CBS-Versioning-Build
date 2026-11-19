import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { aiConfigured, completeJson, completeText, extractJson, LlmTooLongError, streamText } from "@/lib/llm";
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
