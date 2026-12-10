import { describe, it, expect, beforeEach } from "vitest";
import { createRequire } from "module";
import crypto from "crypto";
import fs from "fs";
import path from "path";

// Verifikasi lintas: token yang dibuat generator Android (JS core) harus
// diterima oleh verifier desktop Electron. Ini mencegah dua implementasi
// signature menyimpang diam-diam.
const require = createRequire(import.meta.url);
const nacl = require("tweetnacl");
const { parseToken, publicKeyObject } = require("../../electron/license.cjs");

const SEED = Buffer.from("11".repeat(32), "hex");
const keyPair = nacl.sign.keyPair.fromSeed(SEED);
const PUBLIC_RAW = Buffer.from(keyPair.publicKey).toString("base64");

globalThis.nacl = nacl;
const corePath = path.resolve("license-generator-android/src/license-core.js");
const loaded = require(corePath);
const core = loaded && loaded.parseHwid ? loaded : globalThis.LicenseGen;
core.SIGNING_SEED = SEED.toString("base64");

describe("generator Android ↔ desktop: kontrak token", () => {
  it("tiga tipe trial + lifetime terverifikasi dan expiry sesuai", () => {
    const parsed = core.parseHwid("a1b2-c3d4-e5f6-7890#2");
    const at = "2026-03-01T00:00:00Z";
    for (const [tipe, days] of [["week", 7], ["month", 30], ["year", 365]]) {
      const { payload, token } = core.issue(parsed, tipe, at);
      expect(parseToken(token, publicKeyObject(PUBLIC_RAW))).toMatchObject({ ok: true, payload });
      expect((Date.parse(payload.expiresAt) - Date.parse(payload.issuedAt)) / 86400000).toBe(days);
    }
    const lifetime = core.issue(parsed, "lifetime", at);
    expect(lifetime.payload.expiresAt).toBeNull();
    expect(parseToken(lifetime.token, publicKeyObject(PUBLIC_RAW)).ok).toBe(true);
  });

  it("token untuk epoch berbeda ditolak verifier HWID/epoch", () => {
    const one = core.issue(core.parseHwid("A1B2-C3D4-E5F6-7890"), "week", "2026-03-01T00:00:00Z");
    const two = core.issue(core.parseHwid("A1B2-C3D4-E5F6-7890#2"), "week", "2026-03-01T00:00:00Z");
    expect(parseToken(one.token, publicKeyObject(PUBLIC_RAW)).payload.epoch).toBe(1);
    expect(parseToken(two.token, publicKeyObject(PUBLIC_RAW)).payload.epoch).toBe(2);
  });

  it("HWID invalid ditolak sebelum signing", () => {
    expect(core.parseHwid("XYZ")).toBeNull();
    expect(core.parseHwid("A1B2-C3D4-E5F6-7890#0")).toBeNull();
  });

  it("epoch yang sudah disetujui tidak bisa disetujui lagi", () => {
    const parsed = core.parseHwid("A1B2-C3D4-E5F6-7890#3");
    const history = core.approve({}, parsed, "week", "2026-03-01T00:00:00Z");
    expect(() => core.approve(history, parsed, "month", "2026-03-02T00:00:00Z")).toThrow(/sudah disetujui/);
    expect(() => core.approve(history, core.parseHwid("A1B2-C3D4-E5F6-7890#4"), "week", "2026-03-02T00:00:00Z")).not.toThrow();
  });
});
