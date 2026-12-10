/* Generator lisensi DEN POS — logika penerbitan & riwayat.
 * Dijalankan di WebView Capacitor; signing memakai tweetnacl (Ed25519).
 * Format token HARUS sama dengan electron/license.cjs.
 */
(function () {
  "use strict";

  const TYPES = [
    { id: "week", label: "1 Minggu", days: 7 },
    { id: "month", label: "1 Bulan", days: 30 },
    { id: "year", label: "1 Tahun", days: 365 },
    { id: "lifetime", label: "Lifetime", days: null },
  ];
  const HISTORY_KEY = "denpos.license.history.v1";

  // Seed diisi saat build dari .signing-key.json (lihat scripts/build.mjs).
  const SIGNING_SEED = "__SIGNING_SEED__";
  const PUBLIC_KEY = "__PUBLIC_KEY__";

  function b64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function bytesToB64Url(bytes) {
    let bin = "";
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function parseHwid(raw) {
    const text = String(raw || "").trim().toUpperCase();
    const [basePart, epochPart] = text.split("#");
    const compact = basePart.replace(/-/g, "");
    if (!/^[0-9A-F]{16}$/.test(compact)) return null;
    let epoch = 1;
    if (epochPart !== undefined) {
      if (!/^\d{1,6}$/.test(epochPart)) return null;
      epoch = Number(epochPart);
      if (epoch < 1 || epoch > 100000) return null;
    }
    return { base: compact, epoch };
  }

  function isoNoMs(date) {
    return new Date(date).toISOString().replace(/\.\d{3}Z$/, "Z");
  }

  function newLicenseId() {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    return `LIC-${bytesToB64Url(bytes).replace(/[^A-Za-z0-9]/g, "").slice(0, 12).toUpperCase()}`;
  }

  function issue(parsed, typeId, issuedAtIso) {
    const type = TYPES.find((t) => t.id === typeId);
    if (!type) throw new Error("Tipe lisensi tidak dikenal");
    const issuedMs = Date.parse(issuedAtIso);
    if (!Number.isFinite(issuedMs)) throw new Error("Tanggal terbit tidak valid");
    const payload = {
      v: 1,
      hwid: parsed.base,
      epoch: parsed.epoch,
      tipe: type.id,
      licenseId: newLicenseId(),
      issuedAt: isoNoMs(issuedMs),
      expiresAt: type.days === null ? null : isoNoMs(issuedMs + type.days * 86400000),
    };
    const payloadBytes = new TextEncoder().encode(JSON.stringify(payload));
    const signature = nacl.sign.detached(payloadBytes, nacl.sign.keyPair.fromSeed(b64ToBytes(api.SIGNING_SEED)).secretKey);
    return { payload, token: `${bytesToB64Url(payloadBytes)}.${bytesToB64Url(signature)}` };
  }

  function loadHistory() {
    try {
      const parsed = JSON.parse(localStorage.getItem(HISTORY_KEY) || "{}");
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveHistory(history) {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  }

  // Riwayat per HWID: epoch mana yang disetujui dan token apa yang terbit.
  function record(history, parsed, typeId, atIso) {
    const key = parsed.base;
    const entry = history[key] || { base: parsed.base, epochs: {} };
    const epoch = entry.epochs[String(parsed.epoch)] || { epoch: parsed.epoch, approvedAt: atIso, issued: [] };
    if (!epoch.approvedAt) epoch.approvedAt = atIso;
    epoch.issued.push({ tipe: typeId, at: atIso });
    entry.epochs[String(parsed.epoch)] = epoch;
    entry.lastEpoch = Math.max(entry.lastEpoch || 1, parsed.epoch);
    history[key] = entry;
    return history;
  }

  // Satu epoch hanya boleh disetujui sekali. Menolak epoch lama/duplikat di
  // sini (bukan hanya di UI) supaya aturan tetap berlaku saat import riwayat.
  function approve(history, parsed, typeId, atIso) {
    if (history[parsed.base]?.epochs?.[String(parsed.epoch)])
      throw new Error(`Epoch #${parsed.epoch} sudah disetujui. Gunakan Epoch berikutnya untuk trial baru.`);
    return record(history, parsed, typeId, atIso);
  }

  const api = { TYPES, parseHwid, isoNoMs, issue, loadHistory, saveHistory, record, approve, PUBLIC_KEY, SIGNING_SEED, b64ToBytes };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else if (typeof window !== "undefined") window.LicenseGen = api;
  else globalThis.LicenseGen = api;
})();
