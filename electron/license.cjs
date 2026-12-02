const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const TOKEN_TYPES = { week: 7, month: 30, year: 365, lifetime: null };
const TRIAL_TYPES = new Set(["week", "month", "year"]);
const STATE_SCHEMA = 1;
// Toleransi kecil untuk jitter jam; rollback lebih besar dianggap tamper.
const CLOCK_TOLERANCE_MS = 5 * 60 * 1000;
const HIGH_WATER_PERSIST_MS = 60 * 1000;
const MAX_TOKEN_BYTES = 4096;
const MAX_TOMBSTONES = 200;
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

function getHardwareId() {
  try {
    const { machineIdSync } = require("node-machine-id");
    const raw = machineIdSync(true).replace(/-/g, "").toUpperCase().slice(0, 16);
    return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}`;
  } catch {
    return null;
  }
}

function compactHwid(value) {
  return String(value || "").replace(/-/g, "").toUpperCase();
}

function formatHwid(compact) {
  const s = compactHwid(compact);
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}`;
}

function decodeBase64Url(value) {
  if (typeof value !== "string" || !value || value.length > MAX_TOKEN_BYTES * 2) return null;
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const buf = Buffer.from(value, "base64url");
  // Buffer menerima encoding rusak sebagai data pendek; pastikan round-trip utuh.
  if (buf.toString("base64url") !== value) return null;
  return buf;
}

function publicKeyObject(rawBase64) {
  const raw = Buffer.from(String(rawBase64 || ""), "base64");
  if (raw.length !== 32) return null;
  return crypto.createPublicKey({ key: Buffer.concat([ED25519_SPKI_PREFIX, raw]), format: "der", type: "spki" });
}

/**
 * Token = base64url(payload JSON) + "." + base64url(Ed25519 signature).
 * Signature selalu diverifikasi atas byte payload, bukan objek hasil parse ulang.
 */
function parseToken(token, publicKey) {
  if (typeof token !== "string") return { ok: false, reason: "Format token tidak valid" };
  const trimmed = token.trim();
  if (!trimmed || trimmed.length > MAX_TOKEN_BYTES) return { ok: false, reason: "Format token tidak valid" };
  const parts = trimmed.split(".");
  if (parts.length !== 2) return { ok: false, reason: "Format token tidak valid" };
  const payloadBytes = decodeBase64Url(parts[0]);
  const signature = decodeBase64Url(parts[1]);
  if (!payloadBytes || !signature || signature.length !== 64) return { ok: false, reason: "Format token tidak valid" };

  let payload;
  try { payload = JSON.parse(payloadBytes.toString("utf8")); } catch { return { ok: false, reason: "Format token tidak valid" }; }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return { ok: false, reason: "Format token tidak valid" };

  const keys = Object.keys(payload).sort().join(",");
  if (keys !== "epoch,expiresAt,hwid,issuedAt,licenseId,tipe,v") return { ok: false, reason: "Format token tidak valid" };
  if (payload.v !== 1) return { ok: false, reason: "Versi token tidak didukung" };
  if (typeof payload.hwid !== "string" || compactHwid(payload.hwid).length !== 16 || !/^[0-9A-F]{16}$/.test(compactHwid(payload.hwid)))
    return { ok: false, reason: "HWID token tidak valid" };
  if (!Number.isInteger(payload.epoch) || payload.epoch < 1 || payload.epoch > 100000)
    return { ok: false, reason: "Epoch token tidak valid" };
  if (!Object.prototype.hasOwnProperty.call(TOKEN_TYPES, payload.tipe)) return { ok: false, reason: "Tipe token tidak valid" };
  if (typeof payload.licenseId !== "string" || !/^[A-Za-z0-9-]{8,64}$/.test(payload.licenseId))
    return { ok: false, reason: "ID lisensi tidak valid" };

  const issuedAt = Date.parse(payload.issuedAt);
  if (!Number.isFinite(issuedAt)) return { ok: false, reason: "Tanggal terbit tidak valid" };
  if (payload.tipe === "lifetime") {
    if (payload.expiresAt !== null) return { ok: false, reason: "Tanggal kedaluwarsa tidak valid" };
  } else {
    const expiresAt = Date.parse(payload.expiresAt);
    if (!Number.isFinite(expiresAt) || expiresAt <= issuedAt) return { ok: false, reason: "Tanggal kedaluwarsa tidak valid" };
  }

  if (!publicKey) return { ok: false, reason: "Kunci publik lisensi tidak tersedia" };
  if (!crypto.verify(null, payloadBytes, publicKey, signature)) return { ok: false, reason: "Tanda tangan token tidak valid" };

  return { ok: true, payload };
}

