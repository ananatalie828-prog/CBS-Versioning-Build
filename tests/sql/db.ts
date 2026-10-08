import { PGlite, type Transaction } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");

/** Fresh database with the stub auth schema and every migration applied. */
export async function freshDb(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(readFileSync(path.join(root, "tests/sql/supabase-stub.sql"), "utf8"));
  const dir = path.join(root, "supabase/migrations");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(path.join(dir, file), "utf8"));
  }
  return db;
}

/** Creates an auth user (the trigger creates the profile) and returns its id. */
export async function addUser(db: PGlite, name: string, role: "msj" | "social" | "admin" = "msj") {
  const id = crypto.randomUUID();
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values ($1, $2, $3, $4)`,
    [id, `${name.toLowerCase()}@example.com`, { name }, { role }],
  );
  return id;
}

/** Runs fn as a signed-in user, with RLS applied, in its own transaction. */
export async function asUser<T>(db: PGlite, uid: string, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec(`set local role authenticated`);
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
    return fn(tx);
  });
}

export async function addStory(db: PGlite, title = "A story", source: "chartbeat" | "watchlist" = "chartbeat") {
  const res = await db.query<{ id: string }>(
    `insert into stories (source, title, normalized_url) values ($1, $2, $3) returning id`,
    [source, title, source === "chartbeat" ? `https://www.example.com/${crypto.randomUUID()}` : null],
  );
  return res.rows[0].id;
}

export async function call<T = Record<string, unknown>>(tx: Transaction, sql: string, params: unknown[] = []) {
  const res = await tx.query<{ r: T }>(`select ${sql} as r`, params);
  return res.rows[0].r;
}
