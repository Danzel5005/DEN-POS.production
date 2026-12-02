import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const nacl = require("tweetnacl");
const { createLicenseService } = require("../../electron/license.cjs");
const { LICENSE_PUBLIC_KEY } = require("../../electron/license-public-key.cjs");
const seed = Buffer.from(JSON.parse(fs.readFileSync("license-generator-android/.signing-key.json", "utf8")).seed, "base64");

function sign(payload) {
  const bytes = Buffer.from(JSON.stringify(payload));
  const sig = nacl.sign.detached(new Uint8Array(bytes), nacl.sign.keyPair.fromSeed(new Uint8Array(seed)).secretKey);
  return `${bytes.toString("base64url")}.${Buffer.from(sig).toString("base64url")}`;
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "denpos-e2e-"));
const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), "denpos-e2e2-"));
const now = Date.parse("2026-12-03T00:00:00Z");
const svc = createLicenseService({ getPath: () => dir }, {
  now: () => now, hardwareId: () => "A1B2-C3D4-E5F6-7890", userDataDir: dir, secondaryDir: dir2,
});

const token = sign({
  v: 1, hwid: "A1B2C3D4E5F67890", epoch: 1, tipe: "week", licenseId: "LIC-E2E00000001",
  issuedAt: "2026-12-03T00:00:00Z", expiresAt: "2026-12-10T00:00:00Z",
});
const result = svc.activateLicense(token);
console.log("public key :", LICENSE_PUBLIC_KEY.slice(0, 10) + "...");
console.log("activate   :", result.ok ? "OK" : result.error);
console.log("status     :", svc.checkLicense().valid ? "valid" : "invalid");
fs.rmSync(dir, { recursive: true, force: true });
fs.rmSync(dir2, { recursive: true, force: true });
if (!result.ok) process.exit(1);