function emptyState() {
  return { schema: STATE_SCHEMA, epoch: 1, highWater: null, active: null, tombstones: [], trials: {}, awaitingActivation: false };
}

function laterIso(a, b) {
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (!Number.isFinite(ta)) return Number.isFinite(tb) ? b : null;
  if (!Number.isFinite(tb)) return a;
  return ta >= tb ? a : b;
}

function expiryOf(record) {
  if (!record) return -1;
  if (record.tipe === "lifetime" || record.expiresAt === null) return Infinity;
  const t = Date.parse(record.expiresAt);
  return Number.isFinite(t) ? t : -1;
}

function mergeStates(a, b) {
  if (!a) return b;
  if (!b) return a;
  const tombstones = [...new Set([...(a.tombstones || []), ...(b.tombstones || [])])].slice(-MAX_TOMBSTONES);
  let active = null;
  for (const candidate of [a.active, b.active].filter(Boolean)) {
    if (tombstones.includes(candidate.licenseId)) continue;
    if (!active || expiryOf(candidate) > expiryOf(active)) active = candidate;
  }
  const trials = { ...(b.trials || {}) };
  for (const [epoch, id] of Object.entries(a.trials || {})) {
    // ID berbeda untuk epoch yang sama berarti trial sudah dikonsumsi; nilai
    // pertama dipertahankan supaya token alternatif tetap ditolak.
    if (!trials[epoch]) trials[epoch] = id;
  }
  return {
    schema: STATE_SCHEMA,
    epoch: Math.max(Number(a.epoch) || 1, Number(b.epoch) || 1),
    highWater: laterIso(a.highWater, b.highWater),
    active,
    tombstones,
    trials,
    awaitingActivation: Boolean(a.awaitingActivation || b.awaitingActivation),
  };
}

