-- Reference data the app needs on day one. Not user data.
-- Generated from lib/fixtures/reference.ts — keep the two in sync (tests/reference.test.ts checks).

insert into public.ranking_settings (w_chartbeat, w_fit, light_count, serious_count, feed_size)
values (0.7, 0.3, 2, 4, 8);

-- Beats MSJs pick on their profile, mapped to Chartbeat section names.
-- CBS's real section names are unknown until we get Chartbeat access; update then.
insert into public.beat_section_map (beat, chartbeat_section) values
  ('crime', 'crime'),
  ('crime', 'local-news'),
  ('courts', 'courts'),
  ('courts', 'crime'),
  ('politics', 'politics'),
  ('politics', 'elections'),
  ('weather', 'weather'),
  ('weather', 'climate'),
  ('health', 'health'),
  ('education', 'education'),
  ('transportation', 'transportation'),
  ('transportation', 'traffic'),
  ('business', 'business'),
  ('business', 'money'),
  ('sports', 'sports'),
  ('features', 'lifestyle'),
  ('features', 'entertainment'),
  ('features', 'food'),
  ('community', 'community'),
  ('community', 'local-news');

-- Internal URLs for WolfTech, iNews, Mimir, EDIUS and Prism come from CBS; until
-- then web_url is null and the Tools page shows "Link needed".
insert into public.tool_links (name, description, web_url, app_url, sort) values
  ('Chartbeat', 'What readers are on right now', 'https://chartbeat.com/publishing/dashboard/', null, 10),
  ('WolfTech', 'Pitches, story homepage, source notes', null, null, 20),
  ('iNews', 'Rundowns and scripts', null, null, 30),
  ('Mimir', 'Footage, transcripts, sharing with social', null, null, 40),
  ('Stratus EDIUS', 'Station edit and video server', null, null, 50),
  ('Premiere Pro', 'Edit on laptop or iPhone', 'https://www.adobe.com/products/premiere.html', null, 60),
  ('Prism', 'Web CMS', null, null, 70),
  ('Slack', 'Message the social team', 'https://slack.com/signin', 'slack://open', 80);
