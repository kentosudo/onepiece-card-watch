-- フェーズ4: 実質支払額・お得判定・売却時の手取りの初期設定（すべて「要確認」。根拠URLつき）
insert into public.settings (user_id, game_id, key, value, description, source_url, needs_review)
select u.id, 'onepiece', s.key, s.value::jsonb, s.description, s.source_url, true
from auth.users u
cross join (values
  ('cost.ebay',
   '{"card_fx_fee_pct":2.0,"default_shipping_usd":null}',
   'eBay で買うときの追加費用。card_fx_fee_pct = カード会社の海外利用手数料（%）。送料が不明な出品は default_shipping_usd を使う（空なら「送料不明」として扱う）。手数料率はカード会社ごとに違う',
   null),
  ('cost.import_tax',
   '{"taxable_ratio":0.6,"exempt_limit_jpy":10000,"duty_pct":3.2,"consumption_tax_pct":10,"handling_fee_jpy":0}',
   '個人輸入の税金の見積もり（eBay が関税額を出していない出品だけに使う）。課税価格 =（商品代×taxable_ratio＋送料）。課税価格が exempt_limit_jpy 以下なら免税。関税率はトレカの分類で変わる（9504.40 なら暫定3.2%、印刷物 4911 なら無税）。通関料は配送会社による',
   'https://www.customs.go.jp/tetsuzuki/c-answer/imtsukan/1006_jr.htm'),
  ('cost.mercari',
   '{"payment_fee_jpy":0,"default_shipping_jpy":0}',
   'メルカリで買うときの追加費用。購入者の販売手数料はなし。支払方法によって支払手数料がかかる（金額は未確認）。送料は通常は商品代に込み、着払いの出品のみ別',
   'https://static.jp.mercari.com/tokutei'),
  ('cost.snkrdunk',
   '{"buyer_fee_pct":0,"shipping_jpy":300}',
   'スニダンで買うときの追加費用。トレカの即購入は購入手数料なし、トレカ（シングル）の配送料300円（税込）',
   'https://help.snkrdunk-guide.com/ja/articles/%E8%B3%BC%E5%85%A5%E8%80%85%E3%81%AB%E3%81%8B%E3%81%8B%E3%82%8B%E5%88%A9%E7%94%A8%E6%96%99%E3%81%8C%E7%9F%A5%E3%82%8A%E3%81%9F%E3%81%84-93e0846d'),
  ('sell.snkrdunk',
   '{"fee_pct":9.5,"payout_fee_jpy_under_30000":200,"payout_fee_jpy_30000_or_more":300}',
   'スニダンで売るときの費用（手取りの見込みに使う）。販売手数料は会員ランク REGULAR の 9.5%、振込手数料は3万円未満200円・3万円以上300円',
   'https://snkrdunk.com/guide/rank'),
  ('sell.mercari',
   '{"fee_pct":10,"payout_fee_jpy":200}',
   'メルカリで売るときの費用。販売手数料10%。振込手数料の金額は未確認',
   'https://static.jp.mercari.com/tokutei'),
  ('sell.default_site',
   '"snkrdunk"',
   '手取りの見込みに使う売却先',
   null),
  ('deal.rules',
   '{"default_threshold_pct":15,"great_multiplier":2,"market_days":7,"min_days":3,"level_days":90,"change_days":30}',
   'お得判定。相場より default_threshold_pct% 以上安ければ「お得」、その great_multiplier 倍以上なら「かなりお得」（カードごとの閾値があればそちら）。相場 = 直近 market_days 日の日次最安値の中央値（min_days 日分未満は判定しない）',
   null),
  ('fx.source',
   '{"provider":"frankfurter","url":"https://api.frankfurter.dev/v2/rates"}',
   '為替レートの取得先（1日1回、無料・キー不要）',
   'https://frankfurter.dev/')
) as s(key, value, description, source_url)
where u.email = 'kentosudo04@gmail.com'
on conflict (user_id, game_id, key) do nothing;