function createLicenseService(app, options = {}) {
  const now = options.now || (() => Date.now());
  const hardwareIdProvider = options.hardwareId || getHardwareId;
  const userDataDir = options.userDataDir || app.getPath("userData");
  const secondaryDir = options.secondaryDir || path.join(
    process.env.LOCALAPPDATA || app.getPath("appData"),
    "DEN POS",
    "license-state",
  );
  const publicKey = options.publicKey !== undefined
    ? publicKeyObject(options.publicKey)
    : (() => { try { return publicKeyObject(require("./license-public-key.cjs").LICENSE_PUBLIC_KEY); } catch { return null; } })();

  const statePaths = [
    path.join(userDataDir, ".denpos-license", "state.json"),
    path.join(secondaryDir, "state.json"),
  ];

  function readState(file) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
      if (!parsed || parsed.schema !== STATE_SCHEMA) return null;
      return {
        schema: STATE_SCHEMA,
        epoch: Number.isInteger(parsed.epoch) && parsed.epoch >= 1 ? parsed.epoch : 1,
        highWater: typeof parsed.highWater === "string" ? parsed.highWater : null,
        active: parsed.active && typeof parsed.active === "object" ? parsed.active : null,
        tombstones: Array.isArray(parsed.tombstones)
          ? parsed.tombstones.filter((id) => typeof id === "string").slice(-MAX_TOMBSTONES)
          : [],
        trials: parsed.trials && typeof parsed.trials === "object" && !Array.isArray(parsed.trials) ? parsed.trials : {},
        awaitingActivation: parsed.awaitingActivation === true,
      };
    } catch {
      return null;
    }
  }

  function writeState(file, state) {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(state), "utf8");
      fs.renameSync(tmp, file);
      return true;
    } catch {
      return false;
    }
  }

  function readMerged() {
    const states = statePaths.map(readState).filter(Boolean);
    if (!states.length) return emptyState();
    return states.reduce((acc, state) => mergeStates(acc, state));
  }

  const persist = (state) => statePaths.map((file) => writeState(file, state));

  let cached = { valid: false, hardwareId: null, reason: "Memeriksa lisensi", epoch: 1, checkedAt: 0 };
  const listeners = new Set();

  function statusFrom(state, hardwareId, reason) {
    const expired = reason !== "ok";
    return {
      valid: !expired,
      hardwareId: formatHwid(hardwareId),
      displayId: state.epoch > 1 ? `${formatHwid(hardwareId)}#${state.epoch}` : formatHwid(hardwareId),
      epoch: state.epoch,
      tipe: state.active?.tipe || null,
      expiresAt: state.active?.expiresAt || null,
      // Regenerate hanya untuk epoch yang trial-nya sudah dikonsumsi; epoch
      // baru tidak bisa langsung diregenerate lagi tanpa persetujuan owner.
      canRegenerate: expired && Boolean(state.trials[String(state.epoch)]),
      reason: expired ? reason : null,
    };
  }

  function evaluate() {
    const rawHwid = hardwareIdProvider();
    if (!rawHwid) {
      const state = readMerged();
      cached = { ...statusFrom(state, "0000000000000000", "Gagal baca hardware ID"), hardwareId: null, checkedAt: now() };
      return cached;
    }
    const hardwareId = compactHwid(rawHwid);
    let state = readMerged();
    const current = now();
    const highWater = Date.parse(state.highWater);
    const rolledBack = Number.isFinite(highWater) && current < highWater - CLOCK_TOLERANCE_MS;

    // highWater diperbarui hemat (maksimal sekali semenit) agar tidak menulis
    // dua file setiap pemeriksaan.
    if (!Number.isFinite(highWater) || current > highWater + HIGH_WATER_PERSIST_MS) {
      state = { ...state, highWater: new Date(current).toISOString() };
      persist(state);
    }

    let reason = "ok";
    if (rolledBack) {
      reason = "Waktu sistem dimundurkan. Aktivasi ulang diperlukan.";
    } else if (!state.active) {
      reason = state.awaitingActivation || !state.tombstones.length ? "Belum diaktivasi" : "Lisensi sudah berakhir";
    } else {
      const verified = parseToken(state.active.token, publicKey);
      if (!verified.ok) {
        reason = verified.reason;
      } else if (compactHwid(verified.payload.hwid) !== hardwareId) {
        reason = "License tidak cocok";
      } else if (verified.payload.epoch !== state.epoch) {
        reason = `Lisensi berlaku untuk epoch ${verified.payload.epoch}; perangkat sekarang epoch ${state.epoch}`;
      } else if (state.tombstones.includes(verified.payload.licenseId)) {
        reason = "Lisensi sudah dipakai atau kedaluwarsa";
      } else if (verified.payload.expiresAt !== null && Date.parse(verified.payload.expiresAt) <= current) {
        reason = "License sudah kedaluwarsa";
        state = {
          ...state,
          active: null,
          tombstones: [...new Set([...state.tombstones, verified.payload.licenseId])].slice(-MAX_TOMBSTONES),
        };
        persist(state);
      }
      if (reason !== "ok") {
        state = { ...state, active: null };
        persist(state);
      }
    }

    cached = { ...statusFrom(state, hardwareId, reason), checkedAt: current };
    return cached;
  }

  function notify(status) {
    for (const listener of listeners) {
      try { listener(status); } catch { /* listener UI tidak boleh menghentikan pengecekan */ }
    }
  }

  function checkLicense() {
    const wasValid = cached.valid;
    const result = evaluate();
    if (wasValid !== result.valid) notify(result);
    return result;
  }

  function currentStatus() {
    if (now() - cached.checkedAt > 5000) return checkLicense();
    return cached;
  }

  function isLocked() {
    return !currentStatus().valid;
  }

  function activateLicense(inputToken) {
    const parsed = parseToken(inputToken, publicKey);
    if (!parsed.ok) return { ok: false, error: parsed.reason };
    const rawHwid = hardwareIdProvider();
    if (!rawHwid) return { ok: false, error: "Gagal baca hardware ID" };
    const hardwareId = compactHwid(rawHwid);
    if (compactHwid(parsed.payload.hwid) !== hardwareId) return { ok: false, error: "Token bukan untuk perangkat ini" };

    let state = readMerged();
    const current = now();
    const highWater = Date.parse(state.highWater);
    if (Number.isFinite(highWater) && current < highWater - CLOCK_TOLERANCE_MS)
      return { ok: false, error: "Waktu sistem dimundurkan. Perbaiki jam sistem lalu coba lagi." };
    if (parsed.payload.epoch !== state.epoch)
      return { ok: false, error: `Token untuk epoch ${parsed.payload.epoch}; perangkat ini epoch ${state.epoch}` };
    if (state.tombstones.includes(parsed.payload.licenseId))
      return { ok: false, error: "Token sudah dipakai atau kedaluwarsa" };
    if (parsed.payload.expiresAt !== null && Date.parse(parsed.payload.expiresAt) <= current)
      return { ok: false, error: "Token sudah kedaluwarsa" };
    if (state.active && state.active.licenseId !== parsed.payload.licenseId) {
      const active = parseToken(state.active.token, publicKey);
      if (active.ok && (active.payload.expiresAt === null || Date.parse(active.payload.expiresAt) > current))
        return { ok: false, error: "Lisensi lain masih aktif di perangkat ini" };
    }
    if (TRIAL_TYPES.has(parsed.payload.tipe) && state.trials[String(state.epoch)])
      return { ok: false, error: "Trial untuk epoch ini sudah dipakai. Ajukan Regenerate HWID untuk epoch baru." };

    state = {
      ...state,
      highWater: laterIso(state.highWater, new Date(current).toISOString()),
      active: {
        token: inputToken.trim(),
        licenseId: parsed.payload.licenseId,
        tipe: parsed.payload.tipe,
        issuedAt: parsed.payload.issuedAt,
        expiresAt: parsed.payload.expiresAt,
      },
      trials: TRIAL_TYPES.has(parsed.payload.tipe)
        ? { ...state.trials, [String(state.epoch)]: parsed.payload.licenseId }
        : state.trials,
      awaitingActivation: false,
    };
    // Satu salinan yang tersimpan sudah cukup: state dibaca gabungan, jadi
    // kegagalan satu lokasi tidak boleh membuat retry mustahil (tombstone
    // sudah tercatat di salinan yang berhasil).
    if (!persist(state).some(Boolean))
      return { ok: false, error: "Gagal menyimpan state lisensi. Periksa izin folder aplikasi." };

    cached = { ...statusFrom(state, hardwareId, "ok"), checkedAt: current };
    notify(cached);
    return { ok: true, status: cached };
  }

  // Hanya menaikkan epoch permintaan. Token untuk epoch baru tetap harus
  // diterbitkan dan disetujui owner di aplikasi generator Android.
  function requestRegeneration() {
    const status = checkLicense();
    if (status.valid) return { ok: false, error: "Lisensi masih aktif; regenerate hanya tersedia setelah berakhir" };
    if (/dimundurkan/.test(status.reason || ""))
      return { ok: false, error: "Waktu sistem tidak valid. Perbaiki jam sistem sebelum regenerate." };
    const rawHwid = hardwareIdProvider();
    if (!rawHwid) return { ok: false, error: "Gagal baca hardware ID" };
    const state = readMerged();
    if (!state.trials[String(state.epoch)])
      return { ok: false, error: "Regenerate hanya tersedia setelah trial pada epoch ini dipakai" };
    const next = { ...state, active: null, epoch: state.epoch + 1, awaitingActivation: true };
    if (!persist(next).some(Boolean)) return { ok: false, error: "Gagal menyimpan state lisensi" };
    cached = { ...statusFrom(next, compactHwid(rawHwid), "Belum diaktivasi"), checkedAt: now() };
    return { ok: true, hardwareId: cached.displayId };
  }

  function onChange(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  return {
    checkLicense,
    currentStatus,
    isLocked,
    activateLicense,
    requestRegeneration,
    onChange,
    getHardwareId,
    statePaths,
  };
}

/**
 * Bungkus ipcMain.handle sekali agar semua handler yang didaftarkan setelah
 * guard ini ikut terkunci saat lisensi tidak valid. Hanya channel allowlist
 * yang lolos supaya renderer tetap bisa menampilkan layar aktivasi.
 */
function installLicenseIpcGuard(ipcMain, isLocked, allowedChannels) {
  const allow = new Set(allowedChannels);
  const original = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = (channel, listener) => original(channel, (event, ...args) => {
    if (!allow.has(channel) && isLocked()) return { ok: false, error: "License tidak aktif", licenseLocked: true };
    return listener(event, ...args);
  });
}

module.exports = {
  getHardwareId,
  createLicenseService,
  installLicenseIpcGuard,
  parseToken,
  publicKeyObject,
  TOKEN_TYPES,
};
