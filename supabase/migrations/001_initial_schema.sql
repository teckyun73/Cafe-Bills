-- ============================================================
-- 사내 카페 이용 관리 모바일 웹 앱 초기 스키마 (PRD v1.0 기준)
-- Multi-Department & RBAC Day-1 대응
-- ============================================================

create extension if not exists "pgcrypto";

-- 1. 부서 마스터
create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 2. 사용자 (Auth 연동 또는 자체 프로필)
create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references public.departments(id),
  email text not null unique,
  name text not null,
  password_hash text,
  role text not null default 'MEMBER' check (role in ('MEMBER', 'DEPT_ADMIN', 'SUPER_ADMIN')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_users_department on public.users(department_id) where is_active = true;

-- 3. 영수증 마스터
create table if not exists public.receipts (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references public.departments(id),
  user_id uuid not null references public.users(id),
  target_month text not null, -- YYYY-MM (KST 거래일시 기준)
  transacted_at timestamptz not null,
  total_amount integer not null,
  purpose_tag text not null check (purpose_tag in ('INTERNAL_MEETING', 'EXTERNAL_GUEST', 'CROSS_TEAM', 'PERSONAL', 'ETC')),
  memo text not null default '',
  receipt_no text,
  merchant_name text,
  image_path text,
  reconcile_status text not null default 'PENDING' check (reconcile_status in ('PENDING', 'MATCHED', 'DISCREPANCY')),
  reconcile_note text not null default '',
  is_ocr_edited boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_receipts_dept_month
  on public.receipts(department_id, target_month)
  where deleted_at is null;

create index if not exists idx_receipts_dup_check
  on public.receipts(department_id, total_amount, transacted_at)
  where deleted_at is null;

-- 4. 영수증 상세 품목
create table if not exists public.receipt_items (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references public.receipts(id) on delete cascade,
  menu_name text not null,
  quantity integer not null default 1 check (quantity <> 0),
  unit_price integer not null default 0 check (unit_price >= 0),
  subtotal_amount integer not null default 0
);

create index if not exists idx_receipt_items_receipt on public.receipt_items(receipt_id);

-- 5. 월별 정산 및 마감 상태
create table if not exists public.monthly_settlements (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references public.departments(id),
  target_month text not null, -- YYYY-MM
  cafe_billed_amount integer,
  status text not null default 'OPEN' check (status in ('OPEN', 'RECONCILING', 'CLOSED')),
  closed_by uuid references public.users(id),
  closed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (department_id, target_month)
);

-- 6. 도입 초기 과거 월 수동 기준값 (콜드스타트 보완)
create table if not exists public.department_baselines (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references public.departments(id),
  target_month text not null, -- YYYY-MM
  manual_total_amount integer not null check (manual_total_amount >= 0),
  updated_by uuid references public.users(id),
  updated_at timestamptz not null default now(),
  unique (department_id, target_month)
);

-- 7. 임계치(30/60/90%) 발송 이력 (중복 발송 방지 Idempotency)
create table if not exists public.alert_events (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references public.departments(id),
  target_month text not null,
  baseline_type text not null check (baseline_type in ('AVG_3M', 'PREV_1M')),
  threshold_pct integer not null check (threshold_pct in (30, 60, 90)),
  baseline_amount integer not null,
  current_amount integer not null,
  triggered_at timestamptz not null default now(),
  unique (department_id, target_month, baseline_type, threshold_pct)
);

-- 8. 인앱 알림함
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  alert_event_id uuid references public.alert_events(id) on delete set null,
  title text not null,
  body text not null,
  link_url text not null default '/',
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user_unread
  on public.notifications(user_id, created_at desc)
  where is_read = false;

-- 9. PWA Web Push 구독 정보
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_user on public.push_subscriptions(user_id);

-- 10. 감사 로그
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.users(id),
  department_id uuid references public.departments(id),
  entity_type text not null,
  entity_id uuid not null,
  action text not null check (action in ('CREATE', 'UPDATE', 'DELETE', 'RECONCILE', 'CLOSE', 'REOPEN', 'BASELINE')),
  before_data jsonb,
  after_data jsonb,
  reason text not null default '',
  created_at timestamptz not null default now()
);

-- ============================================================
-- Row Level Security (RLS) 정책
-- ============================================================
alter table public.departments enable row level security;
alter table public.users enable row level security;
alter table public.receipts enable row level security;
alter table public.receipt_items enable row level security;
alter table public.monthly_settlements enable row level security;
alter table public.department_baselines enable row level security;
alter table public.alert_events enable row level security;
alter table public.notifications enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.audit_logs enable row level security;

-- Helper: 현재 로그인 사용자 정보
create or replace function public.current_app_user()
returns public.users
language sql
stable
security definer
as $$
  select * from public.users where id = auth.uid() limit 1;
$$;

-- 부서 조회: 소속 부서 또는 SUPER_ADMIN
drop policy if exists "departments_select_policy" on public.departments;
create policy "departments_select_policy" on public.departments
  for select using (
    id = (select department_id from public.current_app_user())
    or (select role from public.current_app_user()) = 'SUPER_ADMIN'
  );

-- 사용자 조회: 같은 부서원 또는 SUPER_ADMIN
drop policy if exists "users_select_policy" on public.users;
create policy "users_select_policy" on public.users
  for select using (
    department_id = (select department_id from public.current_app_user())
    or (select role from public.current_app_user()) = 'SUPER_ADMIN'
  );

-- 영수증 조회: 같은 부서 또는 SUPER_ADMIN
drop policy if exists "receipts_select_policy" on public.receipts;
create policy "receipts_select_policy" on public.receipts
  for select using (
    deleted_at is null and (
      department_id = (select department_id from public.current_app_user())
      or (select role from public.current_app_user()) = 'SUPER_ADMIN'
    )
  );

-- 영수증 생성: 같은 부서 & 미마감 월
drop policy if exists "receipts_insert_policy" on public.receipts;
create policy "receipts_insert_policy" on public.receipts
  for insert with check (
    department_id = (select department_id from public.current_app_user())
    and not exists (
      select 1 from public.monthly_settlements ms
      where ms.department_id = receipts.department_id
        and ms.target_month = receipts.target_month
        and ms.status = 'CLOSED'
    )
  );

-- 영수증 수정: 미마감 월 & (본인 or DEPT_ADMIN or SUPER_ADMIN)
drop policy if exists "receipts_update_policy" on public.receipts;
create policy "receipts_update_policy" on public.receipts
  for update using (
    not exists (
      select 1 from public.monthly_settlements ms
      where ms.department_id = receipts.department_id
        and ms.target_month = receipts.target_month
        and ms.status = 'CLOSED'
    )
    and (
      (user_id = auth.uid() and department_id = (select department_id from public.current_app_user()))
      or ((select role from public.current_app_user()) = 'DEPT_ADMIN' and department_id = (select department_id from public.current_app_user()))
      or (select role from public.current_app_user()) = 'SUPER_ADMIN'
    )
  );

-- 알림함: 본인 알림만 조회/읽음 처리
drop policy if exists "notifications_own_policy" on public.notifications;
create policy "notifications_own_policy" on public.notifications
  for all using (user_id = auth.uid());

-- 푸시 구독: 본인 구독만 관리
drop policy if exists "push_own_policy" on public.push_subscriptions;
create policy "push_own_policy" on public.push_subscriptions
  for all using (user_id = auth.uid());

-- Private Storage 버킷 생성 (receipt-images)
insert into storage.buckets (id, name, public)
values ('receipt-images', 'receipt-images', false)
on conflict (id) do nothing;

-- ============================================================
-- 초기 시드 데이터 (경영혁신실 + 전사 확장 샘플 부서)
-- ============================================================
insert into public.departments (id, code, name) values
  ('11111111-1111-4111-8111-111111111101', 'MGMT_INNOV', '경영혁신실'),
  ('11111111-1111-4111-8111-111111111102', 'GENERAL_AFFAIRS', '총무팀'),
  ('11111111-1111-4111-8111-111111111103', 'PRODUCT_DEV', '서비스개발팀')
on conflict (code) do nothing;
