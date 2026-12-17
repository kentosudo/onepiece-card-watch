-- フェーズ2: カードゲーム種別と監視対象カード

-- カードゲームの種類（将来、ほかのカードゲームにも対応するため）
create table public.games (
  id text primary key,
  name text not null,
  created_at timestamptz not null default now()
);

alter table public.games enable row level security;

create policy "ログイン中のユーザーはゲーム一覧を読める"
  on public.games for select
  to authenticated
  using (true);

insert into public.games (id, name) values ('onepiece', 'ワンピースカードゲーム');

-- 監視対象カード
-- 「コミパラ」「PSA10」「日本語版」などの条件はコードに固定せず、ここの列として持つ
create table public.cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  game_id text not null default 'onepiece' references public.games (id),
  card_number text not null,                       -- 例: OP05-119
  name text not null,                              -- 例: モンキー・D・ルフィ
  set_name text,                                   -- 収録弾
  variant text not null default 'コミックパラレル', -- 対象のバージョン
  language text not null default 'ja',             -- ja = 日本語版
  grading_company text not null default 'PSA',
  grade text not null default '10',
  image_url text,
  search_keywords text[] not null default '{}',    -- 出品タイトルの判定に使う追加キーワード
  exclude_keywords text[] not null default '{}',   -- このカードだけで除外するキーワード
  memo text,
  alert_threshold_pct numeric(5, 2)                -- お得判定の閾値（%）。空なら全体設定を使う
    check (alert_threshold_pct is null or (alert_threshold_pct > 0 and alert_threshold_pct < 100)),
  is_active boolean not null default true,         -- false にすると監視を止める
  needs_review boolean not null default false,     -- 「要確認」の印
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cards_unique_per_user unique (user_id, game_id, card_number, variant, language, grading_company, grade)
);

create index cards_user_game_idx on public.cards (user_id, game_id);

alter table public.cards enable row level security;

-- 自分のカードだけ読める・作れる・変えられる・消せる
create policy "自分のカードを読める"
  on public.cards for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "自分のカードを作れる"
  on public.cards for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "自分のカードを変更できる"
  on public.cards for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "自分のカードを削除できる"
  on public.cards for delete to authenticated
  using ((select auth.uid()) = user_id);

-- updated_at を自動で更新する
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger cards_set_updated_at
  before update on public.cards
  for each row execute function public.set_updated_at();

-- ログインしていない人（anon）には一切触らせない
revoke all on public.cards from anon;
revoke all on public.games from anon;
grant select on public.games to authenticated;
grant select, insert, update, delete on public.cards to authenticated;
