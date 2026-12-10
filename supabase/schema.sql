-- =====================================================================
-- 비전트립 공동 장부 (회원가입 + 여러 장부) — Supabase SQL Editor에 통째로 붙여넣고 Run 하세요.
-- 여러 번 실행해도 안전합니다(idempotent).
-- 예전(공용 비밀번호·장부 1개) 버전의 데이터가 있으면 첫 장부로 자동으로 옮깁니다.
-- 맨 아래 결과 표에 나오는 초대 코드로 참여하면 기존 장부를 다시 볼 수 있어요.
-- =====================================================================

-- ---------- 1. 테이블 ----------

-- 장부: 장부마다 이름·현지 화폐·기준 환율·예산·작성자 목록·초대 코드를 가집니다.
create table if not exists public.ledgers (
  id            uuid primary key default gen_random_uuid(),
  name          text          not null check (char_length(name) between 1 and 40),
  currency_code text          not null default 'USD',
  exchange_rate numeric(14,4) not null default 1400 check (exchange_rate > 0), -- 1 현지화폐 = N원
  budget_krw    numeric(14,0) not null default 0 check (budget_krw >= 0),
  authors       text[]        not null default '{}',
  invite_code   text          not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  created_by    uuid          references auth.users(id) on delete set null,
  created_at    timestamptz   not null default now(),
  updated_at    timestamptz   not null default now()
);

-- 장부 멤버 권한: owner = 관리자(설정·멤버 관리·삭제), member = 기록(지출 쓰기), viewer = 보기만
create table if not exists public.ledger_members (
  ledger_id    uuid        not null references public.ledgers(id) on delete cascade,
  user_id      uuid        not null references auth.users(id) on delete cascade,
  role         text        not null default 'member' check (role in ('owner','member')),
  display_name text        not null default '',
  joined_at    timestamptz not null default now(),
  primary key (ledger_id, user_id)
);
create index if not exists ledger_members_user_idx on public.ledger_members (user_id);
alter table public.ledger_members drop constraint if exists ledger_members_role_check;
alter table public.ledger_members add constraint ledger_members_role_check check (role in ('owner','member','viewer'));

