-- ============================================================================
-- Migration 0013: tambah anggota cabang dari POS lewat email.
--
-- Sejak 0012 kode pairing tidak lagi menambah anggota. Admin DEN POS mengetik
-- email akun Web-App yang sudah terdaftar; Edge Function attendance-exchange
-- memanggil fungsi ini setelah memverifikasi tanda tangan perangkat.
-- ============================================================================

create or replace function attendance_pos_add_member(p_device_id text, p_email text, p_role text)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_store uuid;
  v_user  uuid;
begin
  if p_role is null or p_role not in ('kasir', 'bar', 'purchasing', 'manager', 'admin') then
    raise exception 'INVALID_ROLE';
  end if;

  select store_id into v_store from devices
  where device_id = p_device_id and status = 'active';
  if v_store is null then raise exception 'DEVICE_NOT_PAIRED'; end if;

  select id into v_user from auth.users where lower(email) = lower(btrim(p_email));
  if v_user is null then raise exception 'USER_NOT_FOUND'; end if;

  -- permission 'staff': 'owner' memicu assign_paired_web_role yang menimpa role.
  -- Anggota yang masih aktif tidak disentuh, supaya admin tidak turun role
  -- karena emailnya diketik ulang.
  insert into store_users (user_id, store_id, permission, web_role, membership_status)
  values (v_user, v_store, 'staff', p_role, 'active')
  on conflict (user_id, store_id) do update set
    permission = 'staff', web_role = excluded.web_role, membership_status = 'active'
    where store_users.membership_status <> 'active';
  if not found then raise exception 'ALREADY_MEMBER'; end if;

  insert into device_events (store_id, device_id, action, detail)
  values (v_store, p_device_id, 'grant_access',
          jsonb_build_object('user_id', v_user, 'role', p_role));

  return v_user;
end $$;

-- Fungsi ini membaca auth.users, jadi tidak boleh terpanggil dari browser.
revoke all on function attendance_pos_add_member(text, text, text) from public, anon, authenticated;
grant execute on function attendance_pos_add_member(text, text, text) to service_role;
