/**
 * Loads FAKE data into a Supabase project for the demo/showcase: five people,
 * thirty trending stories, today's watch list and a couple of pickups.
 *   SEED_FAKE_DATA=1 npm run seed:demo
 * Refuses to run without SEED_FAKE_DATA=1 so the pilot project never gets fake rows.
 */
import { createClient } from "@supabase/supabase-js";
import { DEMO_PEOPLE } from "../lib/fixtures/people";
import { FIXTURE_STORIES } from "../lib/fixtures/stories";
import { stationDate } from "../lib/time";

if (process.env.SEED_FAKE_DATA !== "1") {
  console.error("Refusing to seed: set SEED_FAKE_DATA=1, and only against the demo project.");
  process.exit(1);
}
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const must = <T,>(r: { data: T; error: { message: string } | null }, what: string): NonNullable<T> => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data as NonNullable<T>;
};

// People (demo emails are example.com, so no one gets mail).
const ids: Record<string, string> = {};
for (const p of DEMO_PEOPLE) {
  const res = await db.auth.admin.createUser({ email: p.email, email_confirm: true, user_metadata: { name: p.name }, app_metadata: { role: p.role } });
  if (res.error && !/already/i.test(res.error.message)) throw res.error;
  const id = res.data.user?.id ?? must(await db.from("profiles").select("id").eq("email", p.email).single(), "profile lookup").id;
  must(await db.from("profiles").update({ name: p.name, role: p.role, beats: p.beats }).eq("id", id), "profile update");
  ids[p.email] = id;
}

// Trending stories, tagged as the AI tagger would.
must(await db.rpc("ingest_chartbeat", { p_rows: FIXTURE_STORIES.map(({ tone: _t, ...s }) => s) }), "ingest");
const stories = must(await db.from("stories").select("id, normalized_url").eq("source", "chartbeat"), "stories") as { id: string; normalized_url: string }[];
const idByUrl = new Map(stories.map((s) => [s.normalized_url, s.id]));
must(
  await db.rpc("set_ai_tones", { p_tones: FIXTURE_STORIES.map((s) => ({ id: idByUrl.get(s.url), tone: s.tone })).filter((t) => t.id) }),
  "tones",
);

// The editorial-meeting list starts empty: the social team types it in.
const date = stationDate();
must(await db.from("watchlist_items").delete().eq("date", date), "clear watch list");

// Two pickups so every card state shows.
const [, jordan, casey] = DEMO_PEOPLE;
await db.from("pickups").insert({ story_id: idByUrl.get(FIXTURE_STORIES[0].url), msj_id: ids[jordan.email], status: "editing" });
await db.from("pickups").insert({
  story_id: idByUrl.get(FIXTURE_STORIES[8].url),
  msj_id: ids[casey.email],
  status: "posted",
  platform_links: { instagram: "https://www.instagram.com/p/EXAMPLE" },
});
console.log(`seeded ${DEMO_PEOPLE.length} people, ${stories.length} stories, an empty editorial list for ${date}`);