-- 지출 내역: 현지 금액 + 원화 환산 금액 모두 저장
create table if not exists public.expenses (
  id            uuid primary key default gen_random_uuid(),
  ledger_id     uuid        references public.ledgers(id) on delete cascade,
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
alter table public.expenses add column if not exists ledger_id uuid references public.ledgers(id) on delete cascade;

-- ---------- 2. 예전 단일 장부 데이터 옮기기 ----------
do $$
declare
  v_ledger uuid;
  has_legacy boolean := to_regclass('public.trip_settings') is not null;
begin
  if not exists (select 1 from public.expenses where ledger_id is null)
     and (not has_legacy or exists (select 1 from public.ledgers)) then
    return;
  end if;
  if has_legacy then
    execute $q$
      insert into public.ledgers (name, currency_code, exchange_rate, budget_krw, authors)
      select left(trip_name, 40), currency_code, exchange_rate, budget_krw, coalesce(authors, '{}')
      from public.trip_settings where id = 1
      returning id
    $q$ into v_ledger;
  end if;
  if v_ledger is null then
    insert into public.ledgers (name) values ('기존 장부') returning id into v_ledger;
  end if;
  update public.expenses set ledger_id = v_ledger where ledger_id is null;
end $$;

alter table public.expenses alter column ledger_id set not null;
drop index if exists public.expenses_spent_on_idx;
create index if not exists expenses_ledger_spent_on_idx on public.expenses (ledger_id, spent_on desc, created_at desc);

-- 예전 공용(anon) 접근은 모두 막습니다.
do $$
begin
  if to_regclass('public.trip_settings') is not null then
    execute 'drop policy if exists "anon all trip_settings" on public.trip_settings';
    execute 'revoke all on public.trip_settings from anon, authenticated';
  end if;
end $$;
drop policy if exists "anon all expenses" on public.expenses;
revoke all on public.expenses from anon;

-- ---------- 3. RLS: 로그인한 사용자는 자기가 속한 장부만 ----------
create or replace function public.is_ledger_member(p_ledger uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.ledger_members where ledger_id = p_ledger and user_id = auth.uid());
$$;

create or replace function public.is_ledger_owner(p_ledger uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.ledger_members where ledger_id = p_ledger and user_id = auth.uid() and role = 'owner');
$$;

create or replace function public.can_write_ledger(p_ledger uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.ledger_members where ledger_id = p_ledger and user_id = auth.uid() and role in ('owner','member'));
$$;

alter table public.ledgers        enable row level security;
alter table public.ledger_members enable row level security;
alter table public.expenses       enable row level security;

drop policy if exists "members read ledgers"   on public.ledgers;
drop policy if exists "members update ledgers" on public.ledgers;
drop policy if exists "owners delete ledgers"  on public.ledgers;
create policy "members read ledgers"   on public.ledgers for select to authenticated using (public.is_ledger_member(id));
create policy "members update ledgers" on public.ledgers for update to authenticated using (public.is_ledger_owner(id)) with check (public.is_ledger_owner(id));
create policy "owners delete ledgers"  on public.ledgers for delete to authenticated using (public.is_ledger_owner(id));

drop policy if exists "members read members" on public.ledger_members;
drop policy if exists "members leave"        on public.ledger_members;
create policy "members read members" on public.ledger_members for select to authenticated using (public.is_ledger_member(ledger_id));
create policy "members leave"        on public.ledger_members for delete to authenticated using (user_id = auth.uid() and role <> 'owner');
drop policy if exists "members rename self" on public.ledger_members;
create policy "members rename self"  on public.ledger_members for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "members all expenses"    on public.expenses;
drop policy if exists "members read expenses"   on public.expenses;
drop policy if exists "writers insert expenses" on public.expenses;
drop policy if exists "writers update expenses" on public.expenses;
drop policy if exists "writers delete expenses" on public.expenses;
create policy "members read expenses"   on public.expenses for select to authenticated using (public.is_ledger_member(ledger_id));
create policy "writers insert expenses" on public.expenses for insert to authenticated with check (public.can_write_ledger(ledger_id));
create policy "writers update expenses" on public.expenses for update to authenticated using (public.can_write_ledger(ledger_id)) with check (public.can_write_ledger(ledger_id));
create policy "writers delete expenses" on public.expenses for delete to authenticated using (public.can_write_ledger(ledger_id));

revoke all on public.ledgers, public.ledger_members from anon, authenticated;
grant select, delete on public.ledgers to authenticated;
-- 초대 코드·만든 사람은 바꿀 수 없도록 설정 칸만 수정 허용
grant update (name, currency_code, exchange_rate, budget_krw, authors, updated_at) on public.ledgers to authenticated;
grant select, delete on public.ledger_members to authenticated;
-- 마이페이지에서 내 이름만 바꿀 수 있습니다(권한은 못 바꿈).
grant update (display_name) on public.ledger_members to authenticated;
grant select, insert, update, delete on public.expenses to authenticated;

-- ---------- 4. 장부 만들기 / 초대 코드로 참여 (RPC) ----------
create or replace function public.my_display_name()
returns text language sql stable as $$
  select left(coalesce(nullif(auth.jwt() -> 'user_metadata' ->> 'name', ''), auth.jwt() ->> 'email', ''), 30);
$$;

create or replace function public.create_ledger(
  p_name text, p_currency_code text, p_exchange_rate numeric, p_budget_krw numeric, p_authors text[]
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception '로그인이 필요합니다.'; end if;
  insert into public.ledgers (name, currency_code, exchange_rate, budget_krw, authors, created_by)
  values (trim(p_name), upper(trim(p_currency_code)), p_exchange_rate, greatest(coalesce(p_budget_krw, 0), 0), coalesce(p_authors, '{}'), auth.uid())
  returning id into v_id;
  insert into public.ledger_members (ledger_id, user_id, role, display_name)
  values (v_id, auth.uid(), 'owner', public.my_display_name());
  return v_id;
end $$;

create or replace function public.join_ledger(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception '로그인이 필요합니다.'; end if;
  select id into v_id from public.ledgers where invite_code = upper(trim(p_code));
  if v_id is null then raise exception '초대 코드를 찾을 수 없어요. 다시 확인해 주세요.'; end if;
  -- 주인이 없는 장부(예전 버전에서 옮겨 온 장부)는 처음 참여한 사람이 주인이 됩니다.
  insert into public.ledger_members (ledger_id, user_id, role, display_name)
  values (v_id, auth.uid(),
          case when exists (select 1 from public.ledger_members where ledger_id = v_id and role = 'owner') then 'member' else 'owner' end,
          public.my_display_name())
  on conflict (ledger_id, user_id) do nothing;
  return v_id;
end $$;

-- 관리자가 멤버 권한을 바꿉니다. 관리자가 한 명도 안 남게 되는 변경은 막습니다.
create or replace function public.set_member_role(p_ledger uuid, p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_ledger_owner(p_ledger) then raise exception '관리자만 권한을 바꿀 수 있어요.'; end if;
  if p_role not in ('owner','member','viewer') then raise exception '알 수 없는 권한이에요.'; end if;
  if p_role <> 'owner' and not exists (
    select 1 from public.ledger_members where ledger_id = p_ledger and role = 'owner' and user_id <> p_user
  ) then raise exception '관리자가 최소 한 명은 있어야 해요.'; end if;
  update public.ledger_members set role = p_role where ledger_id = p_ledger and user_id = p_user;
  if not found then raise exception '멤버를 찾을 수 없어요.'; end if;
end $$;

-- 관리자가 멤버를 내보냅니다.
create or replace function public.remove_member(p_ledger uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_ledger_owner(p_ledger) then raise exception '관리자만 멤버를 내보낼 수 있어요.'; end if;
  if not exists (
    select 1 from public.ledger_members where ledger_id = p_ledger and role = 'owner' and user_id <> p_user
  ) then raise exception '관리자가 최소 한 명은 있어야 해요.'; end if;
  delete from public.ledger_members where ledger_id = p_ledger and user_id = p_user;
end $$;

revoke execute on function public.set_member_role(uuid, uuid, text) from public, anon;
revoke execute on function public.remove_member(uuid, uuid) from public, anon;
grant execute on function public.set_member_role(uuid, uuid, text) to authenticated;
grant execute on function public.remove_member(uuid, uuid) to authenticated;

revoke execute on function public.create_ledger(text, text, numeric, numeric, text[]) from public, anon;
revoke execute on function public.join_ledger(text) from public, anon;
grant execute on function public.create_ledger(text, text, numeric, numeric, text[]) to authenticated;
grant execute on function public.join_ledger(text) to authenticated;

-- ---------- 5. Storage: 영수증 공개 버킷, 업로드·삭제는 장부 멤버만 ({장부id}/날짜/파일.jpg) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "receipts public read"   on storage.objects;
drop policy if exists "receipts anon upload"   on storage.objects;
drop policy if exists "receipts anon delete"   on storage.objects;
drop policy if exists "receipts member upload" on storage.objects;
drop policy if exists "receipts member delete" on storage.objects;

create policy "receipts public read" on storage.objects
  for select to anon, authenticated using (bucket_id = 'receipts');

create policy "receipts member upload" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] in (select ledger_id::text from public.ledger_members where user_id = auth.uid() and role in ('owner','member'))
  );

create policy "receipts member delete" on storage.objects
  for delete to authenticated using (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] in (select ledger_id::text from public.ledger_members where user_id = auth.uid() and role in ('owner','member'))
  );

-- ---------- 6. 장부 목록과 초대 코드 확인 ----------
select l.name as "장부", l.invite_code as "초대 코드",
       (select count(*) from public.ledger_members m where m.ledger_id = l.id) as "멤버 수",
       (select count(*) from public.expenses e where e.ledger_id = l.id) as "지출 건수"
from public.ledgers l
order by l.created_at;
