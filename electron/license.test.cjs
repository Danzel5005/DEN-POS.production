import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { createRequire } from "module";
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";

const require = createRequire(import.meta.url);
const { createLicenseService, installLicenseIpcGuard, parseToken, publicKeyObject } = require("./license.cjs");

const HWID = "A1B2-C3D4-E5F6-7890";
const OTHER_HWID = "FFFF-EEEE-DDDD-CCCC";
const DAY = 24 * 60 * 60 * 1000;

const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
const PUBLIC_RAW = publicKey.export({ format: "der", type: "spki" }).subarray(-32).toString("base64");
const KEY_OBJECT = publicKeyObject(PUBLIC_RAW);

let dir;
let secondary;
let clock;

function sign(payload, key = privateKey) {
  const bytes = Buffer.from(JSON.stringify(payload));
  return `${bytes.toString("base64url")}.${crypto.sign(null, bytes, key).toString("base64url")}`;
}

function payload(overrides = {}) {
  const issuedAt = clock();
  return {
    v: 1,
    hwid: HWID.replace(/-/g, ""),
    epoch: 1,
    tipe: "week",
    licenseId: "LIC-00000001",
    issuedAt: new Date(issuedAt).toISOString(),
    expiresAt: new Date(issuedAt + 7 * DAY).toISOString(),
    ...overrides,
  };
}

function makeService(options = {}) {
  return createLicenseService(
    { getPath: () => dir },
    {
      now: () => clock(),
      hardwareId: () => HWID,
      publicKey: PUBLIC_RAW,
      userDataDir: dir,
      secondaryDir: secondary,
      ...options,
    },
  );
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "kasir-license-"));
  secondary = fs.mkdtempSync(path.join(os.tmpdir(), "kasir-license-2-"));
  clock = () => Date.parse("2026-01-01T00:00:00.000Z");
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(secondary, { recursive: true, force: true });
});

describe("license.cjs: verifikasi token Ed25519", () => {
  it("menerima token yang ditandatangani untuk HWID & epoch yang tepat", () => {
    const svc = makeService();
    const res = svc.activateLicense(sign(payload()));
    expect(res.ok).toBe(true);
    expect(svc.checkLicense()).toMatchObject({ valid: true, epoch: 1, tipe: "week" });
  });

  it("menolak payload yang diubah walau signature tetap ada", () => {
    const token = sign(payload());
    const [body, sig] = token.split(".");
    const tampered = JSON.parse(Buffer.from(body, "base64url").toString());
    tampered.tipe = "lifetime";
    tampered.expiresAt = null;
    const forged = `${Buffer.from(JSON.stringify(tampered)).toString("base64url")}.${sig}`;
    expect(parseToken(forged, KEY_OBJECT).ok).toBe(false);
  });

  it("menolak signature rusak, field tambahan, dan format ngawur", () => {
    const good = payload();
    const token = sign(good);
    const [, sig] = token.split(".");
    const badSig = `${Buffer.from(JSON.stringify(good)).toString("base64url")}.${Buffer.from("x".repeat(64)).toString("base64url")}`;
    expect(parseToken(badSig, KEY_OBJECT).reason).toMatch(/Tanda tangan/);
    expect(parseToken(sign({ ...good, extra: 1 }), KEY_OBJECT).ok).toBe(false);
    for (const bad of ["", "abc", "a.b.c", `${token}.x`, "!!!.???"]) {
      expect(parseToken(bad, KEY_OBJECT).ok).toBe(false);
    }
    expect(parseToken(`${token.split(".")[0]}.${sig.slice(0, 10)}`, KEY_OBJECT).ok).toBe(false);
  });

  it("menolak token untuk HWID/epoch lain dan token kedaluwarsa", () => {
    const svc = makeService();
    expect(svc.activateLicense(sign(payload({ hwid: OTHER_HWID.replace(/-/g, "") }))).ok).toBe(false);
    expect(svc.activateLicense(sign(payload({ epoch: 2 }))).ok).toBe(false);
    clock = () => Date.parse("2026-01-08T00:00:00.000Z");
    expect(svc.activateLicense(sign(payload({ issuedAt: "2025-12-25T00:00:00.000Z", expiresAt: "2026-01-01T00:00:00.000Z" }))).ok).toBe(false);
  });

  it("lifetime wajib expiresAt null dan tetap valid setelah waktu lama", () => {
    const svc = makeService();
    const lifetime = sign(payload({ tipe: "lifetime", expiresAt: null, licenseId: "LIC-LIFETIME1" }));
    expect(svc.activateLicense(lifetime).ok).toBe(true);
    clock = () => Date.parse("2036-01-01T00:00:00.000Z");
    expect(svc.checkLicense()).toMatchObject({ valid: true, tipe: "lifetime", expiresAt: null });
  });
});

