-- Re-publishing the watch list must not orphan MSJ claims. A slot that names an
-- existing story keeps it; a title/url sent with it renames a typed-in story in
-- place (never a published Chartbeat story).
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
