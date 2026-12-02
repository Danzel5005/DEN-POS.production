#!/usr/bin/env node
/**
 * Build www/ dari src/: menyuntik seed privat + public key ke app, lalu
 * menyalin tweetnacl. Seed dibaca dari .signing-key.json (gitignored) atau
 * env DENPOS_SIGNING_SEED untuk CI pribadi.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const project = path.resolve(root, "..");
const src = path.join(project, "src");
const out = path.join(project, "www");
const keyFile = path.join(project, ".signing-key.json");

const seed = process.env.DENPOS_SIGNING_SEED || (fs.existsSync(keyFile) ? JSON.parse(fs.readFileSync(keyFile, "utf8")).seed : null);
if (!seed) {
  console.error("Seed privat tidak ditemukan. Jalankan scripts/generate-keypair.mjs atau set DENPOS_SIGNING_SEED.");
  process.exit(1);
}
const publicKeyFile = path.resolve(project, "..", "electron", "license-public-key.cjs");
const publicKey = fs.readFileSync(publicKeyFile, "utf8").match(/LICENSE_PUBLIC_KEY:\s*"([^"]+)"/)?.[1];
if (!publicKey) {
  console.error("Public key tidak ditemukan di electron/license-public-key.cjs");
  process.exit(1);
}

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, "vendor"), { recursive: true });
for (const file of ["index.html", "app.js", "license-core.js"]) {
  fs.copyFileSync(path.join(src, file), path.join(out, file));
}
const coreFile = path.join(out, "license-core.js");
fs.writeFileSync(coreFile, fs.readFileSync(coreFile, "utf8")
  .replace('"__SIGNING_SEED__"', JSON.stringify(seed))
  .replace('"__PUBLIC_KEY__"', JSON.stringify(publicKey)));
fs.copyFileSync(path.resolve(project, "node_modules", "tweetnacl", "nacl-fast.min.js"), path.join(out, "vendor", "nacl.js"));
console.log(`www/ siap (public key ${publicKey.slice(0, 8)}...)`);
