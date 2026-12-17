-- フェーズ3: 出品・価格の履歴・取得の記録・設定値

-- 設定値（手数料・除外キーワードなど）。数値や言葉をコードに直書きしないため、ここに持つ
create table public.settings (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  game_id text not null default 'onepiece' references public.games (id),
  key text not null,
  value jsonb not null,
  description text,
  source_url text,          -- 根拠のURL
  needs_review boolean not null default false,  -- 「要確認」
  updated_at timestamptz not null default now(),
  primary key (user_id, game_id, key)
);

alter table public.settings enable row level security;

create policy "自分の設定を読める" on public.settings for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "自分の設定を作れる" on public.settings for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "自分の設定を変更できる" on public.settings for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "自分の設定を削除できる" on public.settings for delete to authenticated
  using ((select auth.uid()) = user_id);

create trigger settings_set_updated_at
  before update on public.settings
  for each row execute function public.set_updated_at();

-- 出品（サイトごと・カードごと）
create table public.listings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  game_id text not null default 'onepiece' references public.games (id),
  card_id uuid not null references public.cards (id) on delete cascade,
  site text not null check (site in ('ebay', 'mercari', 'snkrdunk')),
  external_id text not null,              -- サイト側の出品ID
  url text not null,
  title text not null,
  image_url text,
  price numeric(12, 2) not null,
  currency text not null,
  shipping_cost numeric(12, 2),           -- 空 = 不明
  shipping_currency text,
  shipping_type text,                     -- FIXED / CALCULATED など
  import_charges numeric(12, 2),          -- サイトが出した輸入関税・手数料（あれば）
  import_charges_currency text,
  seller text,
  item_country text,                      -- 発送元の国
  status text not null default 'active' check (status in ('active', 'sold', 'removed')),
  is_excluded boolean not null default false,  -- 「これは別物」
  excluded_reason text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),   -- 最後に出品を確認した時刻
  price_changed_at timestamptz,
  status_changed_at timestamptz,
  constraint listings_unique unique (user_id, card_id, site, external_id)
);

create index listings_card_idx on public.listings (card_id, status);
create index listings_user_site_idx on public.listings (user_id, site, status);

alter table public.listings enable row level security;

create policy "自分の出品を読める" on public.listings for select to authenticated
  using ((select auth.uid()) = user_id);
-- 画面からは「これは別物」の切り替えだけ行う（追加・削除は取得スクリプトが行う）
create policy "自分の出品を変更できる" on public.listings for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- 価格の履歴（値下げの判定・相場の計算に使う）
create table public.listing_prices (
  id bigint generated always as identity primary key,
  listing_id uuid not null references public.listings (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  price numeric(12, 2) not null,
  currency text not null,
  shipping_cost numeric(12, 2),
  import_charges numeric(12, 2),
  observed_at timestamptz not null default now()
);

create index listing_prices_listing_idx on public.listing_prices (listing_id, observed_at desc);

alter table public.listing_prices enable row level security;

create policy "自分の価格履歴を読める" on public.listing_prices for select to authenticated
  using ((select auth.uid()) = user_id);

-- 取得の実行記録（「取得エラー」の表示や、APIの使用回数の確認に使う）
create table public.fetch_runs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  game_id text not null default 'onepiece' references public.games (id),
  site text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running', 'success', 'partial', 'error', 'blocked')),
  cards_checked integer not null default 0,
  listings_found integer not null default 0,
  new_listings integer not null default 0,
  api_calls integer not null default 0,
  message text
);

create index fetch_runs_user_site_idx on public.fetch_runs (user_id, site, started_at desc);

alter table public.fetch_runs enable row level security;

create policy "自分の取得記録を読める" on public.fetch_runs for select to authenticated
  using ((select auth.uid()) = user_id);

-- ログインしていない人（anon）には一切触らせない
revoke all on public.settings, public.listings, public.listing_prices, public.fetch_runs from anon;
grant select, insert, update, delete on public.settings to authenticated;
grant select, update on public.listings to authenticated;
grant select on public.listing_prices, public.fetch_runs to authenticated;
