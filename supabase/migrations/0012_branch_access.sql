-- ============================================================================
-- Migration 0012: stores sebagai CABANG, store_users sebagai akses web user.
--
-- Aturan:
--  * Satu desktop (devices) hanya boleh terikat SATU cabang (stores).
--  * Pairing TIDAK lagi membuat cabang baru secara otomatis. Admin cabang
--    memilih cabang tujuan; RPC pair_device(code, store_id) memvalidasi role.
--  * Semua perubahan devices.store_id hanya lewat RPC security definer.
--  * Setiap pairing/revoke/activate/perubahan membership dicatat di
--    device_events (audit).
-- ============================================================================

-- ── 1. Indeks & konstrain dasar ─────────────────────────────────────────────
create index if not exists idx_devices_store_status on devices (store_id, status);

-- public_id = kode cabang. Sudah unik sejak 0001; pastikan tidak ada nilai
-- kosong dari data lama. Pakai hex penuh dari id (bukan potongan) agar dijamin
-- unik — potongan uuid bisa bentrok dengan unique constraint dan membatalkan
-- seluruh migrasi.
update stores set public_id = upper(replace(id::text, '-', ''))
  where public_id is null or btrim(public_id) = '';

-- ── 2. Audit ────────────────────────────────────────────────────────────────
create table if not exists device_events (
  id uuid primary key default gen_random_uuid(),
  store_id uuid references stores(id) on delete cascade,
  device_id text,
  action text not null check (action in ('pair', 'revoke', 'activate', 'claim_store', 'grant_access', 'revoke_access')),
  actor_id uuid references auth.users(id) on delete set null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_device_events_store_time on device_events (store_id, created_at desc);
create index if not exists idx_device_events_device_time on device_events (device_id, created_at desc);

alter table device_events enable row level security;
revoke all on device_events from anon, authenticated;
grant select on device_events to authenticated;
drop policy if exists device_events_admin_read on device_events;
create policy device_events_admin_read on device_events
  for select to authenticated using (can_access_store_role(store_id, array['admin']));

-- ── 3. Satu sumber keputusan: admin cabang ─────────────────────────────────
-- Hanya web_role = 'admin' yang dihitung. `permission` tidak dipakai karena
-- nilainya historis (owner/staff) dan bisa tidak sinkron dengan role web.
create or replace function can_admin_store(p_store uuid)
returns boolean
language sql
stable
security definer
set search_path = public, extensions
as $$
  select exists (
    select 1 from store_users
    where user_id = auth.uid() and store_id = p_store
      and membership_status = 'active' and web_role = 'admin'
  );
$$;
revoke all on function can_admin_store(uuid) from public;
grant execute on function can_admin_store(uuid) to authenticated;

-- ── 4. Pairing: kode + cabang tujuan, wajib admin cabang ───────────────────
drop function if exists pair_device(text);

create or replace function pair_device(p_code text, p_store_id uuid)
returns table (store_id uuid, store_name text)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row    pairing_codes%rowtype;
  v_store  stores%rowtype;
  v_device devices%rowtype;
  v_uid    uuid := auth.uid();
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_store_id is null then raise exception 'STORE_REQUIRED'; end if;

  select * into v_store from stores where id = p_store_id;
  if not found then raise exception 'STORE_NOT_FOUND'; end if;
  if v_store.status <> 'active' then raise exception 'STORE_INACTIVE'; end if;
  if not can_admin_store(p_store_id) then raise exception 'STORE_ACCESS_DENIED'; end if;

  -- `for update` mengunci baris kode: dua request bersamaan dengan kode yang
  -- sama tidak bisa sama-sama lolos (kode sekali pakai tetap terjaga).
  select * into v_row
  from pairing_codes
  where code_hash = encode(digest(upper(regexp_replace(p_code, '\s', '', 'g')), 'sha256'), 'hex')
    and used_at is null
    and expires_at > now()
  order by created_at desc
  limit 1
  for update;

  if not found then raise exception 'PAIRING_CODE_INVALID'; end if;
  -- Cek ulang setelah kunci: request lain mungkin sudah memakainya.
  if v_row.used_at is not null then raise exception 'PAIRING_CODE_INVALID'; end if;

  select * into v_device from devices where device_id = v_row.device_id for update;
  if not found then raise exception 'DEVICE_NOT_REGISTERED'; end if;

  -- Desktop tidak boleh dipindah antar cabang lewat pairing. Cabut dulu
  -- (revoke_device) agar perpindahan tercatat dan disengaja.
  if v_device.store_id is not null and v_device.store_id <> p_store_id then
    raise exception 'DEVICE_ALREADY_PAIRED';
  end if;

  update devices set store_id = p_store_id, status = 'active'
  where device_id = v_device.device_id;

  update pairing_codes set used_at = now(), used_by = v_uid where id = v_row.id;

  insert into device_events (store_id, device_id, action, actor_id, detail)
  values (p_store_id, v_device.device_id, 'pair', v_uid,
          jsonb_build_object('previous_store', v_device.store_id, 'previous_status', v_device.status));

  return query select v_store.id, v_store.name;
end $$;

revoke all on function pair_device(text, uuid) from public;
grant execute on function pair_device(text, uuid) to authenticated;

-- ── 5. Klaim cabang pertama (bootstrap) ────────────────────────────────────
-- Cabang dibuat oleh pemilik aplikasi. User yang tahu kode cabang dan
-- mengklaimnya lebih dulu menjadi admin; setelah ada anggota aktif, klaim
-- ditolak sehingga tidak ada yang bisa membajak cabang berisi data.
create or replace function claim_store(p_code text)
returns table (store_id uuid, store_name text)
language plpgsql
security definer
set search_path = public, extensions
as $$
-- Kolom output store_id bernama sama dengan store_users.store_id.
#variable_conflict use_column
declare
  v_store stores%rowtype;
  v_uid   uuid := auth.uid();
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;

  select * into v_store from stores
  where upper(btrim(public_id)) = upper(btrim(p_code));
  if not found then raise exception 'STORE_NOT_FOUND'; end if;
  if v_store.status <> 'active' then raise exception 'STORE_INACTIVE'; end if;

  perform pg_advisory_xact_lock(hashtextextended(v_store.id::text, 0));

  if exists (
    select 1 from store_users
    where store_id = v_store.id and membership_status = 'active'
  ) then raise exception 'STORE_ALREADY_CLAIMED'; end if;

  -- permission 'staff' agar trigger assign_paired_web_role tidak menurunkan
  -- web_role milik pengklaim.
  insert into store_users (user_id, store_id, permission, web_role, membership_status)
  values (v_uid, v_store.id, 'staff', 'admin', 'active')
  on conflict (user_id, store_id) do update set
    permission = 'staff', web_role = 'admin', membership_status = 'active';

  insert into device_events (store_id, action, actor_id) values (v_store.id, 'claim_store', v_uid);

  return query select v_store.id, v_store.name;
end $$;

revoke all on function claim_store(text) from public;
grant execute on function claim_store(text) to authenticated;

-- ── 6. Revoke / activate: wajib admin cabang ───────────────────────────────
create or replace function revoke_device(p_device_id text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_store uuid;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  select store_id into v_store from devices where device_id = p_device_id;
  if not found or v_store is null then raise exception 'DEVICE_NOT_FOUND'; end if;
  if not can_admin_store(v_store) then raise exception 'STORE_ACCESS_DENIED'; end if;

  update devices set status = 'revoked' where device_id = p_device_id;
  insert into device_events (store_id, device_id, action, actor_id)
  values (v_store, p_device_id, 'revoke', auth.uid());
end $$;

create or replace function activate_device(p_device_id text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_store uuid;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  select store_id into v_store from devices where device_id = p_device_id;
  if not found or v_store is null then raise exception 'DEVICE_NOT_FOUND'; end if;
  if not can_admin_store(v_store) then raise exception 'STORE_ACCESS_DENIED'; end if;

  update devices set status = 'active' where device_id = p_device_id;
  insert into device_events (store_id, device_id, action, actor_id)
  values (v_store, p_device_id, 'activate', auth.uid());
end $$;

revoke all on function revoke_device(text) from public;
revoke all on function activate_device(text) from public;
grant execute on function revoke_device(text) to authenticated;
grant execute on function activate_device(text) to authenticated;

-- ── 7. Membership cabang ───────────────────────────────────────────────────
create or replace function grant_store_access(p_user_id uuid, p_store_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_old text;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_user_id is null or p_store_id is null then raise exception 'INVALID_ARGUMENT'; end if;
  if p_role is null or p_role not in ('kasir', 'bar', 'purchasing', 'manager', 'admin') then
    raise exception 'INVALID_ROLE';
  end if;
  if not can_admin_store(p_store_id) then raise exception 'STORE_ACCESS_DENIED'; end if;
  if not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'USER_NOT_FOUND';
  end if;

  select web_role into v_old from store_users
  where user_id = p_user_id and store_id = p_store_id and membership_status = 'active';

  -- Jangan sampai cabang kehilangan admin terakhir.
  if v_old = 'admin' and p_role <> 'admin' and not exists (
    select 1 from store_users
    where store_id = p_store_id and membership_status = 'active'
      and web_role = 'admin' and user_id <> p_user_id
  ) then raise exception 'LAST_ADMIN'; end if;

  insert into store_users (user_id, store_id, permission, web_role, membership_status)
  values (p_user_id, p_store_id, 'staff', p_role, 'active')
  on conflict (user_id, store_id) do update set
    permission = 'staff', web_role = excluded.web_role, membership_status = 'active';

  insert into device_events (store_id, action, actor_id, detail)
  values (p_store_id, 'grant_access', auth.uid(),
          jsonb_build_object('user_id', p_user_id, 'role', p_role, 'previous_role', v_old));
end $$;

create or replace function revoke_store_access(p_user_id uuid, p_store_id uuid)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_user_id is null or p_store_id is null then raise exception 'INVALID_ARGUMENT'; end if;
  if not can_admin_store(p_store_id) then raise exception 'STORE_ACCESS_DENIED'; end if;
  if p_user_id = auth.uid() then raise exception 'CANNOT_REVOKE_SELF'; end if;

  if exists (
    select 1 from store_users
    where user_id = p_user_id and store_id = p_store_id
      and membership_status = 'active' and web_role = 'admin'
  ) and not exists (
    select 1 from store_users
    where store_id = p_store_id and membership_status = 'active'
      and web_role = 'admin' and user_id <> p_user_id
  ) then raise exception 'LAST_ADMIN'; end if;

  update store_users set membership_status = 'revoked'
  where user_id = p_user_id and store_id = p_store_id;

  insert into device_events (store_id, action, actor_id, detail)
  values (p_store_id, 'revoke_access', auth.uid(), jsonb_build_object('user_id', p_user_id));
end $$;

revoke all on function grant_store_access(uuid, uuid, text) from public;
revoke all on function revoke_store_access(uuid, uuid) from public;
grant execute on function grant_store_access(uuid, uuid, text) to authenticated;
grant execute on function revoke_store_access(uuid, uuid) to authenticated;

-- ── 8. Daftar cabang & perangkat untuk web app ─────────────────────────────
create or replace function list_my_stores()
returns table (id uuid, name text, public_id text, status text, web_role text)
language sql
stable
security definer
set search_path = public, extensions
as $$
  select s.id, s.name, s.public_id, s.status, m.web_role
  from store_users m
  join stores s on s.id = m.store_id
  where m.user_id = auth.uid() and m.membership_status = 'active'
  order by s.name;
$$;
revoke all on function list_my_stores() from public;
grant execute on function list_my_stores() to authenticated;

create or replace function list_store_devices(p_store_id uuid)
returns table (device_id text, device_name text, status text, last_seen_at timestamptz, created_at timestamptz)
language sql
stable
security definer
set search_path = public, extensions
as $$
  select d.device_id, d.device_name, d.status, d.last_seen_at, d.created_at
  from devices d
  where d.store_id = p_store_id and can_access_store(p_store_id)
  order by d.created_at desc;
$$;
revoke all on function list_store_devices(uuid) from public;
grant execute on function list_store_devices(uuid) to authenticated;

-- ── 9. Perketat tabel devices: web app hanya baca, tulis lewat RPC ────────
revoke insert, update, delete on devices from anon, authenticated;
grant select on devices to authenticated;
