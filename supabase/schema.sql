-- =====================================================================
-- 비전트립 공동 장부 — Supabase SQL Editor에 통째로 붙여넣고 Run 하세요.
-- 여러 번 실행해도 안전합니다(idempotent).
-- =====================================================================

-- ---------- 1. 테이블 생성 ----------

-- 설정: 단일 행(id = 1)만 사용 — 기준 환율/예산/작성자 목록을 모든 담당자가 공유
create table if not exists public.trip_settings (
  id            smallint primary key default 1 check (id = 1),
  trip_name     text        not null default '중고등부 해외 비전트립',
  currency_code text        not null default 'USD',
  exchange_rate numeric(14,4) not null default 1400 check (exchange_rate > 0), -- 1 현지화폐 = N원
  budget_krw    numeric(14,0) not null default 5000000 check (budget_krw >= 0),
  authors       text[]      not null default array['교사1','교사2','교사3','교사4','교사5'],
  updated_at    timestamptz not null default now()
);

insert into public.trip_settings (id) values (1) on conflict (id) do nothing;

-- 지출 내역: 현지 금액 + 원화 환산 금액 모두 저장
create table if not exists public.expenses (
  id            uuid primary key default gen_random_uuid(),
  spent_on      date        not null default current_date,
  merchant      text        not null check (char_length(merchant) between 1 and 100),
  category      text        not null default '기타',
  currency      text        not null default 'LOCAL' check (currency in ('LOCAL','KRW')),
  local_amount  numeric(14,2) check (local_amount is null or local_amount > 0), -- 현지 금액 (원화 입력 시 null)
  exchange_rate numeric(14,4),                                                   -- 저장 당시 적용 환율
  krw_amount    numeric(14,0) not null check (krw_amount > 0),                   -- 원화 환산 금액
  memo          text        not null default '',
  author        text        not null check (char_length(author) between 1 and 30),
  receipt_url   text,
  receipt_path  text,
  created_at    timestamptz not null default now()
);

create index if not exists expenses_spent_on_idx on public.expenses (spent_on desc, created_at desc);

-- ---------- 2. RLS: 비로그인(anon) 사용자 읽기/쓰기 허용 ----------
alter table public.trip_settings enable row level security;
alter table public.expenses      enable row level security;

drop policy if exists "anon all trip_settings" on public.trip_settings;
create policy "anon all trip_settings" on public.trip_settings
  for all to anon, authenticated using (true) with check (id = 1);

drop policy if exists "anon all expenses" on public.expenses;
create policy "anon all expenses" on public.expenses
  for all to anon, authenticated using (true) with check (true);

grant select, insert, update, delete on public.trip_settings, public.expenses to anon, authenticated;

-- ---------- 3. Storage: 영수증 공개 버킷 + anon 업로드/삭제 허용 ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "receipts public read"  on storage.objects;
drop policy if exists "receipts anon upload"  on storage.objects;
drop policy if exists "receipts anon delete"  on storage.objects;

create policy "receipts public read" on storage.objects
  for select to anon, authenticated using (bucket_id = 'receipts');

create policy "receipts anon upload" on storage.objects
  for insert to anon, authenticated with check (bucket_id = 'receipts');

create policy "receipts anon delete" on storage.objects
  for delete to anon, authenticated using (bucket_id = 'receipts');
