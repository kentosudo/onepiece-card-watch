-- フェーズ4: 為替レート・出品ごとの日次価格（円）・費用の設定値

-- 為替レート（1日1回。全ユーザー共通の公開データなので user_id は持たない）
create table public.fx_rates (
  date date not null,          -- レートの日付（提供元が出した日付）
  base text not null,          -- 例 USD
  quote text not null,         -- 例 JPY
  rate numeric(14, 6) not null,
  source text not null default 'frankfurter',
  fetched_at timestamptz not null default now(),
  primary key (date, base, quote)
);

alter table public.fx_rates enable row level security;
create policy "ログインしていれば為替を読める" on public.fx_rates for select to authenticated using (true);

-- 出品ごと・日ごとの最安の実質支払額（円）。相場（直近7日の日次最安値の中央値）の計算に使う
create table public.listing_daily_prices (
  listing_id uuid not null references public.listings (id) on delete cascade,
  date date not null,                     -- 日本時間の日付
  user_id uuid not null references auth.users (id) on delete cascade,
  game_id text not null default 'onepiece' references public.games (id),
  card_id uuid not null references public.cards (id) on delete cascade,
  site text not null,
  total_jpy integer not null,             -- その日に見た一番安い実質支払額（円）
  updated_at timestamptz not null default now(),
  primary key (listing_id, date)
);

create index listing_daily_prices_card_idx on public.listing_daily_prices (card_id, date);

alter table public.listing_daily_prices enable row level security;
create policy "自分の日次価格を読める" on public.listing_daily_prices for select to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.fx_rates, public.listing_daily_prices from anon;
grant select on public.fx_rates, public.listing_daily_prices to authenticated;
