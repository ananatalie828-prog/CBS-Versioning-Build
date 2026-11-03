-- Editorial-meeting stories the social team took off a day's list, kept so a
-- mistaken delete can be undone. Social team only.
create table public.watchlist_removed (
  date date not null,
  story_id uuid not null references public.stories (id) on delete cascade,
  angle text not null default '' check (char_length(angle) <= 500),
  removed_by uuid references public.profiles (id) on delete set null,
  removed_at timestamptz not null default now(),
  primary key (date, story_id)
);

grant select, insert, update, delete on public.watchlist_removed to authenticated;
alter table public.watchlist_removed enable row level security;

create policy watchlist_removed_social on public.watchlist_removed for all to authenticated
  using (public.is_social()) with check (public.is_social());
