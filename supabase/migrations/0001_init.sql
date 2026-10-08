-- MSJ Versioning Hub: schema, row-level security, and claim functions.
--
-- Access model
--   * Every signed-in user can read stories, the watch list, pickups (the board),
--     ranking settings, beat mappings and tool links.
--   * Pickups are never written directly: claim/release/reassign/status changes go
--     through SECURITY DEFINER functions that enforce ownership and status rules
--     and write an immutable pickup_events row.
--   * Watch list and ranking settings are writable by social/admin only.
--   * The cron jobs use the service role, which bypasses RLS.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.app_role as enum ('msj', 'social', 'admin');
create type public.story_source as enum ('chartbeat', 'watchlist');
create type public.story_tone as enum ('light', 'serious');
create type public.tone_source as enum ('ai', 'manual');
create type public.pickup_status as enum ('picked_up', 'editing', 'posted');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  name text not null default '' check (length(name) <= 80),
  role public.app_role not null default 'msj',
  beats text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table public.stories (
  id uuid primary key default gen_random_uuid(),
  source public.story_source not null,
  normalized_url text unique,
  title text not null check (length(title) between 1 and 300),
  sections text[] not null default '{}',
  concurrents integer not null default 0 check (concurrents >= 0),
  captured_at timestamptz not null default now(),
  tone public.story_tone,
  tone_source public.tone_source,
  source_meta jsonb not null default '{}',
  created_at timestamptz not null default now(),
  check ((tone is null) = (tone_source is null))
);
create index stories_source_captured_idx on public.stories (source, captured_at desc);

-- One row per slot per day; dates are America/New_York calendar days.
create table public.watchlist_items (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  rank smallint not null check (rank between 1 and 5),
  story_id uuid not null references public.stories (id) on delete cascade,
  angle text not null default '' check (length(angle) <= 500),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (date, rank),
  unique (date, story_id)
);

create table public.pickups (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.stories (id) on delete cascade,
  msj_id uuid not null references public.profiles (id) on delete cascade,
  status public.pickup_status not null default 'picked_up',
  platform_links jsonb not null default '{}',
  claimed_at timestamptz not null default now(),
  released_at timestamptz,
  updated_at timestamptz not null default now()
);
-- Exactly one active owner per story. claim_story() relies on this index.
create unique index pickups_one_active_owner on public.pickups (story_id) where released_at is null;
create index pickups_msj_idx on public.pickups (msj_id) where released_at is null;

create table public.pickup_events (
  id uuid primary key default gen_random_uuid(),
  pickup_id uuid not null references public.pickups (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  event text not null check (event in ('claim', 'release', 'reassign', 'status', 'links')),
  from_status public.pickup_status,
  to_status public.pickup_status,
  detail jsonb not null default '{}',
  at timestamptz not null default now()
);

-- Append-only: each change is a new row and the latest effective_at wins.
create table public.ranking_settings (
  id uuid primary key default gen_random_uuid(),
  w_chartbeat numeric(4, 3) not null check (w_chartbeat between 0 and 1),
  w_fit numeric(4, 3) not null check (w_fit between 0 and 1),
  light_count integer not null check (light_count >= 0),
  serious_count integer not null check (serious_count >= 0),
  feed_size integer not null check (feed_size between 1 and 30),
  updated_by uuid references public.profiles (id) on delete set null,
  effective_at timestamptz not null default now(),
  check (light_count + serious_count <= feed_size),
  check (w_chartbeat + w_fit > 0)
);

create table public.beat_section_map (
  beat text not null,
  chartbeat_section text not null,
  primary key (beat, chartbeat_section)
);

create table public.tool_links (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text not null default '',
  web_url text,
  app_url text,
  sort integer not null default 0
);

-- Improvement log: question text and the guide page cited. No user id, no answer.
create table public.chat_log (
  id uuid primary key default gen_random_uuid(),
  question text not null check (length(question) <= 2000),
  cited_page text,
  created_at timestamptz not null default now()
);

-- Daily question counter for the per-user limit. Not readable by users.
create table public.chat_usage (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  count integer not null default 0,
  primary key (user_id, day)
);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.ny_today() returns date
language sql stable as $$
  select (now() at time zone 'America/New_York')::date
$$;

create or replace function public.my_role() returns public.app_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.is_social() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('social', 'admin') from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' from public.profiles where id = auth.uid()), false)
$$;

-- New auth users get a profile. Role comes from app_metadata (set by an admin
-- when inviting), never from user-editable metadata.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, name, role)
  values (
    new.id,
    lower(new.email),
    coalesce(new.raw_user_meta_data ->> 'name', ''),
    coalesce((new.raw_app_meta_data ->> 'role')::public.app_role, 'msj')
  )
  on conflict (id) do nothing;
  return new;
