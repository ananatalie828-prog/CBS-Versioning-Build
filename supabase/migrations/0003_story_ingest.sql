-- Story ingest: one upsert used by the Chartbeat cron (service role) and the
-- social team's CSV import. Updates title/sections/readers/capture time only;
-- never touches source or tone, so a manual tone always survives a refresh.

create or replace function public._upsert_stories(p_rows jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_count integer;
begin
  with incoming as (
    select distinct on (r ->> 'url')
      r ->> 'url' as url,
      left(btrim(r ->> 'title'), 300) as title,
      coalesce(array(select jsonb_array_elements_text(r -> 'sections')), '{}') as sections,
      greatest(0, coalesce((r ->> 'concurrents')::int, 0)) as concurrents
    from jsonb_array_elements(p_rows) r
    where coalesce(r ->> 'url', '') ~ '^https://' and btrim(coalesce(r ->> 'title', '')) <> ''
  ), upserted as (
    insert into stories (source, normalized_url, title, sections, concurrents, captured_at)
    select 'chartbeat', url, title, sections, concurrents, now() from incoming
    on conflict (normalized_url) do update
      set title = excluded.title,
          sections = excluded.sections,
          concurrents = excluded.concurrents,
          captured_at = excluded.captured_at
    returning 1
  )
  select count(*) into v_count from upserted;
  return v_count;
end
$$;

-- Cron path: service role only.
create or replace function public.ingest_chartbeat(p_rows jsonb) returns integer
language sql security definer set search_path = public as $$
  select _upsert_stories(p_rows)
$$;

-- CSV path: social/admin only.
create or replace function public.import_stories(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not is_social() then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  return jsonb_build_object('ok', true, 'count', _upsert_stories(p_rows));
end
$$;

-- AI tone tags apply only to published Chartbeat stories without a manual tone.
create or replace function public.set_ai_tones(p_tones jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_count integer;
begin
  update stories s
  set tone = (t ->> 'tone')::public.story_tone, tone_source = 'ai'
  from jsonb_array_elements(p_tones) t
  where s.id = (t ->> 'id')::uuid
    and s.source = 'chartbeat'
    and (s.tone_source is null or s.tone_source = 'ai');
  get diagnostics v_count = row_count;
  return v_count;
end
$$;

-- Social override of a story's tone (always manual).
create or replace function public.set_story_tone(p_story_id uuid, p_tone public.story_tone) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not is_social() then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;
  update stories set tone = p_tone, tone_source = 'manual' where id = p_story_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  return jsonb_build_object('ok', true);
end
$$;

revoke all on function public._upsert_stories(jsonb), public.ingest_chartbeat(jsonb), public.set_ai_tones(jsonb)
  from public, anon, authenticated;
revoke all on function public.import_stories(jsonb), public.set_story_tone(uuid, public.story_tone) from public, anon;
grant execute on function public.import_stories(jsonb), public.set_story_tone(uuid, public.story_tone) to authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.ingest_chartbeat(jsonb), public.set_ai_tones(jsonb) to service_role;
  end if;
end
$$;

-- Stories are written only through the functions above now.
revoke insert, update on public.stories from authenticated;
drop policy if exists stories_social_insert on public.stories;
drop policy if exists stories_social_update on public.stories;