describe("license.cjs: expiry, tombstone, dan satu trial per epoch", () => {
  it("expired mengunci, mencatat tombstone, dan menolak token yang sama", () => {
    const svc = makeService();
    const week = sign(payload());
    expect(svc.activateLicense(week).ok).toBe(true);
    clock = () => Date.parse("2026-01-08T00:00:01.000Z");
    const status = svc.checkLicense();
    expect(status.valid).toBe(false);
    expect(status.reason).toMatch(/kedaluwarsa/i);
    expect(svc.activateLicense(week)).toMatchObject({ ok: false });
    expect(svc.checkLicense().valid).toBe(false);
  });

  it("menolak token trial tipe lain pada epoch yang sama", () => {
    const svc = makeService();
    const issued = "2026-01-01T00:00:00.000Z";
    expect(svc.activateLicense(sign(payload({ licenseId: "LIC-WEEK0001", issuedAt: issued, expiresAt: "2026-01-08T00:00:00.000Z" }))).ok).toBe(true);
    expect(svc.activateLicense(sign(payload({ tipe: "month", licenseId: "LIC-MONTH001", issuedAt: issued, expiresAt: "2026-01-31T00:00:00.000Z" }))).ok).toBe(false);
  });

  it("menolak trial kedua pada epoch yang sama setelah yang pertama expired", () => {
    const svc = makeService();
    expect(svc.activateLicense(sign(payload({ licenseId: "LIC-WEEK0002" }))).ok).toBe(true);
    clock = () => Date.parse("2026-02-01T00:00:00.000Z");
    svc.checkLicense();
    // Epoch baru belum disetujui; token lama/alternatif tetap ditolak.
    expect(svc.activateLicense(sign(payload({ tipe: "month", licenseId: "LIC-MONTH002" }))).ok).toBe(false);
  });
});

describe("license.cjs: anti-rollback dan dua lokasi state", () => {
  it("menghapus salinan userData tidak menghidupkan lisensi yang sudah expired", () => {
    let svc = makeService();
    svc.activateLicense(sign(payload()));
    clock = () => Date.parse("2026-01-09T00:00:00.000Z");
    expect(svc.checkLicense().valid).toBe(false);
    for (const file of svc.statePaths) fs.rmSync(file, { force: true });
    // Salinan kedua dihapus juga: tetap tidak ada state yang menghidupkan token.
    svc = makeService();
    expect(svc.checkLicense().valid).toBe(false);
  });

  it("menghapus hanya satu state store tidak menghidupkan trial yang sudah dipakai", () => {
    const svc = makeService();
    const week = sign(payload({ licenseId: "LIC-WEEK0003" }));
    svc.activateLicense(week);
    clock = () => Date.parse("2026-01-09T00:00:00.000Z");
    svc.checkLicense();
    fs.rmSync(svc.statePaths[0], { force: true });
    const restarted = makeService();
    expect(restarted.checkLicense()).toMatchObject({ valid: false });
    expect(restarted.activateLicense(week).ok).toBe(false);
    fs.rmSync(restarted.statePaths[1], { force: true });
  });

  it("jam dimundurkan dianggap tamper, bukan memperpanjang lisensi", () => {
    const svc = makeService();
    expect(svc.activateLicense(sign(payload({ tipe: "month", licenseId: "LIC-MONTH003", expiresAt: "2026-01-31T00:00:00.000Z" }))).ok).toBe(true);
    clock = () => Date.parse("2026-01-10T00:00:00.000Z");
    expect(svc.checkLicense().valid).toBe(true);
    clock = () => Date.parse("2026-01-02T00:00:00.000Z");
    const status = svc.checkLicense();
    expect(status.valid).toBe(false);
    expect(status.reason).toMatch(/dimundurkan/);
  });
});

describe("license.cjs: regenerate epoch", () => {
  it("menaikkan epoch tanpa membuat lisensi dan token epoch lama ditolak", () => {
    const svc = makeService();
    const first = sign(payload());
    svc.activateLicense(first);
    expect(svc.requestRegeneration()).toMatchObject({ ok: false });
    clock = () => Date.parse("2026-01-09T00:00:00.000Z");
    svc.checkLicense();
    const regen = svc.requestRegeneration();
    expect(regen).toEqual({ ok: true, hardwareId: `${HWID}#2` });
    expect(svc.checkLicense()).toMatchObject({ valid: false, epoch: 2, reason: "Belum diaktivasi" });
    expect(svc.activateLicense(first).ok).toBe(false);
    const second = payload({ epoch: 2, licenseId: "LIC-WEEK0004" });
    expect(svc.activateLicense(sign(second)).ok).toBe(true);
  });
  it("menolak regenerate sebelum ada trial yang dipakai", () => {
    const svc = makeService();
    expect(svc.requestRegeneration()).toMatchObject({ ok: false });
    expect(svc.checkLicense().epoch).toBe(1);
  });
  it("menolak regenerate saat jam sistem dimundurkan", () => {
    const svc = makeService();
    svc.activateLicense(sign(payload({ licenseId: "LIC-WEEK0005" })));
    clock = () => Date.parse("2026-01-05T00:00:00.000Z");
    svc.checkLicense();
    clock = () => Date.parse("2026-01-02T00:00:00.000Z");
    expect(svc.requestRegeneration()).toMatchObject({ ok: false });
    expect(svc.checkLicense().epoch).toBe(1);
  });
});

describe("license.cjs: IPC guard", () => {
  it("memblokir channel data saat terkunci dan tetap membuka channel lisensi", () => {
    const handlers = new Map();
    const fakeIpc = { handle: (channel, listener) => handlers.set(channel, listener) };
    let locked = true;
    installLicenseIpcGuard(fakeIpc, () => locked, ["license-check"]);
    fakeIpc.handle("trx-load", () => [{ id: 1 }]);
    fakeIpc.handle("license-check", () => ({ valid: false }));
    expect(handlers.get("trx-load")({})).toMatchObject({ licenseLocked: true });
    expect(handlers.get("license-check")({})).toEqual({ valid: false });
    locked = false;
    expect(handlers.get("trx-load")({})).toEqual([{ id: 1 }]);
  });
});
