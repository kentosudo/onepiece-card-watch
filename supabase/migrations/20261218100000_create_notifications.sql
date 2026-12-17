-- フェーズ5: LINE 通知の記録と通知の設定

-- 送った LINE メッセージ（1回の実行で1通。月の通数・1日の上限の確認に使う）
create table public.line_messages (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  game_id text not null default 'onepiece' references public.games (id),
  kind text not null check (kind in ('deal', 'alert', 'test')),
  status text not null check (status in ('sent', 'failed', 'skipped')),
  item_count integer not null default 0,
  summary text,          -- 送った内容の要約（または失敗・見送りの理由）
  sent_at timestamptz not null default now()
);

create index line_messages_user_idx on public.line_messages (user_id, sent_at desc);

-- 通知した出品（同じ出品を何度も通知しないため）
create table public.notified_listings (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  game_id text not null default 'onepiece' references public.games (id),
  listing_id uuid not null references public.listings (id) on delete cascade,
  card_id uuid not null references public.cards (id) on delete cascade,
  line_message_id bigint references public.line_messages (id) on delete set null,
  rank text not null check (rank in ('good', 'great')),
  total_jpy integer not null,
  market_jpy integer not null,
  discount_pct numeric(5, 2) not null,
  notified_at timestamptz not null default now()
);

create index notified_listings_listing_idx on public.notified_listings (listing_id, notified_at desc);
create index notified_listings_user_idx on public.notified_listings (user_id, notified_at desc);

alter table public.line_messages enable row level security;
alter table public.notified_listings enable row level security;
create policy "自分のLINE送信記録を読める" on public.line_messages for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "自分の通知記録を読める" on public.notified_listings for select to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.line_messages, public.notified_listings from anon;
grant select on public.line_messages, public.notified_listings to authenticated;

-- 通知の設定（要確認）。LINE の無料プランは月200通（プッシュのみ数える・応答は数えない）
insert into public.settings (user_id, game_id, key, value, description, source_url, needs_review)
select u.id, 'onepiece', 'notify.line',
  '{"enabled":true,"quiet_start_hour":0,"quiet_end_hour":7,"daily_message_cap":8,"monthly_message_limit":180,"max_items_per_message":10,"renotify_drop_pct":5,"alert_cooldown_hours":6}'::jsonb,
  'LINE 通知。quiet_start_hour〜quiet_end_hour 時（日本時間）は送らない。1日 daily_message_cap 通まで、月 monthly_message_limit 通まで（無料プランは月200通）。1通に最大 max_items_per_message 件。同じ出品は「かなりお得」に上がったときか、さらに renotify_drop_pct% 以上安くなったときだけ再通知。取得エラーの通知は alert_cooldown_hours 時間に1回まで',
  'https://www.lycbiz.com/jp/service/line-official-account/plan/',
  true
from auth.users u
where u.email = 'kentosudo04@gmail.com'
on conflict (user_id, game_id, key) do nothing;
