-- Nov 3: the social team assigns stories (max 2 per MSJ a day), writes in
-- stories from the editorial meeting (more than five), and MSJs can flag
-- b-roll worth a social post.

-- Editorial-meeting write-ins: up to 20 a day (was a 5-slot watch list).
alter table public.watchlist_items drop constraint if exists watchlist_items_rank_check;
alter table public.watchlist_items add constraint watchlist_items_rank_check check (rank between 1 and 20);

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
  if jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) > 20 then
    return jsonb_build_object('ok', false, 'error', 'invalid_entries');
  end if;

  delete from watchlist_items where date = p_date;

  for v_entry in select value from jsonb_array_elements(p_entries) loop
    v_rank := (v_entry ->> 'rank')::int;
    v_tone := (v_entry ->> 'tone')::public.story_tone;
    v_story := nullif(v_entry ->> 'story_id', '')::uuid;
    v_title := btrim(coalesce(v_entry ->> 'title', ''));
    v_url := nullif(btrim(coalesce(v_entry ->> 'url', '')), '');

    if v_story is not null then
      if v_title <> '' then
        update stories set title = left(v_title, 300) where id = v_story and source = 'watchlist';
        if v_url is not null and not exists (select 1 from stories where normalized_url = v_url and id <> v_story) then
          update stories set normalized_url = v_url where id = v_story and source = 'watchlist';
        end if;
      end if;
    else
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

-- Assigning: at most 2 active stories per MSJ per station day.
create or replace function public.reassign_story(p_story_id uuid, p_new_msj uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_row pickups%rowtype;
  v_new uuid;
  v_load int;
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

  -- Serialize assignments to the same MSJ so two drops can't both pass the cap.
  perform pg_advisory_xact_lock(hashtextextended(p_new_msj::text, 0));

  select * into v_row from pickups where story_id = p_story_id and released_at is null for update;
  if found then
    if v_row.status = 'posted' then
      return jsonb_build_object('ok', false, 'error', 'posted_locked');
    end if;
    if v_row.msj_id = p_new_msj then
      return jsonb_build_object('ok', true, 'pickup_id', v_row.id);
    end if;
  end if;

  select count(*) into v_load from pickups
  where msj_id = p_new_msj and released_at is null
    and (claimed_at at time zone 'America/New_York')::date = ny_today();
  if v_load >= 2 then
    return jsonb_build_object('ok', false, 'error', 'msj_full');
  end if;

  if v_row.id is not null then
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

-- B-roll notes: an MSJ tells the social team what else is in their footage.
create table public.broll_flags (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.stories (id) on delete cascade,
  msj_id uuid not null references public.profiles (id) on delete cascade,
  message text not null check (char_length(btrim(message)) between 1 and 1000),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id)
);
create index broll_flags_open on public.broll_flags (created_at desc) where resolved_at is null;

grant select, insert on public.broll_flags to authenticated;
grant update (resolved_at, resolved_by) on public.broll_flags to authenticated;
alter table public.broll_flags enable row level security;

create policy broll_read on public.broll_flags for select to authenticated
  using (public.is_social() or msj_id = auth.uid());
create policy broll_insert_own on public.broll_flags for insert to authenticated
  with check (msj_id = auth.uid() and resolved_at is null);
create policy broll_social_resolve on public.broll_flags for update to authenticated
  using (public.is_social()) with check (public.is_social());

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.broll_flags;
  end if;
end
$$;
