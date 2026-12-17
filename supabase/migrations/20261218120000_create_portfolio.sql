-- フェーズ7: ポートフォリオ（所有カード）と、毎日の評価額の記録

create table public.holdings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  game_id text not null default 'onepiece' references public.games (id),
  card_id uuid not null references public.cards (id) on delete restrict, -- 所有中のカードは消せない
  quantity integer not null default 1 check (quantity > 0),
  purchase_price_jpy integer not null check (purchase_price_jpy >= 0), -- 1枚あたりの取得額（送料・手数料・関税込み）
  purchase_date date,
  purchase_site text,                       -- ebay / mercari / snkrdunk / other
  cert_number text,                         -- PSA の鑑定番号
  memo text,
  status text not null default 'holding' check (status in ('holding', 'sold')),
  sold_price_jpy integer check (sold_price_jpy is null or sold_price_jpy >= 0), -- 1枚あたりの売値
  sold_fees_jpy integer check (sold_fees_jpy is null or sold_fees_jpy >= 0),   -- 1枚あたりの実際の手数料（空なら設定から見積もる）
  sold_date date,
  sold_site text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint holdings_sold_needs_price check (status = 'holding' or sold_price_jpy is not null)
);

create index holdings_user_game_idx on public.holdings (user_id, game_id, status);
create index holdings_card_idx on public.holdings (card_id);

create trigger holdings_set_updated_at
  before update on public.holdings
  for each row execute function public.set_updated_at();

alter table public.holdings enable row level security;

create policy "自分の所有カードを読める" on public.holdings for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "自分の所有カードを作れる" on public.holdings for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "自分の所有カードを変更できる" on public.holdings for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "自分の所有カードを消せる" on public.holdings for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 毎日の評価額（record:daily が秘密キーで書く。画面からは読むだけ）
create table public.portfolio_snapshots (
  user_id uuid not null references auth.users (id) on delete cascade,
  game_id text not null default 'onepiece' references public.games (id),
  date date not null,
  item_count integer not null,
  cost_jpy bigint not null,         -- 取得額の合計（所有中）
  value_jpy bigint not null,        -- 評価額の合計（相場ベース。相場がないカードは含めない）
  net_jpy bigint not null,          -- 売ったときの手取り見込みの合計
  valued_count integer not null,    -- 評価できた枚数
  updated_at timestamptz not null default now(),
  primary key (user_id, game_id, date)
);

alter table public.portfolio_snapshots enable row level security;

create policy "自分の評価額の記録を読める" on public.portfolio_snapshots for select to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.holdings, public.portfolio_snapshots from anon;
grant select, insert, update, delete on public.holdings to authenticated;
grant select on public.portfolio_snapshots to authenticated;
