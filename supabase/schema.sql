-- ============================================================================
-- PAK TAQWA DEPOSITS — COMPLETE SUPABASE POSTGRES SCHEMA + RLS + REALTIME
-- Run this entire script in Supabase Dashboard -> SQL Editor -> New Query
-- ============================================================================

-- Extensions
create extension if not exists pgcrypto;

-- ── 1. PROFILES TABLE (User Roles & Active Status) ──────────────────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  username text unique,
  full_name text not null,
  role text not null default 'assistant' check (role in ('admin', 'assistant')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ── 2. COLLECTORS TABLE ─────────────────────────────────────────────────────
create table if not exists public.collectors (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

-- ── 3. BANKS TABLE ──────────────────────────────────────────────────────────
create table if not exists public.banks (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

-- ── 4. APP SETTINGS / ATOMIC SLIP COUNTER ───────────────────────────────────
create table if not exists public.app_settings (
  key text primary key,
  slip_seq bigint not null default 1 check (slip_seq >= 1),
  updated_at timestamptz not null default now()
);

-- ── 5. DEPOSIT RECORDS TABLE ────────────────────────────────────────────────
create table if not exists public.records (
  id uuid primary key default gen_random_uuid(),
  slip text not null unique,
  slip_number bigint not null,
  date date not null,
  bank text not null,
  amount bigint not null check (amount > 0),
  depositor text not null,
  collector text not null,
  note text not null default '',
  entered_by text not null,
  entered_by_id uuid references auth.users(id) on delete set null,
  deleted_at timestamptz,
  deleted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_records_date on public.records (date desc);
create index if not exists idx_records_entered_by_id on public.records (entered_by_id);
create index if not exists idx_records_deleted_at on public.records (deleted_at);

-- ── 6. AUDIT LOGS TABLE ─────────────────────────────────────────────────────
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  record_id uuid,
  slip text,
  action text not null check (
    action in (
      'INSERT',
      'UPDATE',
      'SOFT_DELETE',
      'RESTORE',
      'PERMANENT_DELETE',
      'IMPORT',
      'CLEAR_ALL',
      'SETTINGS',
      'USER_MANAGE'
    )
  ),
  actor_id uuid references auth.users(id) on delete set null,
  actor_name text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created_at on public.audit_logs (created_at desc);

-- ── 7. SECURITY HELPER FUNCTIONS ────────────────────────────────────────────
create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and is_active = true
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
      and is_active = true
  );
$$;

create or replace function public.current_user_name()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select full_name from public.profiles where id = auth.uid()),
    ''
  );
$$;

-- Allow logging in with either email or username before Auth signInWithPassword
create or replace function public.resolve_login_email(p_identifier text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select email
  from public.profiles
  where lower(email) = lower(trim(p_identifier))
     or lower(username) = lower(trim(p_identifier))
  limit 1;
$$;

grant execute on function public.resolve_login_email(text) to anon, authenticated;

-- ── 8. ENABLE ROW LEVEL SECURITY (RLS) ──────────────────────────────────────
alter table public.profiles enable row level security;
alter table public.collectors enable row level security;
alter table public.banks enable row level security;
alter table public.app_settings enable row level security;
alter table public.records enable row level security;
alter table public.audit_logs enable row level security;

-- Profiles Policies
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin" on public.profiles
  for select using (auth.uid() = id or public.is_admin());

drop policy if exists "profiles_insert_admin" on public.profiles;
create policy "profiles_insert_admin" on public.profiles
  for insert with check (public.is_admin());

drop policy if exists "profiles_update_admin" on public.profiles;
create policy "profiles_update_admin" on public.profiles
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "profiles_delete_admin" on public.profiles;
create policy "profiles_delete_admin" on public.profiles
  for delete using (public.is_admin());

-- Collectors Policies
drop policy if exists "collectors_select_active" on public.collectors;
create policy "collectors_select_active" on public.collectors
  for select using (public.is_active_user());

drop policy if exists "collectors_write_admin" on public.collectors;
create policy "collectors_write_admin" on public.collectors
  for all using (public.is_admin()) with check (public.is_admin());

-- Banks Policies
drop policy if exists "banks_select_active" on public.banks;
create policy "banks_select_active" on public.banks
  for select using (public.is_active_user());

drop policy if exists "banks_write_admin" on public.banks;
create policy "banks_write_admin" on public.banks
  for all using (public.is_admin()) with check (public.is_admin());

-- App Settings Policies
drop policy if exists "app_settings_select_active" on public.app_settings;
create policy "app_settings_select_active" on public.app_settings
  for select using (public.is_active_user());

drop policy if exists "app_settings_write_admin" on public.app_settings;
create policy "app_settings_write_admin" on public.app_settings
  for all using (public.is_admin()) with check (public.is_admin());

-- Records Policies (STRICT: Assistants ONLY see active records THEY entered; cannot edit or delete)
drop policy if exists "records_select_role_scoped" on public.records;
create policy "records_select_role_scoped" on public.records
  for select using (
    public.is_admin()
    or (
      public.is_active_user()
      and deleted_at is null
      and entered_by_id = auth.uid()
    )
  );

drop policy if exists "records_insert_active" on public.records;
create policy "records_insert_active" on public.records
  for insert with check (
    public.is_active_user()
    and entered_by_id = auth.uid()
    and deleted_at is null
  );

drop policy if exists "records_update_admin_only" on public.records;
create policy "records_update_admin_only" on public.records
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "records_delete_admin_only" on public.records;
create policy "records_delete_admin_only" on public.records
  for delete using (public.is_admin());

-- Audit Logs Policies (Admin read-only; inserts via security definer RPCs)
drop policy if exists "audit_logs_select_admin" on public.audit_logs;
create policy "audit_logs_select_admin" on public.audit_logs
  for select using (public.is_admin());

drop policy if exists "audit_logs_insert_admin" on public.audit_logs;
create policy "audit_logs_insert_admin" on public.audit_logs
  for insert with check (public.is_admin());

-- ── 9. SERVER-SIDE ATOMIC SLIP & AUDIT RPCs ─────────────────────────────────

-- Atomic Deposit Creation:
-- Locks app_settings row, assigns unique SLIP-XXXX, fills entered_by from profile, logs audit.
create or replace function public.create_deposit(
  p_date date,
  p_bank text,
  p_amount bigint,
  p_depositor text,
  p_collector text,
  p_note text default ''
)
returns public.records
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_seq bigint;
  v_slip text;
  v_record public.records%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_profile
  from public.profiles
  where id = v_uid;

  if not found or v_profile.is_active = false then
    raise exception 'Account is disabled or profile missing';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'Amount must be greater than zero';
  end if;

  if trim(coalesce(p_bank, '')) = '' or trim(coalesce(p_depositor, '')) = '' or trim(coalesce(p_collector, '')) = '' then
    raise exception 'Bank, depositor, and collector are required';
  end if;

  -- Lock global counter row so concurrent laptops never get duplicate slip numbers
  insert into public.app_settings(key, slip_seq)
  values ('global', 1)
  on conflict (key) do nothing;

  select slip_seq into v_seq
  from public.app_settings
  where key = 'global'
  for update;

  v_slip := 'SLIP-' || lpad(v_seq::text, 4, '0');

  update public.app_settings
  set slip_seq = v_seq + 1,
      updated_at = now()
  where key = 'global';

  insert into public.records (
    slip,
    slip_number,
    date,
    bank,
    amount,
    depositor,
    collector,
    note,
    entered_by,
    entered_by_id
  ) values (
    v_slip,
    v_seq,
    p_date,
    trim(p_bank),
    p_amount,
    trim(p_depositor),
    trim(p_collector),
    trim(coalesce(p_note, '')),
    v_profile.full_name,
    v_uid
  )
  returning * into v_record;

  insert into public.audit_logs (
    record_id,
    slip,
    action,
    actor_id,
    actor_name,
    details
  ) values (
    v_record.id,
    v_record.slip,
    'INSERT',
    v_uid,
    v_profile.full_name,
    jsonb_build_object(
      'date', v_record.date,
      'bank', v_record.bank,
      'amount', v_record.amount,
      'depositor', v_record.depositor,
      'collector', v_record.collector
    )
  );

  return v_record;
end;
$$;

grant execute on function public.create_deposit(date, text, bigint, text, text, text) to authenticated;

-- Admin Edit Deposit RPC (writes audit log atomically)
create or replace function public.update_deposit(
  p_id uuid,
  p_date date,
  p_bank text,
  p_amount bigint,
  p_depositor text,
  p_collector text,
  p_note text default ''
)
returns public.records
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_actor text;
  v_before public.records%rowtype;
  v_after public.records%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Only administrators can edit records';
  end if;

  v_actor := public.current_user_name();

  select * into v_before from public.records where id = p_id;
  if not found then
    raise exception 'Record not found';
  end if;

  update public.records
  set date = p_date,
      bank = trim(p_bank),
      amount = p_amount,
      depositor = trim(p_depositor),
      collector = trim(p_collector),
      note = trim(coalesce(p_note, '')),
      updated_at = now()
  where id = p_id
  returning * into v_after;

  insert into public.audit_logs (
    record_id, slip, action, actor_id, actor_name, details
  ) values (
    v_after.id,
    v_after.slip,
    'UPDATE',
    v_uid,
    v_actor,
    jsonb_build_object(
      'before', jsonb_build_object('date', v_before.date, 'bank', v_before.bank, 'amount', v_before.amount, 'depositor', v_before.depositor, 'collector', v_before.collector, 'note', v_before.note),
      'after', jsonb_build_object('date', v_after.date, 'bank', v_after.bank, 'amount', v_after.amount, 'depositor', v_after.depositor, 'collector', v_after.collector, 'note', v_after.note)
    )
  );

  return v_after;
end;
$$;

grant execute on function public.update_deposit(uuid, date, text, bigint, text, text, text) to authenticated;

-- Admin Soft Delete -> Trash
create or replace function public.soft_delete_record(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_rec public.records%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Only administrators can delete records';
  end if;

  update public.records
  set deleted_at = now(),
      deleted_by = v_uid,
      updated_at = now()
  where id = p_id and deleted_at is null
  returning * into v_rec;

  if not found then
    raise exception 'Active record not found';
  end if;

  insert into public.audit_logs (record_id, slip, action, actor_id, actor_name, details)
  values (
    v_rec.id,
    v_rec.slip,
    'SOFT_DELETE',
    v_uid,
    public.current_user_name(),
    jsonb_build_object('depositor', v_rec.depositor, 'amount', v_rec.amount, 'bank', v_rec.bank)
  );
end;
$$;

grant execute on function public.soft_delete_record(uuid) to authenticated;

-- Admin Restore from Trash
create or replace function public.restore_record(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_rec public.records%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Only administrators can restore records';
  end if;

  update public.records
  set deleted_at = null,
      deleted_by = null,
      updated_at = now()
  where id = p_id and deleted_at is not null
  returning * into v_rec;

  if not found then
    raise exception 'Trashed record not found';
  end if;

  insert into public.audit_logs (record_id, slip, action, actor_id, actor_name, details)
  values (
    v_rec.id,
    v_rec.slip,
    'RESTORE',
    v_uid,
    public.current_user_name(),
    jsonb_build_object('depositor', v_rec.depositor, 'amount', v_rec.amount)
  );
end;
$$;

grant execute on function public.restore_record(uuid) to authenticated;

-- Admin Permanent Delete from Trash
create or replace function public.permanent_delete_record(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_rec public.records%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Only administrators can permanently delete records';
  end if;

  delete from public.records
  where id = p_id
  returning * into v_rec;

  if not found then
    raise exception 'Record not found';
  end if;

  insert into public.audit_logs (record_id, slip, action, actor_id, actor_name, details)
  values (
    v_rec.id,
    v_rec.slip,
    'PERMANENT_DELETE',
    v_uid,
    public.current_user_name(),
    jsonb_build_object('depositor', v_rec.depositor, 'amount', v_rec.amount)
  );
end;
$$;

grant execute on function public.permanent_delete_record(uuid) to authenticated;

-- Admin One-Time Legacy JSON Import
create or replace function public.import_legacy_records(p_records jsonb)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_actor text;
  v_item jsonb;
  v_count int := 0;
  v_slip_num bigint;
  v_max_seq bigint := 0;
  v_slip text;
begin
  if not public.is_admin() then
    raise exception 'Only administrators can import records';
  end if;

  v_actor := public.current_user_name();

  for v_item in select * from jsonb_array_elements(p_records)
  loop
    v_slip := coalesce(v_item->>'slip', '');
    v_slip_num := coalesce(
      nullif(regexp_replace(v_slip, '[^0-9]', '', 'g'), '')::bigint,
      0
    );

    if v_slip_num > v_max_seq then
      v_max_seq := v_slip_num;
    end if;

    insert into public.records (
      slip,
      slip_number,
      date,
      bank,
      amount,
      depositor,
      collector,
      note,
      entered_by,
      entered_by_id,
      created_at
    ) values (
      case when v_slip <> '' then v_slip else 'SLIP-IMP-' || substr(gen_random_uuid()::text, 1, 6) end,
      v_slip_num,
      coalesce((v_item->>'date')::date, current_date),
      coalesce(nullif(trim(v_item->>'bank'), ''), 'Unknown Bank'),
      greatest(1, coalesce((v_item->>'amount')::bigint, 1)),
      coalesce(nullif(trim(v_item->>'depositor'), ''), 'Unknown Depositor'),
      coalesce(nullif(trim(v_item->>'collector'), ''), 'Unknown'),
      coalesce(v_item->>'note', ''),
      coalesce(nullif(trim(v_item->>'enteredBy'), ''), v_actor),
      v_uid,
      coalesce((v_item->>'createdAt')::timestamptz, now())
    )
    on conflict (slip) do nothing;

    if found then
      v_count := v_count + 1;
    end if;
  end loop;

  update public.app_settings
  set slip_seq = greatest(slip_seq, v_max_seq + 1),
      updated_at = now()
  where key = 'global';

  insert into public.audit_logs (action, actor_id, actor_name, details)
  values (
    'IMPORT',
    v_uid,
    v_actor,
    jsonb_build_object('imported_count', v_count)
  );

  return v_count;
end;
$$;

grant execute on function public.import_legacy_records(jsonb) to authenticated;

-- Admin Clear All Records
create or replace function public.admin_clear_all_data()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_actor text;
begin
  if not public.is_admin() then
    raise exception 'Only administrators can clear all data';
  end if;

  v_actor := public.current_user_name();

  delete from public.records;

  update public.app_settings
  set slip_seq = 1,
      updated_at = now()
  where key = 'global';

  insert into public.audit_logs (action, actor_id, actor_name, details)
  values ('CLEAR_ALL', v_uid, v_actor, '{"message": "All records deleted and slip sequence reset"}'::jsonb);
end;
$$;

grant execute on function public.admin_clear_all_data() to authenticated;

-- ── 10. SEED DEFAULT COLLECTORS, BANKS & SLIP SEQUENCE ──────────────────────
insert into public.app_settings(key, slip_seq)
values ('global', 1)
on conflict (key) do nothing;

insert into public.collectors(name, sort_order) values
  ('Haroon', 1),
  ('Zubair', 2),
  ('Muhammad Huzaifa', 3),
  ('Muhammad Ahmad', 4)
on conflict (name) do nothing;

insert into public.banks(name, sort_order) values
  ('Meezan Bank', 1),
  ('HBL', 2),
  ('UBL', 3),
  ('MCB', 4),
  ('Allied Bank', 5),
  ('Bank Alfalah', 6),
  ('Faysal Bank', 7),
  ('Standard Chartered', 8),
  ('NBP', 9),
  ('Silkbank', 10)
on conflict (name) do nothing;

-- ── 11. ENABLE REALTIME SUBSCRIPTIONS ───────────────────────────────────────
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'records'
  ) then
    alter publication supabase_realtime add table public.records;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'collectors'
  ) then
    alter publication supabase_realtime add table public.collectors;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'banks'
  ) then
    alter publication supabase_realtime add table public.banks;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'app_settings'
  ) then
    alter publication supabase_realtime add table public.app_settings;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'audit_logs'
  ) then
    alter publication supabase_realtime add table public.audit_logs;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'profiles'
  ) then
    alter publication supabase_realtime add table public.profiles;
  end if;
end $$;
