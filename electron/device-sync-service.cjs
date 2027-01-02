const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

// ── Device sync service (IPC bridge) ────────────────────────────────────────
//
// Menyatukan `device-identity` (kredensial lokal) + `device-sync-client`
// (koneksi cloud) menjadi satu API IPC untuk renderer.
//
// PENTING: secret device TIDAK pernah dikirim mentah ke renderer kecuali
// diminta eksplisit lewat `device-credential` (alur pairing manual). Semua
// operasi jaringan berjalan di main process.

const DEFAULT_AUTO_SYNC_INTERVAL_MS = 5 * 60 * 1000; // 5 menit (PLAN: otomatis)
const DEFAULT_BACKEND_URL = "https://uopfinlwlvichryukvng.supabase.co/functions/v1";
const PAIRING_CODE_TTL_MS = 10 * 60 * 1000;
const POLL_WITH_CODE_MS = 5000;
const POLL_UNPAIRED_MS = 60 * 1000;

// Kode error server yang berarti perangkat ini tidak lagi terpasang. Dicocokkan
// per kode, bukan status HTTP: Supabase juga membalas 404 bila fungsinya belum
// di-deploy, dan itu tidak boleh memutus pairing.
const UNPAIRED_BY = {
  DEVICE_REVOKED: { reason: "revoked", message: "Perangkat dicabut dari Web-App" },
  STORE_INACTIVE: { reason: "store-inactive", message: "Cabang perangkat ini nonaktif di Web-App" },
  DEVICE_NOT_REGISTERED: { reason: null, message: "Perangkat belum dipasangkan" },
  DEVICE_NOT_PAIRED: { reason: null, message: "Perangkat belum dipasangkan" },
};
const CHECK_ERRORS = {
  TIMESTAMP_OUT_OF_RANGE: "Jam komputer tidak tepat. Setel ulang tanggal dan jam Windows.",
  RATE_LIMITED: "Terlalu sering dicek. Dicoba lagi sebentar lagi.",
  BAD_SIGNATURE: "Kredensial perangkat ditolak server. Regenerasi kredensial lalu pasangkan ulang.",
  DEVICE_CREDENTIAL_MISMATCH: "Kredensial perangkat ditolak server. Regenerasi kredensial lalu pasangkan ulang.",
};
const friendlyError = (error) => CHECK_ERRORS[error] || error || "Gagal menghubungi server";

/** URL backend yang sudah dirapikan, atau null bila tidak boleh dipakai. */
function parseBackendUrl(value) {
  let url;
  try { url = new URL(String(value).trim()); } catch { return null; }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) return null;
  if (url.username || url.password || url.search || url.hash) return null;
  return url.href.replace(/\/+$/, "");
}

