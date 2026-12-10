#!/usr/bin/env node
/**
 * Membuat keypair Ed25519 produksi:
 *  - electron/license-public-key.cjs  (publik, ikut rilis desktop)
 *  - license-generator-android/.signing-key.json (seed, gitignored)
 *
 * Jalankan sekali dari root repo: node license-generator-android/scripts/generate-keypair.mjs
 * Jangan jalankan ulang setelah ada lisensi terbit — public key desktop berubah.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const keyFile = path.join(root, "license-generator-android", ".signing-key.json");
const publicFile = path.join(root, "electron", "license-public-key.cjs");

if (fs.existsSync(keyFile) && !process.argv.includes("--force")) {
  console.error(`Private key sudah ada: ${keyFile}\nGunakan --force hanya jika belum ada lisensi terbit.`);
  process.exit(1);
}

const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
const publicRaw = publicKey.export({ format: "der", type: "spki" }).subarray(-32).toString("base64");
const seed = privateKey.export({ format: "der", type: "pkcs8" }).subarray(-32).toString("base64");

fs.writeFileSync(keyFile, JSON.stringify({ seed }, null, 2));
fs.writeFileSync(publicFile, `// Kunci publik produksi. Private key hanya ada di aplikasi generator Android
// internal; jangan pernah menaruh private key di paket desktop atau repositori.
module.exports = { LICENSE_PUBLIC_KEY: "${publicRaw}" };
`);
console.log(`public key : ${publicRaw}`);
console.log(`private seed: ${keyFile} (gitignored)`);
