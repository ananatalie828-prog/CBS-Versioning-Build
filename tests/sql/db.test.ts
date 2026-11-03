import { beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { addStory, addUser, asUser, call, freshDb } from "./db";

let db: PGlite;
let ana: string;
let ben: string;
let sam: string; // social
let ada: string; // admin

beforeEach(async () => {
  db = await freshDb();
  ana = await addUser(db, "Ana");
  ben = await addUser(db, "Ben");
  sam = await addUser(db, "Sam", "social");
  ada = await addUser(db, "Ada", "admin");
});

const claim = (uid: string, story: string) =>
  asUser(db, uid, (tx) => call<{ ok: boolean; error?: string; owner_name?: string; pickup_id?: string }>(tx, "claim_story($1)", [story]));

describe("profiles", () => {
  it("creates a profile with the role from app_metadata", async () => {
    const res = await db.query<{ role: string; name: string }>(`select role, name from profiles where id = $1`, [sam]);
    expect(res.rows[0]).toEqual({ role: "social", name: "Sam" });
  });

  it("lets a user edit their name and beats but not their role", async () => {
    await asUser(db, ana, (tx) => tx.query(`update profiles set name = 'Ana E', beats = '{crime}' where id = $1`, [ana]));
    await expect(asUser(db, ana, (tx) => tx.query(`update profiles set role = 'admin' where id = $1`, [ana]))).rejects.toThrow(/permission denied/);
  });

  it("doesn't let a user edit someone else's profile", async () => {
    const res = await asUser(db, ana, (tx) => tx.query(`update profiles set name = 'x' where id = $1`, [ben]));
    expect(res.affectedRows).toBe(0);
  });
});

describe("claims", () => {
  it("lets the first claimant win and tells the second who has it", async () => {
    const story = await addStory(db);
    expect((await claim(ana, story)).ok).toBe(true);
    const second = await claim(ben, story);
    expect(second).toMatchObject({ ok: false, error: "already_claimed", owner_name: "Ana" });
    const again = await claim(ana, story);
    expect(again).toMatchObject({ ok: false, error: "already_yours" });
  });

  it("keeps one active owner even when two claims race", async () => {
    const story = await addStory(db);
    const [a, b] = await Promise.all([claim(ana, story), claim(ben, story)]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    const active = await db.query(`select * from pickups where story_id = $1 and released_at is null`, [story]);
    expect(active.rows).toHaveLength(1);
  });

  it("the unique index blocks a second active pickup even outside the function", async () => {
    const story = await addStory(db);
    await db.query(`insert into pickups (story_id, msj_id) values ($1, $2)`, [story, ana]);
    await expect(db.query(`insert into pickups (story_id, msj_id) values ($1, $2)`, [story, ben])).rejects.toThrow(/duplicate key/);
  });

  it("allows release and reclaim, and logs each event", async () => {
    const story = await addStory(db);
    const { pickup_id } = await claim(ana, story);
    expect((await asUser(db, ben, (tx) => call(tx, "release_pickup($1)", [pickup_id]))).error).toBe("forbidden");
    expect((await asUser(db, ana, (tx) => call(tx, "release_pickup($1)", [pickup_id]))).ok).toBe(true);
    expect((await claim(ben, story)).ok).toBe(true);
    const events = await db.query<{ event: string }>(`select event from pickup_events order by at, event`);
    expect(events.rows.map((r) => r.event).sort()).toEqual(["claim", "claim", "release"]);
  });

  it("locks a story once it's posted", async () => {
    const story = await addStory(db);
    const { pickup_id } = await claim(ana, story);
    expect((await asUser(db, ana, (tx) => call(tx, "set_pickup_status($1, 'editing')", [pickup_id]))).ok).toBe(true);
    expect((await asUser(db, ana, (tx) => call(tx, "set_pickup_status($1, 'posted')", [pickup_id]))).ok).toBe(true);
    expect((await asUser(db, ana, (tx) => call(tx, "release_pickup($1)", [pickup_id]))).error).toBe("posted_locked");
    expect((await asUser(db, ana, (tx) => call(tx, "set_pickup_status($1, 'editing')", [pickup_id]))).error).toBe("posted_locked");
    expect((await asUser(db, sam, (tx) => call(tx, "reassign_story($1, $2)", [story, ben]))).error).toBe("posted_locked");
  });

  it("only the owner changes status", async () => {
    const story = await addStory(db);
    const { pickup_id } = await claim(ana, story);
    expect((await asUser(db, ben, (tx) => call(tx, "set_pickup_status($1, 'editing')", [pickup_id]))).error).toBe("forbidden");
    expect((await asUser(db, sam, (tx) => call(tx, "set_pickup_status($1, 'editing')", [pickup_id]))).error).toBe("forbidden");
  });

  it("lets social reassign, and records it", async () => {
    const story = await addStory(db);
    await claim(ana, story);
    expect((await asUser(db, ana, (tx) => call(tx, "reassign_story($1, $2)", [story, ben]))).error).toBe("forbidden");
    expect((await asUser(db, sam, (tx) => call(tx, "reassign_story($1, $2)", [story, ben]))).ok).toBe(true);
    const owner = await db.query<{ msj_id: string }>(`select msj_id from pickups where story_id = $1 and released_at is null`, [story]);
    expect(owner.rows[0].msj_id).toBe(ben);
    const events = await db.query(`select * from pickup_events where event = 'reassign'`);
    expect(events.rows).toHaveLength(2);
  });

  it("validates platform links", async () => {
    const story = await addStory(db);
    const { pickup_id } = await claim(ana, story);
    const ok = await asUser(db, ana, (tx) => call(tx, "set_platform_links($1, $2)", [pickup_id, { tiktok: "https://tiktok.com/@wbz/1" }]));
    expect(ok.ok).toBe(true);
    const bad = await asUser(db, ana, (tx) => call(tx, "set_platform_links($1, $2)", [pickup_id, { tiktok: "javascript:alert(1)" }]));
    expect(bad.error).toBe("invalid_links");
    const badKey = await asUser(db, ana, (tx) => call(tx, "set_platform_links($1, $2)", [pickup_id, { myspace: "https://x.com" }]));
    expect(badKey.error).toBe("invalid_links");
  });

  it("blocks direct writes to pickups and events", async () => {
    const story = await addStory(db);
    await expect(asUser(db, ana, (tx) => tx.query(`insert into pickups (story_id, msj_id) values ($1, $2)`, [story, ana]))).rejects.toThrow(/permission denied/);
    const { pickup_id } = await claim(ana, story);
    await expect(asUser(db, ana, (tx) => tx.query(`update pickups set status = 'posted' where id = $1`, [pickup_id]))).rejects.toThrow(/permission denied/);
    await expect(asUser(db, ana, (tx) => tx.query(`delete from pickup_events`))).rejects.toThrow(/permission denied/);
  });

  it("hides the audit log from MSJs", async () => {
    const story = await addStory(db);
    await claim(ana, story);
    const msjView = await asUser(db, ana, (tx) => tx.query(`select * from pickup_events`));
    expect(msjView.rows).toHaveLength(0);
    const socialView = await asUser(db, sam, (tx) => tx.query(`select * from pickup_events`));
    expect(socialView.rows).toHaveLength(1);
  });
});

describe("watch list", () => {
  const today = "2026-10-07";

  it("is social-only", async () => {
    const res = await asUser(db, ana, (tx) => call(tx, "save_watchlist($1, $2)", [today, [{ rank: 1, title: "x", tone: "light" }]]));
    expect(res.error).toBe("forbidden");
    await expect(asUser(db, ana, (tx) => tx.query(`insert into watchlist_items (date, rank, story_id) values ($1, 1, gen_random_uuid())`, [today]))).rejects.toThrow(/permission denied/);
  });

  it("creates typed stories, links existing ones, and stores manual tone", async () => {
    const existing = await addStory(db, "Already trending");
    const url = (await db.query<{ normalized_url: string }>(`select normalized_url from stories where id = $1`, [existing])).rows[0].normalized_url;
    const res = await asUser(db, sam, (tx) =>
      call(tx, "save_watchlist($1, $2)", [
        today,
        [
          { rank: 1, title: "Typed-in story", angle: "Lead with the crowd", tone: "light" },
          { rank: 2, title: "Same as trending", url, tone: "serious" },
        ],
      ]),
    );
    expect(res.ok).toBe(true);
    const rows = await db.query<{ rank: number; source: string; tone: string; tone_source: string; story_id: string }>(
      `select w.rank, s.source, s.tone, s.tone_source, w.story_id from watchlist_items w join stories s on s.id = w.story_id order by rank`,
    );
    expect(rows.rows[0]).toMatchObject({ rank: 1, source: "watchlist", tone: "light", tone_source: "manual" });
    expect(rows.rows[1]).toMatchObject({ rank: 2, story_id: existing, tone: "serious", tone_source: "manual" });
  });

  it("replaces the day's list on save", async () => {
    await asUser(db, sam, (tx) => call(tx, "save_watchlist($1, $2)", [today, [{ rank: 1, title: "a", tone: "light" }, { rank: 2, title: "b", tone: "light" }]]));
    await asUser(db, sam, (tx) => call(tx, "save_watchlist($1, $2)", [today, [{ rank: 1, title: "c", tone: "serious" }]]));
    const rows = await db.query(`select * from watchlist_items where date = $1`, [today]);
    expect(rows.rows).toHaveLength(1);
  });

  it("keeps a typed story and its claim when the list is re-published", async () => {
    await asUser(db, sam, (tx) => call(tx, "save_watchlist($1, $2)", [today, [{ rank: 1, title: "Bus shortage", tone: "serious" }]]));
    const story = (await db.query<{ story_id: string }>(`select story_id from watchlist_items`)).rows[0].story_id;
    await claim(ana, story);
    await asUser(db, sam, (tx) => call(tx, "save_watchlist($1, $2)", [today, [{ rank: 2, story_id: story, title: "Bus driver shortage", tone: "serious" }]]));
    const row = (await db.query<{ story_id: string; rank: number; title: string }>(`select w.story_id, w.rank, s.title from watchlist_items w join stories s on s.id = w.story_id`)).rows[0];
    expect(row).toEqual({ story_id: story, rank: 2, title: "Bus driver shortage" });
    const owner = await db.query(`select * from pickups where story_id = $1 and released_at is null and msj_id = $2`, [story, ana]);
    expect(owner.rows).toHaveLength(1);
  });

  it("won't rename a published Chartbeat story", async () => {
    const cb = await addStory(db, "Published headline");
    await asUser(db, sam, (tx) => call(tx, "save_watchlist($1, $2)", [today, [{ rank: 1, story_id: cb, title: "Hijacked", tone: "light" }]]));
    expect((await db.query<{ title: string }>(`select title from stories where id = $1`, [cb])).rows[0].title).toBe("Published headline");
  });

  it("takes up to twenty editorial stories and rejects more", async () => {
    const list = (n: number) => Array.from({ length: n }, (_, i) => ({ rank: i + 1, title: `s${i}`, tone: "light" }));
    expect((await asUser(db, sam, (tx) => call(tx, "save_watchlist($1, $2)", [today, list(20)]))).ok).toBe(true);
    expect((await asUser(db, sam, (tx) => call(tx, "save_watchlist($1, $2)", [today, list(21)]))).error).toBe("invalid_entries");
  });
});

describe("assignment cap", () => {
  const assign = (story: string, msj: string) => asUser(db, sam, (tx) => call<{ ok: boolean; error?: string }>(tx, "reassign_story($1, $2)", [story, msj]));

  it("gives an MSJ at most two stories a day, and unassigning frees a slot", async () => {
    const [a, b, c] = [await addStory(db, "a"), await addStory(db, "b"), await addStory(db, "c")];
    expect((await assign(a, ana)).ok).toBe(true);
    expect((await assign(b, ana)).ok).toBe(true);
    expect(await assign(c, ana)).toMatchObject({ ok: false, error: "msj_full" });
    expect((await assign(a, ana)).ok).toBe(true); // same story, same person: no change
    const { rows } = await db.query<{ id: string }>(`select id from pickups where story_id = $1 and released_at is null`, [a]);
    expect((await asUser(db, sam, (tx) => call(tx, "release_pickup($1)", [rows[0].id]))).ok).toBe(true);
    expect((await assign(c, ana)).ok).toBe(true);
  });

  it("doesn't count yesterday's stories", async () => {
    const [a, b, c] = [await addStory(db, "a"), await addStory(db, "b"), await addStory(db, "c")];
    await assign(a, ben);
    await assign(b, ben);
    await db.query(`update pickups set claimed_at = now() - interval '2 days' where msj_id = $1`, [ben]);
    expect((await assign(c, ben)).ok).toBe(true);
  });
});

describe("b-roll notes", () => {
  it("lets an MSJ flag footage, shows it to the social team and the author only, and lets social resolve it", async () => {
    const story = await addStory(db);
    await asUser(db, ana, (tx) => tx.query(`insert into broll_flags (story_id, msj_id, message) values ($1, $2, 'Drone at 0:45')`, [story, ana]));
    await expect(asUser(db, ana, (tx) => tx.query(`insert into broll_flags (story_id, msj_id, message) values ($1, $2, 'as Ben')`, [story, ben]))).rejects.toThrow(/row-level security/);
    expect((await asUser(db, ben, (tx) => tx.query(`select * from broll_flags`))).rows).toHaveLength(0);
    expect((await asUser(db, sam, (tx) => tx.query(`select * from broll_flags`))).rows).toHaveLength(1);
    expect((await asUser(db, ana, (tx) => tx.query(`update broll_flags set resolved_at = now()`))).affectedRows).toBe(0);
    expect((await asUser(db, sam, (tx) => tx.query(`update broll_flags set resolved_at = now(), resolved_by = $1`, [sam]))).affectedRows).toBe(1);
    await expect(asUser(db, ana, (tx) => tx.query(`update broll_flags set message = 'edited'`))).rejects.toThrow(/permission denied/);
  });
});

describe("ranking settings", () => {
  it("lets social add a version and blocks MSJs", async () => {
    const insert = `insert into ranking_settings (w_chartbeat, w_fit, light_count, serious_count, feed_size, updated_by) values (0.5, 0.5, 3, 3, 6, $1)`;
    await asUser(db, sam, (tx) => tx.query(insert, [sam]));
    await expect(asUser(db, ana, (tx) => tx.query(insert, [ana]))).rejects.toThrow(/row-level security/);
    await expect(asUser(db, sam, (tx) => tx.query(`update ranking_settings set w_fit = 1`))).rejects.toThrow(/permission denied/);
  });

  it("rejects quotas larger than the feed", async () => {
    await expect(
      asUser(db, sam, (tx) =>
        tx.query(`insert into ranking_settings (w_chartbeat, w_fit, light_count, serious_count, feed_size, updated_by) values (1, 0, 5, 5, 6, $1)`, [sam]),
      ),
    ).rejects.toThrow(/check constraint/);
  });
});

describe("stories and admin tables", () => {
  const rows = [
    { url: "https://e.com/a", title: "A", sections: ["crime"], concurrents: 10 },
    { url: "https://e.com/a", title: "A dup", sections: [], concurrents: 1 },
    { url: "not-a-url", title: "bad", sections: [], concurrents: 1 },
  ];

  it("lets social import stories through the function only", async () => {
    const res = await asUser(db, sam, (tx) => call(tx, "import_stories($1)", [rows]));
    expect(res).toEqual({ ok: true, count: 1 });
    expect((await asUser(db, ana, (tx) => call(tx, "import_stories($1)", [rows]))).error).toBe("forbidden");
    await expect(asUser(db, sam, (tx) => tx.query(`insert into stories (source, title) values ('chartbeat', 'x')`))).rejects.toThrow(/permission denied/);
    await expect(asUser(db, ana, (tx) => call(tx, "ingest_chartbeat($1)", [rows]))).rejects.toThrow(/permission denied/);
  });

  it("refreshes readers on re-ingest without touching source or a manual tone", async () => {
    await db.query(`select ingest_chartbeat($1)`, [rows]);
    const id = (await db.query<{ id: string }>(`select id from stories where normalized_url = 'https://e.com/a'`)).rows[0].id;
    await asUser(db, sam, (tx) => call(tx, "set_story_tone($1, 'light')", [id]));
    await db.query(`select set_ai_tones($1)`, [[{ id, tone: "serious" }]]);
    await db.query(`select ingest_chartbeat($1)`, [[{ url: "https://e.com/a", title: "A v2", sections: [], concurrents: 99 }]]);
    const s = (await db.query<{ title: string; concurrents: number; tone: string; tone_source: string }>(`select * from stories where id = $1`, [id])).rows[0];
    expect(s).toMatchObject({ title: "A v2", concurrents: 99, tone: "light", tone_source: "manual" });
  });

  it("never AI-tags a typed-in watch-list story", async () => {
    await asUser(db, sam, (tx) => call(tx, "save_watchlist($1, $2)", ["2026-10-07", [{ rank: 1, title: "Unaired plan" }]]));
    const id = (await db.query<{ id: string }>(`select id from stories where source = 'watchlist'`)).rows[0].id;
    expect((await db.query<{ n: number }>(`select set_ai_tones($1) as n`, [[{ id, tone: "light" }]])).rows[0].n).toBe(0);
  });

  it("restricts tool links and roles to admins", async () => {
    await expect(asUser(db, sam, (tx) => tx.query(`insert into tool_links (name) values ('X')`))).rejects.toThrow(/row-level security/);
    await asUser(db, ada, (tx) => tx.query(`update tool_links set web_url = 'https://mimir.example' where name = 'Mimir'`));
    expect((await asUser(db, sam, (tx) => call(tx, "set_user_role($1, 'admin')", [ana]))).error).toBe("forbidden");
    expect((await asUser(db, ada, (tx) => call(tx, "set_user_role($1, 'social')", [ana]))).ok).toBe(true);
  });
});

describe("chat", () => {
  it("counts questions up to the limit and no further", async () => {
    const counts: number[] = [];
    for (let i = 0; i < 4; i++) counts.push(await asUser(db, ana, (tx) => call<number>(tx, "bump_chat_usage(3)")));
    expect(counts).toEqual([1, 2, 3, -1]);
    expect(await asUser(db, ana, (tx) => call<number>(tx, "chat_usage_today()"))).toBe(3);
  });

  it("keeps the log readable by social only and usage unreadable", async () => {
    await asUser(db, ana, (tx) => call(tx, "log_chat($1, $2)", ["How long is a Reel?", "platform-specs"]));
    expect((await asUser(db, ana, (tx) => tx.query(`select * from chat_log`))).rows).toHaveLength(0);
    expect((await asUser(db, sam, (tx) => tx.query(`select * from chat_log`))).rows).toHaveLength(1);
    await expect(asUser(db, sam, (tx) => tx.query(`select * from chat_usage`))).rejects.toThrow(/permission denied/);
  });
});

describe("recently deleted editorial stories", () => {
  it("only the social team can keep, read and clear them", async () => {
    const story = await addStory(db);
    const insert = (uid: string) => asUser(db, uid, (tx) => tx.query(`insert into watchlist_removed (date, story_id, angle, removed_by) values (current_date, $1, 'angle', $2)`, [story, uid]));
    await expect(insert(ana)).rejects.toThrow(/row-level security/);
    await insert(sam);
    expect((await asUser(db, ana, (tx) => tx.query(`select * from watchlist_removed`))).rows).toHaveLength(0);
    expect((await asUser(db, sam, (tx) => tx.query(`select * from watchlist_removed`))).rows).toHaveLength(1);
    expect((await asUser(db, ana, (tx) => tx.query(`delete from watchlist_removed`))).affectedRows).toBe(0);
    expect((await asUser(db, sam, (tx) => tx.query(`delete from watchlist_removed`))).affectedRows).toBe(1);
  });
});
