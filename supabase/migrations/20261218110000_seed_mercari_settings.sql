-- フェーズ6: メルカリの取得条件（要確認）。表の変更はなし（設定の行を足すだけ）
insert into public.settings (user_id, game_id, key, value, description, needs_review)
select u.id, 'onepiece', 'mercari.search',
  '{"enabled":true,"query_template":"{card_number} PSA10","sort":"price","order":"desc","wait_seconds":6,"rotation_hours":3,"max_items":120,"price_min_jpy":20000}'::jsonb,
  'メルカリの取得条件。ログインせず公開の検索結果だけを読む。販売中・高い順（コミパラなど高額なバージョンを先に読む）。リクエストの間は 「wait_seconds」 秒（5秒未満にはしない）、各カードは 「rotation_hours」 時間に1回。「price_min_jpy」 円より安い出品は検索しない（通常版で埋まるのを防ぐ）。ブロックを疑ったら止めて LINE で知らせる',
  true
from auth.users u
where u.email = 'kentosudo04@gmail.com'
on conflict (user_id, game_id, key) do nothing;
