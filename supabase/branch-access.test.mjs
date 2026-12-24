import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const migration = readFileSync(fileURLToPath(new URL("./migrations/0012_branch_access.sql", import.meta.url)), "utf8");
const registerFn = readFileSync(
  fileURLToPath(new URL("./functions/devices-register/index.ts", import.meta.url)),
  "utf8",
);
const cors = readFileSync(fileURLToPath(new URL("./functions/_shared/cors.ts", import.meta.url)), "utf8");

describe("branch access migration contract", () => {
  it("pairing requires an explicit branch and admin role, and never creates a store", () => {
    expect(migration).toMatch(/create or replace function pair_device\(p_code text, p_store_id uuid\)/i);
    expect(migration).toMatch(/if not can_admin_store\(p_store_id\) then raise exception 'STORE_ACCESS_DENIED'/i);
    expect(migration).toMatch(/raise exception 'DEVICE_ALREADY_PAIRED'/i);
    // Regresi utama: pairing lama membuat cabang baru bernama 'Toko Baru'.
    expect(migration).not.toMatch(/insert into stores/i);
    expect(migration).not.toMatch(/'Toko Baru'/);
  });

  it("revoke/activate are admin-only and audited", () => {
    for (const fn of ["revoke_device", "activate_device"]) {
      const body = migration.split(`create or replace function ${fn}(`)[1]?.split("$$;")[0] || "";
      expect(body).toMatch(/if not can_admin_store\(v_store\)/i);
      expect(body).toMatch(/insert into device_events/i);
      // Verifikasi lama hanya mengecek keanggotaan, sehingga staff bisa mencabut.
      expect(body).not.toMatch(/if not can_access_store\(v_store\)/i);
    }
  });

  it("membership RPCs protect the last admin and are audited", () => {
    expect(migration).toMatch(/create or replace function grant_store_access\(/i);
    expect(migration).toMatch(/create or replace function revoke_store_access\(/i);
    expect(migration).toMatch(/raise exception 'LAST_ADMIN'/i);
    expect(migration).toMatch(/raise exception 'CANNOT_REVOKE_SELF'/i);
    expect(migration).toMatch(/insert into device_events[\s\S]{0,120}'grant_access'/i);
  });

  it("keeps one desktop bound to one branch and blocks direct writes to devices", () => {
    expect(migration).toMatch(/raise exception 'DEVICE_ALREADY_PAIRED'/i);
    expect(migration).toMatch(/revoke insert, update, delete on devices from anon, authenticated/i);
    expect(migration).toMatch(/create index if not exists idx_devices_store_status/i);
  });
});

describe("add member by email from POS", () => {
  const addMember = readFileSync(fileURLToPath(new URL("./migrations/0013_pos_add_member.sql", import.meta.url)), "utf8");

  it("is callable by service_role only", () => {
    expect(addMember).toMatch(/revoke all on function attendance_pos_add_member\(text, text, text\) from public, anon, authenticated/i);
    expect(addMember).toMatch(/grant execute on function attendance_pos_add_member\(text, text, text\) to service_role/i);
  });

  it("reactivates revoked members but never changes an active one", () => {
    expect(addMember).toMatch(/membership_status = 'active'\s+where store_users\.membership_status <> 'active'/i);
    expect(addMember).toMatch(/raise exception 'ALREADY_MEMBER'/i);
    expect(addMember).toMatch(/raise exception 'USER_NOT_FOUND'/i);
  });
});

describe("device register hardening", () => {
  it("rejects re-registration that would swap the stored credential", () => {
    expect(registerFn).toMatch(/existing\.credential_hash !== claimedKey/);
    expect(registerFn).toMatch(/DEVICE_CREDENTIAL_MISMATCH/);
  });

  it("does not reset the branch of an already registered device", () => {
    expect(registerFn).toMatch(/if \(!existing\) upsertRow\.store_id = null;/);
  });

  it("retires unused pairing codes instead of leaving several active", () => {
    expect(registerFn).toMatch(/\.is\("used_at", null\)/);
  });
});

describe("CORS policy", () => {
  it("no longer allows every origin", () => {
    expect(cors).not.toMatch(/"Access-Control-Allow-Origin": "\*"/);
    expect(cors).toMatch(/allowedOrigins\(\)\.includes/);
    expect(cors).toMatch(/ALLOWED_ORIGINS/);
  });
});