end
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Pickup functions
-- ---------------------------------------------------------------------------
create or replace function public.claim_story(p_story_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_pickup uuid;
  v_owner uuid;
  v_owner_name text;
begin
  if v_uid is null or not exists (select 1 from profiles where id = v_uid) then
    return jsonb_build_object('ok', false, 'error', 'not_authenticated');
  end if;
  if not exists (select 1 from stories where id = p_story_id) then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  insert into pickups (story_id, msj_id)
  values (p_story_id, v_uid)
  on conflict (story_id) where released_at is null do nothing
  returning id into v_pickup;

  if v_pickup is null then
    select p.msj_id, pr.name into v_owner, v_owner_name
    from pickups p join profiles pr on pr.id = p.msj_id
    where p.story_id = p_story_id and p.released_at is null;
    return jsonb_build_object(
      'ok', false,
      'error', case when v_owner = v_uid then 'already_yours' else 'already_claimed' end,
      'owner_name', v_owner_name
    );
  end if;

  insert into pickup_events (pickup_id, actor_id, event, to_status)
  values (v_pickup, v_uid, 'claim', 'picked_up');
  return jsonb_build_object('ok', true, 'pickup_id', v_pickup);
end
$$;

create or replace function public.release_pickup(p_pickup_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_row pickups%rowtype;
begin
  select * into v_row from pickups where id = p_pickup_id and released_at is null for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if v_row.msj_id <> v_uid and not is_social() then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;
  if v_row.status = 'posted' then
    return jsonb_build_object('ok', false, 'error', 'posted_locked');
  end if;

  update pickups set released_at = now(), updated_at = now() where id = p_pickup_id;
  insert into pickup_events (pickup_id, actor_id, event, from_status)
  values (p_pickup_id, v_uid, 'release', v_row.status);
  return jsonb_build_object('ok', true);
end
$$;

create or replace function public.reassign_story(p_story_id uuid, p_new_msj uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_row pickups%rowtype;
  v_new uuid;
begin
  if not is_social() then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;
  if not exists (select 1 from profiles where id = p_new_msj) then
    return jsonb_build_object('ok', false, 'error', 'unknown_user');
  end if;
  if not exists (select 1 from stories where id = p_story_id) then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  select * into v_row from pickups where story_id = p_story_id and released_at is null for update;
  if found then
    if v_row.status = 'posted' then
      return jsonb_build_object('ok', false, 'error', 'posted_locked');
    end if;
    if v_row.msj_id = p_new_msj then
      return jsonb_build_object('ok', true, 'pickup_id', v_row.id);
    end if;
    update pickups set released_at = now(), updated_at = now() where id = v_row.id;
    insert into pickup_events (pickup_id, actor_id, event, from_status, detail)
    values (v_row.id, v_uid, 'reassign', v_row.status,
            jsonb_build_object('from_msj', v_row.msj_id, 'to_msj', p_new_msj));
  end if;

  insert into pickups (story_id, msj_id) values (p_story_id, p_new_msj) returning id into v_new;
  insert into pickup_events (pickup_id, actor_id, event, to_status, detail)
  values (v_new, v_uid, 'reassign', 'picked_up',
          jsonb_build_object('from_msj', v_row.msj_id, 'to_msj', p_new_msj));
  return jsonb_build_object('ok', true, 'pickup_id', v_new);
end
$$;

-- picked_up -> editing -> posted. Editing can step back to picked_up; posted is final.
create or replace function public.set_pickup_status(p_pickup_id uuid, p_status public.pickup_status) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_row pickups%rowtype;
begin
  select * into v_row from pickups where id = p_pickup_id and released_at is null for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if v_row.msj_id <> v_uid then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;
  if v_row.status = p_status then
    return jsonb_build_object('ok', true);
  end if;
  if v_row.status = 'posted' then
    return jsonb_build_object('ok', false, 'error', 'posted_locked');
  end if;

  update pickups set status = p_status, updated_at = now() where id = p_pickup_id;
  insert into pickup_events (pickup_id, actor_id, event, from_status, to_status)
  values (p_pickup_id, v_uid, 'status', v_row.status, p_status);
  return jsonb_build_object('ok', true);
end
$$;

-- Links are validated in the app too; the database is the last line.
create or replace function public.set_platform_links(p_pickup_id uuid, p_links jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_row pickups%rowtype;
  v_key text;
  v_val text;
begin
  select * into v_row from pickups where id = p_pickup_id and released_at is null for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if v_row.msj_id <> v_uid then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;
  if jsonb_typeof(p_links) <> 'object' then
    return jsonb_build_object('ok', false, 'error', 'invalid_links');
  end if;
  for v_key, v_val in select key, value from jsonb_each_text(p_links) loop
    if v_key not in ('tiktok', 'instagram', 'youtube') or v_val !~ '^https://[^\s]+$' or length(v_val) > 500 then
      return jsonb_build_object('ok', false, 'error', 'invalid_links');
    end if;
  end loop;

  update pickups set platform_links = p_links, updated_at = now() where id = p_pickup_id;
  insert into pickup_events (pickup_id, actor_id, event, detail)
  values (p_pickup_id, v_uid, 'links', p_links);
  return jsonb_build_object('ok', true);
end
$$;

-- ---------------------------------------------------------------------------
-- Watch list
-- ---------------------------------------------------------------------------
-- Replaces the day's watch list in one transaction. Each entry is either
--   {"rank": 1, "story_id": "...", "angle": "...", "tone": "light"}            (pick an existing story)
--   {"rank": 2, "title": "...", "url": "https://...", "angle": "...", "tone": "serious"}  (type it in)
-- A typed entry whose normalized URL matches an existing story links to that story.
-- The social team's tone is stored as a manual tone, which always beats the AI tag.
create or replace function public.save_watchlist(p_date date, p_entries jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_entry jsonb;
  v_story uuid;
  v_rank int;
  v_tone public.story_tone;
  v_title text;
  v_url text;
begin
  if not is_social() then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;
  if jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) > 5 then
    return jsonb_build_object('ok', false, 'error', 'invalid_entries');
  end if;

  delete from watchlist_items where date = p_date;

  for v_entry in select value from jsonb_array_elements(p_entries) loop
    v_rank := (v_entry ->> 'rank')::int;
    v_tone := (v_entry ->> 'tone')::public.story_tone;
    v_story := nullif(v_entry ->> 'story_id', '')::uuid;
    v_title := btrim(coalesce(v_entry ->> 'title', ''));
    v_url := nullif(btrim(coalesce(v_entry ->> 'url', '')), '');

    if v_story is null then
      if v_title = '' then
        raise exception 'entry % has neither story_id nor title', v_rank using errcode = '22023';
      end if;
      if v_url is not null then
        select id into v_story from stories where normalized_url = v_url;
      end if;
      if v_story is null then
        insert into stories (source, normalized_url, title, tone, tone_source)
        values ('watchlist', v_url, v_title, v_tone, case when v_tone is null then null else 'manual'::public.tone_source end)
        returning id into v_story;
      end if;
    end if;

    if v_tone is not null then
      update stories set tone = v_tone, tone_source = 'manual' where id = v_story;
    end if;

    insert into watchlist_items (date, rank, story_id, angle, created_by)
    values (p_date, v_rank, v_story, coalesce(v_entry ->> 'angle', ''), v_uid);
  end loop;

  return jsonb_build_object('ok', true);
end
$$;

-- ---------------------------------------------------------------------------
-- Chat helpers
-- ---------------------------------------------------------------------------
-- Atomically counts one question against today's limit. Returns the new count,
-- or -1 when the limit was already reached (the question is not counted).
create or replace function public.bump_chat_usage(p_limit integer) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_count integer;
begin
  if v_uid is null then
    return -1;
  end if;
  insert into chat_usage (user_id, day, count) values (v_uid, ny_today(), 1)
  on conflict (user_id, day) do update set count = chat_usage.count + 1
    where chat_usage.count < p_limit
  returning count into v_count;
  return coalesce(v_count, -1);
end
$$;

create or replace function public.chat_usage_today() returns integer
language sql stable security definer set search_path = public as $$
  select coalesce((select count from chat_usage where user_id = auth.uid() and day = ny_today()), 0)
$$;

create or replace function public.log_chat(p_question text, p_cited_page text) returns void
language sql security definer set search_path = public as $$
  insert into chat_log (question, cited_page) values (left(p_question, 2000), p_cited_page)
$$;

create or replace function public.set_user_role(p_user uuid, p_role public.app_role) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;
  update profiles set role = p_role where id = p_user;
  return jsonb_build_object('ok', found);
end
$$;

-- ---------------------------------------------------------------------------
-- Privileges. Supabase grants everything to anon/authenticated by default;
-- start from nothing and grant only what each table needs.
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

grant select on public.profiles, public.stories, public.watchlist_items, public.pickups,
  public.ranking_settings, public.beat_section_map, public.tool_links to authenticated;
grant select on public.pickup_events, public.chat_log to authenticated; -- narrowed by RLS
grant update (name, beats) on public.profiles to authenticated;
grant insert, update on public.stories to authenticated;               -- social only, via RLS
grant insert on public.ranking_settings to authenticated;              -- social only, via RLS
grant insert, update, delete on public.tool_links, public.beat_section_map to authenticated; -- admin only, via RLS

grant execute on function public.ny_today(), public.my_role(), public.is_social(), public.is_admin(),
  public.claim_story(uuid), public.release_pickup(uuid), public.reassign_story(uuid, uuid),
  public.set_pickup_status(uuid, public.pickup_status), public.set_platform_links(uuid, jsonb),
  public.save_watchlist(date, jsonb), public.bump_chat_usage(integer), public.chat_usage_today(),
  public.log_chat(text, text), public.set_user_role(uuid, public.app_role)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.stories enable row level security;
alter table public.watchlist_items enable row level security;
alter table public.pickups enable row level security;
alter table public.pickup_events enable row level security;
alter table public.ranking_settings enable row level security;
alter table public.beat_section_map enable row level security;
alter table public.tool_links enable row level security;
alter table public.chat_log enable row level security;
alter table public.chat_usage enable row level security;

create policy profiles_read on public.profiles for select to authenticated using (true);
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy stories_read on public.stories for select to authenticated using (true);
create policy stories_social_insert on public.stories for insert to authenticated with check (public.is_social());
create policy stories_social_update on public.stories for update to authenticated
  using (public.is_social()) with check (public.is_social());

create policy watchlist_read on public.watchlist_items for select to authenticated using (true);

create policy pickups_read on public.pickups for select to authenticated using (true);

create policy pickup_events_read on public.pickup_events for select to authenticated using (public.is_social());

create policy ranking_read on public.ranking_settings for select to authenticated using (true);
create policy ranking_social_insert on public.ranking_settings for insert to authenticated
  with check (public.is_social() and updated_by = auth.uid());

create policy beat_map_read on public.beat_section_map for select to authenticated using (true);
create policy beat_map_admin on public.beat_section_map for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy tool_links_read on public.tool_links for select to authenticated using (true);
create policy tool_links_admin on public.tool_links for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy chat_log_read on public.chat_log for select to authenticated using (public.is_social());

-- chat_usage: no policies, so no direct access; only bump_chat_usage() touches it.

-- ---------------------------------------------------------------------------
-- Realtime: the board and Today refresh when these change.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.pickups, public.watchlist_items, public.ranking_settings;
  end if;
end
$$;
