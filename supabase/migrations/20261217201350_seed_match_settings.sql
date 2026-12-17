-- フェーズ3: タイトル判定の初期設定（すべて「要確認」。設定画面ができたら変更できる）
insert into public.settings (user_id, game_id, key, value, description, needs_review)
select u.id, 'onepiece', s.key, s.value::jsonb, s.description, true
from auth.users u
cross join (values
  ('match.exclude_keywords',
   '["PSA 9","PSA9","PSA 8","PSA8","PSA 7","PSA7","BGS","CGC","ARS","SGC","未鑑定","鑑定なし","raw","まとめ","まとめ売り","セット売り","lot","bundle","プロキシ","proxy","custom","オリパ","English","英語版","EN","Korean","韓国語","Chinese","中国語","簡体字"]',
   'どのカードでも、この言葉が入った出品は対象外にする'),
  ('match.variant_aliases',
   '{"コミックパラレル":["コミパラ","コミックパラレル","漫画背景","漫画","manga","comic parallel"],"レッドスーパーパラレル":["レッド","赤","red"],"ゴールドスーパーパラレル":["ゴールド","金","gold"],"4周年スーパーパラレル":["4周年","4th anniversary","anniversary"],"サイン入りパラレル":["サイン","signature","signed"],"イベント漫画背景パラレル":["漫画背景","漫画","manga"]}',
   'バージョンごとの言い換え。出品タイトルにどれか1つが入っていればそのバージョンとみなす'),
  ('match.variant_priority',
   '["レッドスーパーパラレル","ゴールドスーパーパラレル","4周年スーパーパラレル","サイン入りパラレル","イベント漫画背景パラレル","コミックパラレル"]',
   '複数のバージョンに当てはまるときに優先する順（先頭ほど優先）'),
  ('ebay.search',
   '{"marketplace":"EBAY_US","delivery_country":"JP","buying_options":["FIXED_PRICE"],"page_size":200,"max_pages":3}',
   'eBay の検索条件。日本へ発送可・即決のみ。1回の検索で最大200件×3ページまで')
) as s(key, value, description)
where u.email = 'kentosudo04@gmail.com'
on conflict (user_id, game_id, key) do nothing;