function createDeviceSyncService({
  app,
  identity,
  client,
  configPath,
  fetchImpl,
  // Hook data transaksi (disuntik dari main.cjs → db.cjs). Semua opsional;
  // kalau tidak ada, fitur kirim data dinonaktifkan dengan aman.
  pendingCountProvider = () => 0,
  pendingListProvider = () => [],
  markSynced = () => ({ ok: true, updated: 0 }),
  // Notifikasi ke renderer (disuntik dari main.cjs; default no-op).
  notify = () => {},
  autoSyncIntervalMs = DEFAULT_AUTO_SYNC_INTERVAL_MS,
  stockSnapshotProvider = null,
  applyMenuRestockProvider = () => ({ ok: false, error: "Database belum siap" }),
  claimIngredientRestockProvider = () => ({ ok: false, error: "Database belum siap" }),
  completeIngredientRestockProvider = () => ({ ok: false, error: "Database belum siap" }),
  authorizeAttendanceManagement = () => false,
  // true selama shift PERBAIKAN-UJI COBA: data percobaan tidak boleh ke cloud.
  isPaused = () => false,
  stockSyncIntervalMs = 60 * 1000,
} = {}) {
  if (!identity) throw new Error("createDeviceSyncService: identity wajib diisi");

  const resolveConfigPath = () =>
    configPath ||
    (app && typeof app.getPath === "function"
      ? path.join(app.getPath("userData"), "device-sync.json")
      : path.join(require("os").tmpdir(), "device-sync.json"));

  function readConfig() {
    try {
      return JSON.parse(fs.readFileSync(resolveConfigPath(), "utf8")) || {};
    } catch {
      return {};
    }
  }

  function writeConfig(patch) {
    const next = { ...readConfig(), ...patch };
    const file = resolveConfigPath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2), "utf8");
    fs.renameSync(tmp, file);
    return next;
  }

  const stockStatePath = () => `${resolveConfigPath()}.stock-state.json`;
  function readStockState() {
    try { return JSON.parse(fs.readFileSync(stockStatePath(), "utf8")) || {}; }
    catch { return {}; }
  }
  function writeStockState(value) {
    const file = stockStatePath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(value), "utf8");
    fs.renameSync(`${file}.tmp`, file);
  }

  const savedConfig = readConfig();
  // `baseUrl` dari versi lama sengaja diabaikan: semua komputer kembali ke default.
  let customBaseUrl = parseBackendUrl(savedConfig.customBaseUrl || "") || "";
  let monitoring = savedConfig.monitoringEnabled;
  if (typeof monitoring !== "boolean") {
    // Sekali saat update: perangkat yang sudah terpasang tetap tersambung.
    monitoring = identity.isRegistered();
    writeConfig({ monitoringEnabled: monitoring });
  }

  // Client bisa disuntik (tes) atau dibangun lazy.
  let sync = client || null;
  sync?.setBaseUrl?.(getBaseUrl());

  function ensureClient() {
    if (sync) return sync;
    const { createDeviceSyncClient } = require("./device-sync-client.cjs");
    sync = createDeviceSyncClient({ identity, baseUrl: getBaseUrl(), fetchImpl });
    return sync;
  }

  function getBaseUrl() {
    return customBaseUrl || DEFAULT_BACKEND_URL;
  }

  // ── Status pairing: server yang menentukan, main process yang menyimpan ────
  // `epoch` naik tiap kredensial, URL, atau saklar berubah; balasan dari request
  // sebelum perubahan itu tidak boleh menyentuh status yang baru.
  let epoch = 0;
  let pairingCode = null; // { code, expiresAt, qrPayload, until }
  let unpairedReason = null; // "revoked" | "store-inactive" | null
  let checkError = null;
  let lastPairingEvent = "";

  const isLinked = () => monitoring && identity.isRegistered();

  function linkProblem() {
    if (!monitoring) return { ok: false, disconnected: true, error: "DEN POS Monitoring tidak aktif" };
    if (!identity.isRegistered()) return { ok: false, disconnected: true, error: "Perangkat belum dipasangkan" };
    return null;
  }

  function activeCode() {
    if (pairingCode && pairingCode.until <= Date.now()) pairingCode = null;
    if (!pairingCode) return null;
    const { code, expiresAt, qrPayload } = pairingCode;
    return { code, expiresAt, qrPayload };
  }

  function getPairingStatus() {
    const paired = isLinked();
    const pairing = activeCode();
    const status = !monitoring ? "off" : paired ? "paired" : pairing ? "waiting" : unpairedReason || "unpaired";
    return { monitoringEnabled: monitoring, status, storeName: (paired && readConfig().storeName) || null, checkError, pairing };
  }

  /** Samakan timer dengan status terbaru, lalu kabari renderer bila berubah. */
  function pairingChanged() {
    syncAutoSyncState();
    const payload = { ...getPairingStatus(), identity: identity.getPublicIdentity() };
    const key = JSON.stringify(payload);
    if (key === lastPairingEvent) return;
    lastPairingEvent = key;
    notify({ kind: "pairing-changed", ...payload });
  }

  function link({ storeId, storeName }) {
    const isNew = identity.getPublicIdentity().storeId !== storeId;
    if (isNew) {
      identity.markRegistered(storeId);
      // Cabang/server bisa berbeda dari kiriman stok terakhir.
      writeStockState({ ...readStockState(), forceFull: true });
    }
    if ((readConfig().storeName || null) !== (storeName || null)) writeConfig({ storeName: storeName || null });
    pairingCode = null;
    unpairedReason = null;
    checkError = null;
    pairingChanged();
  }

  function unlink(reason) {
    if (identity.isRegistered()) identity.clearRegistration();
    unpairedReason = reason;
    checkError = null;
    pairingChanged();
  }

  /** Semua request data lewat sini supaya pencabutan terdeteksi dari balasan apa pun. */
  async function request(run) {
    const started = epoch;
    const res = await run(ensureClient());
    const verdict = res?.ok ? null : UNPAIRED_BY[res?.error];
    if (!verdict) return res;
    if (started === epoch) unlink(verdict.reason);
    return { ...res, code: res.error, error: verdict.message, disconnected: true };
  }

  /**
   * Ganti server. Fitur tersembunyi (README, "Ganti URL backend"): khusus admin,
   * dan satu-satunya jalur yang boleh mengubah URL. Kosong = kembali ke default.
   */
  function setBaseUrl(url) {
    if (!authorizeAttendanceManagement()) return { ok: false, error: "Hanya admin yang dapat mengganti URL backend." };
    const text = typeof url === "string" ? url.trim() : "";
    const parsed = text ? parseBackendUrl(text) : DEFAULT_BACKEND_URL;
    if (!parsed) return { ok: false, error: "URL tidak valid. Pakai alamat https:// yang lengkap." };
    if (parsed !== getBaseUrl()) {
      epoch += 1;
      customBaseUrl = parsed === DEFAULT_BACKEND_URL ? "" : parsed;
      writeConfig({ customBaseUrl });
      sync?.setBaseUrl?.(parsed);
      pairingCode = null;
      unlink(null); // pairing milik server lama; server baru yang menentukan
    }
    return { ok: true, baseUrl: getBaseUrl() };
  }

  /** Satu saklar untuk semua koneksi cloud. Menyalakan = cek pairing lalu minta kode. */
  async function setMonitoring(enabled) {
    if (typeof enabled !== "boolean") return { ok: false, error: "Nilai Monitoring tidak valid" };
    if (!authorizeAttendanceManagement()) return { ok: false, error: "Hanya admin yang dapat mengatur DEN POS Monitoring." };
    epoch += 1;
    monitoring = enabled;
    writeConfig({ monitoringEnabled: enabled });
    pairingCode = null;
    unpairedReason = null;
    checkError = null;
    pairingChanged();
    if (!enabled) return getStatus();
    await checkPairing();
    if (isLinked() || checkError) return { ...getStatus(), error: checkError };
    const res = await register();
    return { ...getStatus(), error: res.ok ? null : res.error };
  }

  /**
   * Titik presensi toko, dipakai saat buka shift karena lokasi Windows hanya
   * seakurat Wi-Fi. `null` menghapus titik.
   */
  function setShopLocation(value) {
    if (!authorizeAttendanceManagement()) return { ok: false, error: "Hanya admin yang dapat menyimpan titik presensi." };
    if (value === null) { writeConfig({ shopLocation: null }); return { ok: true }; }
    const { storeId, locationId, latitude, longitude } = value || {};
    const idsOk = [storeId, locationId].every((id) => typeof id === "string" && id && id.length <= 64);
    const pointOk = [latitude, longitude].every(Number.isFinite) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
    if (!idsOk || !pointOk) return { ok: false, error: "Titik presensi tidak valid" };
    writeConfig({ shopLocation: { storeId, locationId, latitude, longitude } });
    return { ok: true };
  }

  /** Status lengkap untuk UI: identitas publik + URL + status pairing. */
  function getStatus() {
    return {
      ok: true,
      identity: identity.getPublicIdentity(),
      baseUrl: getBaseUrl(),
      isDefaultUrl: !customBaseUrl,
      ...getPairingStatus(),
      shopLocation: readConfig().shopLocation || null,
      pendingCount: getPendingCount(),
      kdsPendingCount: getKdsStatus().pendingCount,
      autoSync: isAutoSyncRunning(),
    };
  }

  /** Identitas aman untuk ditampilkan (tanpa secret). */
  function getIdentity() {
    return identity.getPublicIdentity();
  }

  /**
   * Kredensial untuk alur pairing manual. Mengembalikan secret karena user
   * memang butuh menyalin/memindainya — jangan pakai untuk polling rutin.
   */
  function getCredentialForPairing() {
    const cred = identity.getCredential();
    return { ok: true, deviceId: cred.deviceId, deviceSecret: cred.deviceSecret, deviceName: cred.deviceName };
  }

  /** Minta kode pairing. URL tidak bisa dititipkan lewat argumen. */
  async function register(opts = {}) {
    if (!monitoring) return linkProblem();
    const started = epoch;
    const res = await ensureClient().register({ deviceName: opts.deviceName || identity.getDeviceName() });
    if (started !== epoch) return { ok: false, error: "Pengaturan perangkat berubah. Minta kode lagi." };
    if (!res.ok) return { ...res, error: friendlyError(res.error) };
    if (!res.pairingCode) return { ok: false, error: "Server tidak mengirim kode pairing" };
    pairingCode = {
      code: res.pairingCode,
      expiresAt: res.expiresAt,
      qrPayload: res.qrPayload,
      until: Date.parse(res.expiresAt) || Date.now() + PAIRING_CODE_TTL_MS,
    };
    checkError = null;
    pairingChanged();
    return res;
  }

  let checkInFlight = null; // { epoch, promise }
  function checkPairing() {
    if (!monitoring) return Promise.resolve({ ...linkProblem(), ...getStatus(), ok: false });
    if (checkInFlight?.epoch === epoch) return checkInFlight.promise;
    const entry = { epoch };
    entry.promise = performCheck().finally(() => { if (checkInFlight === entry) checkInFlight = null; });
    checkInFlight = entry;
    return entry.promise;
  }

  async function performCheck() {
    const started = epoch;
    let res;
    try { res = await ensureClient().getStatus(); }
    catch (err) { res = { ok: false, offline: true, error: err?.message }; }
    if (started !== epoch) return { ...getStatus(), ok: false, error: "Pengaturan perangkat berubah" };

    const verdict = res.ok ? null : UNPAIRED_BY[res.error];
    if (res.ok && res.paired && res.storeId) {
      link(res);
      void flushKdsOutbox().catch(() => {});
    } else if (res.ok && res.raw?.paired === false) {
      unlink(null);
    } else if (verdict) {
      unlink(verdict.reason);
    } else {
      // Offline, jam salah, server bermasalah: status terakhir dipertahankan.
      checkError = res.ok ? "Balasan server tidak dikenali" : friendlyError(res.error);
      pairingChanged();
    }
    return { ...getStatus(), ok: res.ok || Boolean(verdict), paired: isLinked(), error: checkError };
  }

  let pairingTimer = null;
  function stopPairingPoll() {
    if (pairingTimer) clearTimeout(pairingTimer);
    pairingTimer = null;
  }
  // Selama belum terpasang, main process yang bertanya ke server, jadi pairing
  // dan pengaktifan ulang terbaca walau Pengaturan tertutup.
  function schedulePairingPoll() {
    stopPairingPoll();
    if (!monitoring || identity.isRegistered()) return;
    pairingTimer = setTimeout(() => { void checkPairing(); }, activeCode() ? POLL_WITH_CODE_MS : POLL_UNPAIRED_MS);
    pairingTimer.unref?.();
  }

  const pausedResult = () => ({ ok: false, paused: true, error: "Sync Cloud dihentikan selama shift PERBAIKAN–UJI COBA" });

  async function push(batch = {}) {
    if (isPaused()) return pausedResult();
    return linkProblem() || request((c) => c.push(batch));
  }

  function getKdsStatus() {
    const config = readConfig();
    const outbox = Array.isArray(config.kdsOutbox) ? config.kdsOutbox : [];
    const lastError = config.kdsLastError || null;
    return { pendingCount: outbox.length, error: lastError?.message || null, offline: Boolean(lastError?.offline) };
  }

  let kdsFlushInFlight = null;
  let kdsRetryTimer = null;
  let kdsRetryAttempt = 0;
  function scheduleKdsRetry() {
    if (kdsRetryTimer || !isLinked()) return;
    const delay = Math.min(15000 * (2 ** kdsRetryAttempt), 5 * 60 * 1000);
    kdsRetryAttempt += 1;
    kdsRetryTimer = setTimeout(() => {
      kdsRetryTimer = null;
      void flushKdsOutbox().catch(() => {});
    }, delay);
    kdsRetryTimer.unref?.();
  }
  function stopKdsRetry() {
    if (kdsRetryTimer) clearTimeout(kdsRetryTimer);
    kdsRetryTimer = null;
    kdsRetryAttempt = 0;
  }

  async function flushKdsOutbox() {
    if (kdsFlushInFlight) return kdsFlushInFlight;
    const work = (async () => {
      while (true) {
        // Dicek tiap tiket: pairing bisa dicabut di tengah pengiriman.
        if (!isLinked()) return { ok: false, ...getKdsStatus(), error: "Perangkat KDS belum dipasangkan" };
        const entry = (readConfig().kdsOutbox || [])[0];
        if (!entry) {
          stopKdsRetry();
          writeConfig({ kdsOutbox: [], kdsLastError: null });
          return { ok: true, pendingCount: 0 };
        }
        let result;
        try {
          result = await request((c) => (entry.type === "cancel" ? c.cancelKdsTickets(entry.sourceRef) : c.sendKdsTicket(entry.ticket)));
        } catch (err) {
          result = { ok: false, error: err?.message || "Gagal mengirim tiket KDS", offline: true };
        }
        if (!result?.ok) {
          const message = result?.error || "Gagal mengirim tiket KDS";
          writeConfig({ kdsLastError: { message, offline: Boolean(result?.offline), at: new Date().toISOString() } });
          const status = getKdsStatus();
          notify({ kind: "kds-sync", ...status });
          scheduleKdsRetry();
          return { ok: false, ...status, error: message };
        }
        const remaining = (readConfig().kdsOutbox || []).filter((queued) => queued.id !== entry.id);
        writeConfig({ kdsOutbox: remaining, kdsLastError: null });
      }
    })();
    kdsFlushInFlight = work;
    try { return await work; }
    finally { kdsFlushInFlight = null; }
  }

  async function kdsSend(tickets) {
    if (isPaused()) return { ...pausedResult(), ok: true, queued: 0 };
    // Tidak diantrekan: pesanan lama tidak boleh muncul di dapur saat dinyalakan lagi.
    if (!monitoring) return { ok: true, queued: 0, disabled: true };
    const rows = Array.isArray(tickets) ? tickets.slice(0, 100) : [];
    if (!rows.length || rows.some((ticket) => !ticket?.client_ticket_id || JSON.stringify(ticket).length > 100000)) {
      return { ok: false, ...getKdsStatus(), error: "Ticket KDS tidak valid" };
    }
    const config = readConfig();
    const outbox = Array.isArray(config.kdsOutbox) ? config.kdsOutbox : [];
    const known = new Set(outbox.filter((entry) => entry.type === "ticket").map((entry) => entry.ticket?.client_ticket_id));
    const additions = rows.filter((ticket) => !known.has(ticket.client_ticket_id)).map((ticket) => ({
      id: `ticket:${ticket.client_ticket_id}`,
      type: "ticket",
      ticket,
      createdAt: new Date().toISOString(),
    }));
    if (outbox.length + additions.length > 2000) return { ok: false, ...getKdsStatus(), error: "Antrean KDS penuh; sambungkan internet sebelum menambah tiket." };
    writeConfig({ kdsOutbox: [...outbox, ...additions] });
    if (isLinked()) void flushKdsOutbox().catch(() => {});
    const status = getKdsStatus();
    notify({ kind: "kds-sync", ...status });
    return { ok: true, queued: additions.length, ...status };
  }

  async function kdsCancel(sourceRef) {
    if (isPaused()) return { ...pausedResult(), ok: true, queued: 0 };
    // Tidak diantrekan: pesanan lama tidak boleh muncul di dapur saat dinyalakan lagi.
    if (!monitoring) return { ok: true, queued: 0, disabled: true };
    const ref = String(sourceRef || "").trim();
    if (!ref || ref.length > 240) return { ok: false, ...getKdsStatus(), error: "Referensi pesanan tidak valid" };
    const config = readConfig();
    const outbox = Array.isArray(config.kdsOutbox) ? config.kdsOutbox : [];
    const entry = { id: `cancel:${crypto.randomUUID()}`, type: "cancel", sourceRef: ref, createdAt: new Date().toISOString() };
    if (outbox.length >= 2000) return { ok: false, ...getKdsStatus(), error: "Antrean KDS penuh; sambungkan internet sebelum membatalkan pesanan." };
    writeConfig({ kdsOutbox: [...outbox, entry] });
    if (isLinked()) void flushKdsOutbox().catch(() => {});
    const status = getKdsStatus();
    notify({ kind: "kds-sync", ...status });
    return { ok: true, queued: 1, ...status };
  }

  function rotateCredential() {
    // WAJIB dipasangkan ulang setelah rotate (deviceId berubah).
    const id = identity.rotate();
    epoch += 1;
    pairingCode = null;
    unlink(null);
    return { ok: true, identity: identity.getPublicIdentity(), deviceId: id.deviceId };
  }

  function setDeviceName(name) {
    identity.setName(name);
    return { ok: true, identity: identity.getPublicIdentity() };
  }

  // ── Data transaksi (unsynced) ─────────────────────────────────────────────
  function getPendingCount() {
    try { return Number(pendingCountProvider()) || 0; } catch { return 0; }
  }

  /**
   * Kirim satu batch transaksi yang belum tersinkron, lalu tandai terkirim.
   * Dipakai manual ("Kirim Sekarang") maupun oleh timer 5 menit.
   * Return: { ok, sent, accepted, duplicates, error?, offline? }
   */
  async function pushTransactions() {
    const problem = linkProblem();
    if (problem) return problem;
    const rows = pendingListProvider() || [];
    if (!rows.length) return { ok: true, sent: 0, accepted: 0, duplicates: 0 };

    const res = await push({ kind: "transactions", rows });
    if (!res.ok) return { ...res, sent: 0, accepted: 0, duplicates: 0 };

    // Tandai terkirim hanya jika backend menerima (accepted > 0 atau sukses).
    // Duplikat (sudah ada di backend) tetap ditandai agar tidak dikirim ulang.
    // Kecuali revisi (void dsb.) ke server lama: server itu mengabaikan duplikat,
    // jadi revisinya tetap antre sampai server membalas `revisions: true`.
    const serverTakesRevisions = res.raw?.revisions === true;
    const delivered = rows.filter((r) => r.id !== undefined && r.id !== null && (serverTakesRevisions || !r.payload?.syncRev));
    const held = rows.length - delivered.length;
    const ids = delivered.map((r) => r.id);
    // Satu nomor bisa muncul dua kali: penjualan baru dan hapus yang lama.
    const revisions = {};
    for (const r of delivered) (revisions[r.id] ||= []).push(r.payload?.syncRev || null);
    const mark = markSynced(ids, new Date().toISOString(), revisions);
    return {
      ok: true,
      sent: rows.length - held,
      held,
      accepted: res.accepted ?? rows.length,
      duplicates: res.raw?.duplicates ?? 0,
      marked: mark?.updated ?? ids.length,
    };
  }

  let stockTimer = null;
  let stockExchangeInFlight = null;

  async function exchangeStock(options = {}) {
    if (isPaused()) return pausedResult();
    const problem = linkProblem();
    if (problem) return problem;
    if (stockExchangeInFlight) {
      if (options.claim?.length || readConfig().stockAcks?.length) {
        await stockExchangeInFlight;
        return exchangeStock(options);
      }
      return { ok: true, skipped: true };
    }
    stockExchangeInFlight = performStockExchange(options);
    try { return await stockExchangeInFlight; }
    finally { stockExchangeInFlight = null; }
  }

  /** Kirim stok sekarang juga (mis. saklar Resep & Bahan Baku berubah). */
  async function syncStockNow() {
    if (stockExchangeInFlight) await stockExchangeInFlight;
    return exchangeStock();
  }

  async function performStockExchange({ claim = [] } = {}) {
    try {
      const snapshot = typeof stockSnapshotProvider === "function" ? await stockSnapshotProvider() || {} : {};
      const allRows = Array.isArray(snapshot.rows) ? snapshot.rows : [];
      const previous = readStockState();
      const current = Object.fromEntries(allRows.map((row) => [`${row.type}:${row.id}`, row]));
      const full = previous.forceFull || !previous.rows;
      const rows = full ? allRows : allRows.filter((row) => JSON.stringify(previous.rows[`${row.type}:${row.id}`]) !== JSON.stringify(row));
      const deletedIds = !previous.rows ? [] : Object.keys(previous.rows).filter((key) => !current[key]).map((key) => {
        const split = key.indexOf(":");
        return { type: key.slice(0, split), id: key.slice(split + 1) };
      });
      const pendingAcks = readConfig().stockAcks || [];
      const result = await request((c) => c.stockExchange({
        mode: full ? "full" : "delta",
        features: snapshot.features || {},
        rows,
        deletedIds,
        ack: pendingAcks,
        claim,
      }));
      if (!result.ok) return result;

      const acked = new Set(pendingAcks.map((ack) => ack.eventId));
      writeConfig({ stockAcks: (readConfig().stockAcks || []).filter((ack) => !acked.has(ack.eventId)) });
      writeStockState({ rows: current, forceFull: result.needFull === true });
      const events = Array.isArray(result.pending) ? result.pending : [];
      if (events.length) notify({ kind: "restock-incoming", events });
      return { ok: true, needFull: result.needFull === true, pending: events, claimedEventIds: result.claimedEventIds || [] };
    } catch (err) {
      return { ok: false, error: err?.message || "Sinkronisasi stok gagal", offline: true };
    }
  }

  async function attendanceExchange(payload = {}) {
    if (isPaused()) return pausedResult();
    const problem = linkProblem();
    if (problem) return problem;
    if (["members-list", "member-add", "member-role", "member-revoke", "attendance-radius-set"].includes(payload.action) && !authorizeAttendanceManagement()) {
      return { ok: false, error: "Hanya admin DEN POS yang dapat mengelola pengguna web-app." };
    }
    try { return await request((c) => c.attendanceExchange(payload)); }
    catch (err) { return { ok: false, error: err?.message || "Sinkronisasi presensi gagal", offline: true }; }
  }

  function queueRestockAck(ack) {
    if (!ack?.eventId || !["applied", "rejected"].includes(ack.status)) return { ok: false, error: "Ack tidak valid" };
    const existing = readConfig().stockAcks || [];
    writeConfig({ stockAcks: [...existing.filter((item) => item.eventId !== ack.eventId), ack] });
    return exchangeStock();
  }

  async function claimRestock(eventId) {
    if (!eventId) return { ok: false, error: "Event tidak valid" };
    const result = await exchangeStock({ claim: [String(eventId)] });
    if (!result.ok) return result;
    const claimed = (result.claimedEventIds || []).includes(String(eventId));
    return { ok: true, claimed };
  }

  // ── Auto-sync tiap 5 menit (hanya jika sudah dipasangkan) ─────────────────
  // Tidak ada timer yang jalan saat belum paired → hemat & tidak spam notifikasi.
  let autoTimer = null;

  function maybeStartAutoSync() {
    if (autoTimer || !autoSyncIntervalMs || autoSyncIntervalMs <= 0) return false;
    if (!isLinked()) return false;
    autoTimer = setInterval(async () => {
      // Re-cek kondisi tiap tick: pairing bisa dicabut kapan saja.
      if (!isLinked()) { stopAutoSync(); return; }
      await flushKdsOutbox();
      if (isPaused()) return;
      if (getPendingCount() <= 0) return; // tidak ada yang perlu dikirim

      const res = await pushTransactions();
      if (!res.ok) {
        // Peringatan setiap gagal kirim (PLAN: "warning every time it failed").
        notify({
          kind: "sync-failed",
          title: "Sinkronisasi cloud gagal",
          message: res.error || "Gagal mengirim data ke cloud",
          detail: res.offline ? "Tidak ada koneksi ke server." : "",
          at: new Date().toISOString(),
        });
      } else if (res.sent > 0) {
        notify({ kind: "sync-ok", message: `${res.sent} transaksi terkirim`, at: new Date().toISOString() });
      }
    }, autoSyncIntervalMs);
    if (typeof autoTimer.unref === "function") autoTimer.unref?.();
    return true;
  }

  function stopAutoSync() {
    if (autoTimer) { clearInterval(autoTimer); autoTimer = null; }
    stopKdsRetry();
    stopPairingPoll();
  }

  function maybeStartStockSync() {
    if (typeof stockSnapshotProvider !== "function") return false;
    if (stockTimer || !stockSyncIntervalMs || stockSyncIntervalMs <= 0) return false;
    if (!isLinked()) return false;
    stockTimer = setInterval(async () => {
      if (!isLinked()) { stopStockSync(); return; }
      if (isPaused()) return;
      try {
        const result = await exchangeStock();
        if (!result.ok) notify({ kind: "stock-sync-failed", message: result.error || "Sinkronisasi stok gagal" });
      } catch (err) {
        notify({ kind: "stock-sync-failed", message: err?.message || "Sinkronisasi stok gagal" });
      }
    }, stockSyncIntervalMs);
    stockTimer.unref?.();
    exchangeStock().then((result) => {
      if (!result.ok && !result.paused) notify({ kind: "stock-sync-failed", message: result.error || "Sinkronisasi stok gagal" });
    }).catch((err) => notify({ kind: "stock-sync-failed", message: err?.message || "Sinkronisasi stok gagal" }));
    return true;
  }

  function stopStockSync() {
    if (stockTimer) { clearInterval(stockTimer); stockTimer = null; }
  }

  /** Dipanggil service saat status pairing berubah (paired → start, else stop). */
  function syncAutoSyncState() {
    if (isLinked()) { stopPairingPoll(); maybeStartAutoSync(); maybeStartStockSync(); }
    else { stopAutoSync(); stopStockSync(); schedulePairingPoll(); }
    return isAutoSyncRunning();
  }

  function isAutoSyncRunning() {
    return Boolean(autoTimer);
  }

  /**
   * Daftarkan semua handler IPC. Channel sengaja diberi prefix `device-`.
   * Return objek untuk keperluan tes / shutdown.
   */
  function registerHandlers(ipcMain) {
    if (!ipcMain || typeof ipcMain.handle !== "function") {
      throw new Error("registerHandlers: ipcMain tidak valid");
    }
    ipcMain.handle("device-identity", () => getIdentity());
    ipcMain.handle("device-status", () => getStatus());
    ipcMain.handle("device-set-base-url", async (_e, url) => {
      const res = setBaseUrl(url);
      if (!res.ok) return res;
      await checkPairing();
      return getStatus();
    });
    ipcMain.handle("device-set-monitoring", (_e, enabled) => setMonitoring(enabled));
    ipcMain.handle("device-set-shop-location", (_e, value) => setShopLocation(value));
    ipcMain.handle("device-register", (_e, opts) => register({ deviceName: opts?.deviceName }));
    ipcMain.handle("device-check-pairing", () => checkPairing());
    ipcMain.handle("device-push-sync", (_e, batch) => push(batch || {}));
    ipcMain.handle("device-push-transactions", () => pushTransactions());
    ipcMain.handle("device-stock-exchange", () => exchangeStock());
    ipcMain.handle("device-attendance-exchange", (_e, payload) => attendanceExchange(payload || {}));
    ipcMain.handle("device-restock-ack", (_e, ack) => queueRestockAck(ack));
    ipcMain.handle("device-claim-restock", (_e, eventId) => claimRestock(eventId));
    ipcMain.handle("device-apply-menu-restock", (_e, event) => applyMenuRestockProvider(event));
    ipcMain.handle("device-claim-ingredient-restock", (_e, event) => claimIngredientRestockProvider(event));
    ipcMain.handle("device-complete-ingredient-restock", (_e, eventId) => completeIngredientRestockProvider(eventId));
    ipcMain.handle("device-pending-count", () => getPendingCount());
    ipcMain.handle("kds-send", (_e, tickets) => kdsSend(tickets));
    ipcMain.handle("kds-cancel", (_e, sourceRef) => kdsCancel(sourceRef));
    ipcMain.handle("kds-status", () => getKdsStatus());
    ipcMain.handle("kds-retry", () => flushKdsOutbox());
    ipcMain.handle("device-credential", () => getCredentialForPairing());
    ipcMain.handle("device-rotate-credential", () => rotateCredential());
    ipcMain.handle("device-set-name", (_e, name) => setDeviceName(name));
    syncAutoSyncState();
    return { getStatus, getIdentity, register, checkPairing, push, pushTransactions, exchangeStock, attendanceExchange, kdsSend, kdsCancel, getKdsStatus, flushKdsOutbox, startAutoSync: maybeStartAutoSync, stopAutoSync, stopStockSync };
  }

  return {
    getStatus,
    getIdentity,
    getCredentialForPairing,
    getBaseUrl,
    setBaseUrl,
    setMonitoring,
    setShopLocation,
    register,
    checkPairing,
    push,
    pushTransactions,
    exchangeStock,
    syncStockNow,
    attendanceExchange,
    queueRestockAck,
    claimRestock,
    applyMenuRestock: applyMenuRestockProvider,
    claimIngredientRestock: claimIngredientRestockProvider,
    completeIngredientRestock: completeIngredientRestockProvider,
    getPendingCount,
    kdsSend,
    kdsCancel,
    getKdsStatus,
    flushKdsOutbox,
    rotateCredential,
    setDeviceName,
    maybeStartAutoSync,
    stopAutoSync,
    maybeStartStockSync,
    stopStockSync,
    syncAutoSyncState,
    isAutoSyncRunning,
    registerHandlers,
  };
}

module.exports = { createDeviceSyncService, DEFAULT_BACKEND_URL };
