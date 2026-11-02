import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({
  serviceRepo: () => ({ ingestChartbeat: async () => 3, listUntaggedChartbeat: async () => [], setAiTones: async () => 0, purgeChatLog: async () => 2 }),
}));

const { GET: chartbeat } = await import("@/app/api/cron/chartbeat/route");
const { GET: cleanup } = await import("@/app/api/cron/cleanup/route");

const req = (auth?: string) => new Request("http://localhost/api/cron/x", { headers: auth ? { authorization: auth } : {} });

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("cron routes", () => {
  it.each([
    ["chartbeat", chartbeat],
    ["cleanup", cleanup],
  ])("%s rejects requests without the secret", async (_name, handler) => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    expect((await handler(req())).status).toBe(401);
    expect((await handler(req("Bearer wrong"))).status).toBe(401);
  });

  it("rejects everything when no secret is configured", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await chartbeat(req("Bearer "))).status).toBe(401);
  });

  it("runs with the right secret", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const res = await chartbeat(req("Bearer s3cret"));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ source: "fixture", ingested: 3, tagged: 0 });
    const res2 = await cleanup(req("Bearer s3cret"));
    expect(await res2.json()).toMatchObject({ deleted: 2 });
  });
});
