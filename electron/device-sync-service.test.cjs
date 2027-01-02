import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { createRequire } from "module";
import fs from "fs";
import os from "os";
import path from "path";

const require = createRequire(import.meta.url);
const { createDeviceIdentity } = require("./device-identity.cjs");
const { createDeviceSyncService, DEFAULT_BACKEND_URL } = require("./device-sync-service.cjs");
const { createDeviceSyncClient } = require("./device-sync-client.cjs");

// ---------------------------------------------------------------------------
// Device sync service — menyatukan identity + client + IPC. Client disuntik
// dengan fetch palsu supaya tes tidak menyentuh jaringan.
// ---------------------------------------------------------------------------

function makeFetch(responder) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    const { status = 200, body = {} } = (typeof responder === "function" ? responder(url, init) : responder) || {};
    return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(body) };
  };
  fn.calls = calls;
  return fn;
}

let dir;
let identity;
let fetchImpl;
let svc;

function build(responder, extra = {}) {
  fetchImpl = makeFetch(responder);
  identity = createDeviceIdentity({ secretPath: path.join(dir, ".pos_device") });
  const client = createDeviceSyncClient({ identity, fetchImpl });
  // Kebanyakan tes di sini memakai perangkat yang Monitoring-nya sudah aktif.
  const { monitoringEnabled = true, config = {}, ...rest } = extra;
  saveConfig({ ...readSaved(), ...(monitoringEnabled === null ? {} : { monitoringEnabled }), ...config });
  svc = createDeviceSyncService({ identity, client, configPath: configFile(), authorizeAttendanceManagement: () => true, ...rest });
}

const configFile = () => path.join(dir, "device-sync.json");
const saveConfig = (value) => fs.writeFileSync(configFile(), JSON.stringify(value));
function readSaved() {
  try { return JSON.parse(fs.readFileSync(configFile(), "utf8")); } catch { return {}; }
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "pos-device-svc-"));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("device-sync-service: status & konfigurasi", () => {
  it("getStatus mengembalikan identitas publik tanpa secret", () => {
    build({});
    const s = svc.getStatus();
    expect(s.ok).toBe(true);
    expect(s.identity.deviceId).toMatch(/^dev_/);
    expect(s.identity).not.toHaveProperty("deviceSecret");
  });

  it("setBaseUrl menormalkan, persist ke file, & memengaruhi client", () => {
    build({});
    svc.setBaseUrl("https://cloud.denpos.id/");
    expect(svc.getBaseUrl()).toBe("https://cloud.denpos.id");
    expect(readSaved().customBaseUrl).toBe("https://cloud.denpos.id");
    expect(svc.getStatus()).toMatchObject({ baseUrl: "https://cloud.denpos.id", isDefaultUrl: false });
  });

  it("baseUrl tersimpan dimuat ulang oleh instance baru", () => {
    build({});
    svc.setBaseUrl("https://cloud.denpos.id");
    const reopened = createDeviceSyncService({
      identity,
      client: createDeviceSyncClient({ identity, fetchImpl }),
      configPath: path.join(dir, "device-sync.json"),
    });
    expect(reopened.getBaseUrl()).toBe("https://cloud.denpos.id");
  });

  it("getCredentialForPairing mengembalikan secret untuk alur pairing manual", () => {
    build({});
    const c = svc.getCredentialForPairing();
    expect(c.ok).toBe(true);
    expect(c.deviceSecret).toBe(identity.getSecret());
  });
});

describe("device-sync-service: register & pairing", () => {
  it("register saat Monitoring mati -> error tanpa request", async () => {
    build({}, { monitoringEnabled: false });
    const res = await svc.register();
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/Monitoring/i);
    expect(fetchImpl.calls).toHaveLength(0);
  });

  it("register sukses mengembalikan pairing code", async () => {
    build({ body: { deviceId: "dev_x", pairing_code: "XY99", expires_at: new Date(Date.now() + 600000).toISOString() } });
    svc.setBaseUrl("https://cloud.denpos.id");
    const res = await svc.register();
    expect(res.ok).toBe(true);
    expect(res.pairingCode).toBe("XY99");
  });

  it("checkPairing paired=true menandai identitas terdaftar", async () => {
    build({ body: { paired: true, store_id: "store_7", store_name: "Toko A" } });
    svc.setBaseUrl("https://cloud.denpos.id");
    const res = await svc.checkPairing();
    expect(res.paired).toBe(true);
    expect(res.identity.registered).toBe(true);
    expect(res.identity.storeId).toBe("store_7");
  });

  it("checkPairing paired=false mencabut status terdaftar (revoke dari web)", async () => {
    build({ body: { paired: true, store_id: "store_7" } });
    svc.setBaseUrl("https://cloud.denpos.id");
    await svc.checkPairing();
    expect(identity.isRegistered()).toBe(true);

    build({ body: { paired: false } });
    svc.setBaseUrl("https://cloud.denpos.id");
    const res = await svc.checkPairing();
    expect(res.paired).toBe(false);
    expect(identity.isRegistered()).toBe(false);
  });
});

describe("device-sync-service: push", () => {
  it("push tanpa pairing -> ditolak", async () => {
    build({ body: {} });
    svc.setBaseUrl("https://cloud.denpos.id");
    const res = await svc.push({ rows: [{ id: 1 }] });
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/belum dipasangkan/i);
  });

  it("push setelah pairing diteruskan ke client", async () => {
    build({ body: { accepted: 1 } });
    svc.setBaseUrl("https://cloud.denpos.id");
    identity.markRegistered("store_1");
    const res = await svc.push({ rows: [{ id: 1 }] });
    expect(res.ok).toBe(true);
    expect(res.accepted).toBe(1);
  });
});

describe("device-sync-service: KDS outbox", () => {
  it("persists offline tickets, deduplicates retries, then drains after reconnect", async () => {
    let attempt = 0;
    build(() => (++attempt === 1
      ? { status: 503, body: { error: "TEMPORARY_OUTAGE" } }
      : { body: { ok: true } }), { autoSyncIntervalMs: 0, stockSyncIntervalMs: 0 });
    svc.setBaseUrl("https://cloud.denpos.id/functions/v1");
    const ticket = { client_ticket_id: "dev:bill:1:station:order", source_ref: "bill-1" };

    const queued = await svc.kdsSend([ticket]);
    expect(queued).toMatchObject({ ok: true, pendingCount: 1 });
    expect(await svc.kdsSend([ticket])).toMatchObject({ ok: true, queued: 0, pendingCount: 1 });
    expect(JSON.parse(fs.readFileSync(path.join(dir, "device-sync.json"), "utf8")).kdsOutbox).toHaveLength(1);

    identity.markRegistered("store_1");
    expect(await svc.flushKdsOutbox()).toMatchObject({ ok: false, pendingCount: 1 });
    const retried = await svc.flushKdsOutbox();
    expect(retried).toMatchObject({ ok: true, pendingCount: 0 });
    expect(JSON.parse(fs.readFileSync(path.join(dir, "device-sync.json"), "utf8")).kdsOutbox).toEqual([]);
    expect(fetchImpl.calls).toHaveLength(2);
  });

  it("queues cancellation commands while offline", async () => {
    build({}, { autoSyncIntervalMs: 0, stockSyncIntervalMs: 0 });
    const res = await svc.kdsCancel("bill-22");
    expect(res).toMatchObject({ ok: true, pendingCount: 1 });
    expect(JSON.parse(fs.readFileSync(path.join(dir, "device-sync.json"), "utf8")).kdsOutbox[0]).toMatchObject({ type: "cancel", sourceRef: "bill-22" });
  });

  it("returns after durable enqueue without waiting for the cloud request", async () => {
    let finishRequest;
    build({}, {
      autoSyncIntervalMs: 0,
      stockSyncIntervalMs: 0,
      client: {
        sendKdsTicket: () => new Promise((resolve) => { finishRequest = resolve; }),
        cancelKdsTickets: async () => ({ ok: true }),
      },
    });
    svc.setBaseUrl("https://cloud.denpos.id/functions/v1");
    identity.markRegistered("store_1");

    const queued = await svc.kdsSend([{ client_ticket_id: "ticket-nonblocking" }]);
    expect(queued).toMatchObject({ ok: true, pendingCount: 1 });
    expect(finishRequest).toBeTypeOf("function");
    finishRequest({ ok: true });
    await svc.flushKdsOutbox();
    expect(svc.getKdsStatus().pendingCount).toBe(0);
  });
});

describe("device-sync-service: stock exchange", () => {
  it("mengirim full pertama, hanya delta berikutnya, dan membersihkan ack setelah sukses", async () => {
    let rows = [{ id: "m1", type: "menu", name: "Kopi", stock: 4 }];
    build({ body: { needFull: false, pending: [] } }, {
      autoSyncIntervalMs: 0,
      stockSyncIntervalMs: 0,
      stockSnapshotProvider: () => ({ rows, features: { ingredientsEnabled: false } }),
    });
    svc.setBaseUrl("https://cloud.denpos.id");
    identity.markRegistered("store_1");

    expect((await svc.exchangeStock()).ok).toBe(true);
    expect(JSON.parse(fetchImpl.calls[0].init.body)).toMatchObject({ mode: "full", rows });

    rows = [{ ...rows[0], stock: 5 }];
    expect((await svc.exchangeStock()).ok).toBe(true);
    expect(JSON.parse(fetchImpl.calls[1].init.body)).toMatchObject({ mode: "delta", rows });

    expect((await svc.queueRestockAck({ eventId: "evt-1", status: "applied", stockAfter: 6 })).ok).toBe(true);
    const config = JSON.parse(fs.readFileSync(path.join(dir, "device-sync.json"), "utf8"));
    expect(JSON.parse(fetchImpl.calls[2].init.body).ack).toEqual([{ eventId: "evt-1", status: "applied", stockAfter: 6 }]);
    expect(config.stockAcks).toEqual([]);
  });

  it("mengembalikan hasil cloud claim untuk satu event sebelum POS menerapkan restock", async () => {
    build((_url, init) => ({ body: { pending: [], claimedEventIds: JSON.parse(init.body).claim } }), {
      autoSyncIntervalMs: 0,
      stockSyncIntervalMs: 0,
      stockSnapshotProvider: () => ({ rows: [], features: {} }),
    });
    svc.setBaseUrl("https://cloud.denpos.id");
    identity.markRegistered("store_1");

    await expect(svc.claimRestock("evt-claim")).resolves.toEqual({ ok: true, claimed: true });
    expect(JSON.parse(fetchImpl.calls[0].init.body).claim).toEqual(["evt-claim"]);
  });

  it("mengirim item menu dan bahan baku dalam snapshot yang sama saat fitur bahan aktif", async () => {
    const rows = [
      { id: "m1", type: "menu", name: "Kopi", stock: 4, unit: "pcs" },
      { id: "b1", type: "ingredient", name: "Beras", stock: 1200, unit: "gram" },
    ];
    build({ body: { needFull: false, pending: [] } }, {
      autoSyncIntervalMs: 0,
      stockSyncIntervalMs: 0,
      stockSnapshotProvider: () => ({ rows, features: { ingredientsEnabled: true } }),
    });
    svc.setBaseUrl("https://cloud.denpos.id");
    identity.markRegistered("store_1");

    expect((await svc.exchangeStock()).ok).toBe(true);
    const sent = JSON.parse(fetchImpl.calls[0].init.body);
    expect(sent.features.ingredientsEnabled).toBe(true);
    expect(sent.rows.map((row) => row.type)).toEqual(["menu", "ingredient"]);
    expect(sent.rows[1]).toMatchObject({ id: "b1", name: "Beras", stock: 1200, unit: "gram" });
  });
});

describe("device-sync-service: kelola anggota web-app", () => {
  it.each(["members-list", "member-add", "member-role", "member-revoke"])("%s ditolak untuk non-admin tanpa menghubungi server", async (action) => {
    build({ body: { ok: true } }, { authorizeAttendanceManagement: () => false });
    svc.setBaseUrl("https://cloud.denpos.id");
    identity.markRegistered("store_1");

    const res = await svc.attendanceExchange({ action });
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/Hanya admin/);
    expect(fetchImpl.calls).toHaveLength(0);
  });

  it("admin mengirim email dan role lewat member-add", async () => {
    build({ body: { ok: true } }, { authorizeAttendanceManagement: () => true });
    svc.setBaseUrl("https://cloud.denpos.id");
    identity.markRegistered("store_1");

    const payload = { action: "member-add", email: "budi@example.com", role: "bar" };
    expect((await svc.attendanceExchange(payload)).ok).toBe(true);
    expect(fetchImpl.calls[0].url).toBe("https://cloud.denpos.id/attendance-exchange");
    expect(JSON.parse(fetchImpl.calls[0].init.body)).toEqual(payload);
  });
});

describe("device-sync-service: rotate & nama", () => {
  it("rotateCredential mengubah deviceId dan menghapus pairing", () => {
    build({});
    identity.markRegistered("store_1");
    const before = svc.getIdentity().deviceId;
    const res = svc.rotateCredential();
    expect(res.ok).toBe(true);
    expect(svc.getIdentity().deviceId).not.toBe(before);
    expect(svc.getIdentity().registered).toBe(false);
  });

  it("setDeviceName memperbarui identitas publik", () => {
    build({});
    svc.setDeviceName("Kasir Lantai 2");
    expect(svc.getIdentity().deviceName).toBe("Kasir Lantai 2");
  });
});

describe("device-sync-service: IPC handlers", () => {
  it("mendaftarkan seluruh channel device-*", () => {
    build({});
    const registered = new Map();
    const ipcMain = { handle: (ch, fn) => registered.set(ch, fn) };
    svc.registerHandlers(ipcMain);
    for (const ch of [
      "device-identity",
      "device-status",
      "device-set-base-url",
      "device-set-monitoring",
      "device-register",
      "device-check-pairing",
      "device-push-sync",
      "device-push-transactions",
      "device-pending-count",
      "kds-send",
      "kds-cancel",
      "kds-status",
      "kds-retry",
      "device-credential",
      "device-rotate-credential",
      "device-set-name",
    ]) {
      expect(registered.has(ch), `channel ${ch} terdaftar`).toBe(true);
    }
  });

  it("ipcMain tidak valid -> throw", () => {
    build({});
    expect(() => svc.registerHandlers(null)).toThrow();
  });

  it("handler device-status mengembalikan identitas publik", () => {
    build({});
    const registered = new Map();
    svc.registerHandlers({ handle: (ch, fn) => registered.set(ch, fn) });
    const out = registered.get("device-status")();
    expect(out.identity.deviceId).toMatch(/^dev_/);
    expect(out.identity).not.toHaveProperty("deviceSecret");
  });
});

describe("device-sync-service: kirim transaksi (pending)", () => {
  function withPending(rows, extra = {}) {
    const marked = [];
    build({ body: { accepted: rows.length } }, {
      pendingCountProvider: () => rows.length,
      pendingListProvider: () => rows,
      markSynced: (ids, at) => { marked.push({ ids, at }); return { ok: true, updated: ids.length }; },
      ...extra,
    });
    return marked;
  }

  it("getStatus menyertakan pendingCount", () => {
    withPending([{ id: "a" }, { id: "b" }]);
    expect(svc.getStatus().pendingCount).toBe(2);
  });

  it("pushTransactions tanpa pairing -> ditolak", async () => {
    withPending([{ id: "a" }]);
    svc.setBaseUrl("https://cloud.denpos.id");
    const res = await svc.pushTransactions();
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/belum dipasangkan/i);
  });

  it("pushTransactions tanpa data -> sukses tanpa fetch", async () => {
    withPending([]);
    svc.setBaseUrl("https://cloud.denpos.id");
    identity.markRegistered("store_1");
    const res = await svc.pushTransactions();
    expect(res).toMatchObject({ ok: true, sent: 0 });
    expect(fetchImpl.calls.length).toBe(0);
  });

  it("pushTransactions mengirim & menandai terkirim", async () => {
    const marked = withPending([{ id: "t1" }, { id: "t2" }]);
    svc.setBaseUrl("https://cloud.denpos.id");
    identity.markRegistered("store_1");
    const res = await svc.pushTransactions();
    expect(res).toMatchObject({ ok: true, sent: 2 });
    expect(marked.length).toBe(1);
    expect(marked[0].ids).toEqual(["t1", "t2"]);
    expect(marked[0].at).toBeTruthy();
  });

  it("gagal kirim -> TIDAK menandai terkirim", async () => {
    const marked = withPending([{ id: "t1" }]);
    // ganti fetch jadi gagal
    fetchImpl = null;
    svc.setBaseUrl("https://cloud.denpos.id");
    identity.markRegistered("store_1");
    // client sudah dibuat dengan fetchImpl lama; buat ulang service dengan fetch gagal
    build(() => ({ status: 500, body: { error: "SERVER_ERROR" } }), {
      pendingCountProvider: () => 1,
      pendingListProvider: () => [{ id: "t1" }],
      markSynced: (ids) => { marked.push({ ids }); return { ok: true, updated: ids.length }; },
    });
    svc.setBaseUrl("https://cloud.denpos.id");
    identity.markRegistered("store_1");
    const res = await svc.pushTransactions();
    expect(res.ok).toBe(false);
    expect(marked.length).toBe(0);
  });
});

describe("device-sync-service: auto-sync 5 menit", () => {
  it("tidak jalan saat belum paired", () => {
    build({}, { autoSyncIntervalMs: 60_000 });
    expect(svc.isAutoSyncRunning()).toBe(false);
    svc.syncAutoSyncState();
    expect(svc.isAutoSyncRunning()).toBe(false);
    svc.stopAutoSync();
  });

  it("mulai saat paired + URL diatur", () => {
    build({}, { autoSyncIntervalMs: 60_000, pendingCountProvider: () => 0 });
    svc.setBaseUrl("https://cloud.denpos.id");
    identity.markRegistered("store_1");
    svc.syncAutoSyncState();
    expect(svc.isAutoSyncRunning()).toBe(true);
    svc.stopAutoSync();
    expect(svc.isAutoSyncRunning()).toBe(false);
  });

  it("berhenti saat pairing dicabut", () => {
    build({}, { autoSyncIntervalMs: 60_000 });
    svc.setBaseUrl("https://cloud.denpos.id");
    identity.markRegistered("store_1");
    svc.syncAutoSyncState();
    expect(svc.isAutoSyncRunning()).toBe(true);
    identity.clearRegistration();
    svc.syncAutoSyncState();
    expect(svc.isAutoSyncRunning()).toBe(false);
  });

  it("autoSyncIntervalMs=0 menonaktifkan timer (untuk tes)", () => {
    build({}, { autoSyncIntervalMs: 0 });
    svc.setBaseUrl("https://cloud.denpos.id");
    identity.markRegistered("store_1");
    svc.syncAutoSyncState();
    expect(svc.isAutoSyncRunning()).toBe(false);
  });
});

describe("device-sync-service: auto-sync tick (fake timers)", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("tiap 5 menit mengirim transaksi tertunda & menandainya", async () => {
    const marked = [];
    const notify = [];
    const rows = [{ id: "t1" }, { id: "t2" }];
    build({ body: { accepted: 2 } }, {
      autoSyncIntervalMs: 5 * 60 * 1000,
      pendingCountProvider: () => rows.length,
      pendingListProvider: () => rows,
      markSynced: (ids, at) => { marked.push({ ids, at }); return { ok: true, updated: ids.length }; },
      notify: (p) => notify.push(p),
    });
    svc.setBaseUrl("https://cloud.denpos.id");
    identity.markRegistered("store_1");

    vi.useFakeTimers();
    svc.syncAutoSyncState();
    expect(svc.isAutoSyncRunning()).toBe(true);

    await vi.advanceTimersByTimeAsync(5 * 60 * 1000);

    expect(fetchImpl.calls.length).toBe(1);
    expect(marked[0].ids).toEqual(["t1", "t2"]);
    expect(notify.some((p) => p.kind === "sync-ok")).toBe(true);
    svc.stopAutoSync();
  });

  it("gagal kirim -> emit peringatan 'sync-failed' tiap tick", async () => {
    const notify = [];
    build(() => ({ status: 500, body: { error: "SERVER_ERROR" } }), {
      autoSyncIntervalMs: 5 * 60 * 1000,
      pendingCountProvider: () => 1,
      pendingListProvider: () => [{ id: "t1" }],
      markSynced: () => ({ ok: true, updated: 0 }),
      notify: (p) => notify.push(p),
    });
    svc.setBaseUrl("https://cloud.denpos.id");
    identity.markRegistered("store_1");

    vi.useFakeTimers();
    svc.syncAutoSyncState();

    await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000);

    const failures = notify.filter((p) => p.kind === "sync-failed");
    expect(failures.length).toBe(2); // sekali per tick yang gagal
    expect(failures[0].title).toMatch(/gagal/i);
    expect(failures[0].message).toMatch(/SERVER_ERROR/);
    svc.stopAutoSync();
  });

  it("offline (fetch throw) -> peringatan dengan penanda koneksi", async () => {
    const notify = [];
    const failing = async () => { throw new Error("ECONNREFUSED"); };
    build({}, {
      autoSyncIntervalMs: 5 * 60 * 1000,
      pendingCountProvider: () => 1,
      pendingListProvider: () => [{ id: "t1" }],
      markSynced: () => ({ ok: true, updated: 0 }),
      notify: (p) => notify.push(p),
    });
    // ganti client ke fetch yang throw
    svc = createDeviceSyncService({
      identity,
      client: createDeviceSyncClient({ identity, fetchImpl: failing }),
      configPath: path.join(dir, "device-sync.json"),
      autoSyncIntervalMs: 5 * 60 * 1000,
      pendingCountProvider: () => 1,
      pendingListProvider: () => [{ id: "t1" }],
      markSynced: () => ({ ok: true, updated: 0 }),
      notify: (p) => notify.push(p),
    });
    svc.setBaseUrl("https://cloud.denpos.id");
    identity.markRegistered("store_1");

    vi.useFakeTimers();
    svc.syncAutoSyncState();
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000);

    const failures = notify.filter((p) => p.kind === "sync-failed");
    expect(failures.length).toBe(1);
    expect(failures[0].detail).toMatch(/koneksi/i);
    svc.stopAutoSync();
  });

  it("tidak memanggil jaringan saat tidak ada data tertunda", async () => {
    build({}, {
      autoSyncIntervalMs: 5 * 60 * 1000,
      pendingCountProvider: () => 0,
      pendingListProvider: () => [],
      notify: () => {},
    });
    svc.setBaseUrl("https://cloud.denpos.id");
    identity.markRegistered("store_1");

    vi.useFakeTimers();
    svc.syncAutoSyncState();
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    expect(fetchImpl.calls.length).toBe(0);
    svc.stopAutoSync();
  });
});

const soon = () => new Date(Date.now() + 10 * 60 * 1000).toISOString();
const PAIRED = { body: { paired: true, store_id: "store_7", store_name: "Cabang A", status: "active" } };
const UNPAIRED = { body: { paired: false, status: "pending" } };
const idle = { autoSyncIntervalMs: 0, stockSyncIntervalMs: 0 };
/** Balasan server per endpoint. */
const server = (routes) => (url) => {
  const key = Object.keys(routes).find((name) => url.includes(name));
  const reply = routes[key];
  return (typeof reply === "function" ? reply() : reply) || { status: 500, body: { error: "TIDAK_DIDUGA" } };
};
const registerReply = () => ({ body: { pairing_code: "AB12CD", expires_at: soon() } });

describe("device-sync-service: URL backend terkunci", () => {
  it("memakai default dan mengabaikan baseUrl dari versi lama", async () => {
    build(UNPAIRED, { ...idle, config: { baseUrl: "https://salah.example.com" } });
    expect(svc.getStatus()).toMatchObject({ baseUrl: DEFAULT_BACKEND_URL, isDefaultUrl: true });
    await svc.checkPairing();
    expect(fetchImpl.calls[0].url.startsWith(`${DEFAULT_BACKEND_URL}/devices-status/`)).toBe(true);
  });

  it.each(["ftp://x.id", "http://cloud.denpos.id", "bukan url", "https://a:b@x.id", "https://x.id/?a=1", "javascript:alert(1)"])("menolak %s", (url) => {
    build({});
    expect(svc.setBaseUrl(url).ok).toBe(false);
    expect(svc.getBaseUrl()).toBe(DEFAULT_BACKEND_URL);
  });

  it("menerima http hanya untuk localhost", () => {
    build({});
    expect(svc.setBaseUrl("http://localhost:54321/functions/v1")).toEqual({ ok: true, baseUrl: "http://localhost:54321/functions/v1" });
  });

  it("nilai kosong mengembalikan default", () => {
    build({});
    svc.setBaseUrl("https://cloud.denpos.id");
    expect(svc.setBaseUrl("")).toEqual({ ok: true, baseUrl: DEFAULT_BACKEND_URL });
    expect(readSaved().customBaseUrl).toBe("");
  });

  it("menolak selain admin", () => {
    build({}, { authorizeAttendanceManagement: () => false });
    expect(svc.setBaseUrl("https://cloud.denpos.id")).toMatchObject({ ok: false, error: expect.stringMatching(/admin/) });
    expect(svc.getBaseUrl()).toBe(DEFAULT_BACKEND_URL);
  });

  it("URL tidak bisa dititipkan lewat IPC register dan cek pairing", async () => {
    build(server({ "devices-register": registerReply, "devices-status": UNPAIRED }), idle);
    const handlers = new Map();
    svc.registerHandlers({ handle: (ch, fn) => handlers.set(ch, fn) });
    await handlers.get("device-register")(null, { baseUrl: "https://jahat.example", baseUrlOverride: "https://jahat.example" });
    await handlers.get("device-check-pairing")(null, { baseUrlOverride: "https://jahat.example" });
    expect(fetchImpl.calls).toHaveLength(2);
    expect(fetchImpl.calls.every((call) => call.url.startsWith(DEFAULT_BACKEND_URL))).toBe(true);
    svc.stopAutoSync();
  });

  it("ganti server melepas pairing lama, lalu status dicek ke server baru", async () => {
    build(UNPAIRED, idle);
    identity.markRegistered("store_lama");
    const handlers = new Map();
    svc.registerHandlers({ handle: (ch, fn) => handlers.set(ch, fn) });
    const res = await handlers.get("device-set-base-url")(null, "https://cloud.denpos.id");
    expect(res).toMatchObject({ ok: true, status: "unpaired", baseUrl: "https://cloud.denpos.id" });
    expect(fetchImpl.calls[0].url).toContain("https://cloud.denpos.id/devices-status/");
    svc.stopAutoSync();
  });
});

describe("device-sync-service: DEN POS Monitoring", () => {
  afterEach(() => { svc.stopAutoSync(); svc.stopStockSync(); });

  it("update dari versi lama: perangkat terpasang tetap aktif, lainnya mati", () => {
    build({}, { ...idle, monitoringEnabled: null });
    expect(svc.getStatus()).toMatchObject({ monitoringEnabled: false, status: "off" });
    expect(readSaved().monitoringEnabled).toBe(false);

    fs.rmSync(configFile());
    identity.markRegistered("store_1");
    build({}, { ...idle, monitoringEnabled: null });
    expect(svc.getStatus()).toMatchObject({ monitoringEnabled: true, status: "paired" });
  });

  it("Ya: aktif dan langsung mendapat kode pairing", async () => {
    build(server({ "devices-status": { status: 404, body: { error: "DEVICE_NOT_REGISTERED" } }, "devices-register": registerReply }), { ...idle, monitoringEnabled: false });
    const res = await svc.setMonitoring(true);
    expect(res).toMatchObject({ ok: true, error: null, status: "waiting", pairing: { code: "AB12CD" } });
    expect(readSaved().monitoringEnabled).toBe(true);
  });

  it("Ya pada perangkat yang sudah terpasang di server: tanpa kode baru", async () => {
    build(server({ "devices-status": PAIRED }), { ...idle, monitoringEnabled: false });
    const res = await svc.setMonitoring(true);
    expect(res).toMatchObject({ status: "paired", storeName: "Cabang A", pairing: null });
    expect(fetchImpl.calls).toHaveLength(1);
  });

  it("Ya saat server bermasalah: tetap aktif, error disampaikan, tanpa minta kode", async () => {
    build({ status: 503, body: { error: "TEMPORARY_OUTAGE" } }, { ...idle, monitoringEnabled: false });
    const res = await svc.setMonitoring(true);
    expect(res).toMatchObject({ ok: true, monitoringEnabled: true, error: "TEMPORARY_OUTAGE", pairing: null });
    expect(fetchImpl.calls).toHaveLength(1);
  });

  it("menolak selain admin dan nilai bukan boolean", async () => {
    build({}, { ...idle, monitoringEnabled: false, authorizeAttendanceManagement: () => false });
    expect((await svc.setMonitoring(true)).ok).toBe(false);
    build({}, { ...idle, monitoringEnabled: false });
    expect((await svc.setMonitoring("ya")).ok).toBe(false);
    expect(svc.getStatus().monitoringEnabled).toBe(false);
  });

  it("dimatikan: tidak ada request, transaksi tetap antre, tiket KDS tidak diantrekan, pairing disimpan", async () => {
    vi.useFakeTimers();
    try {
      const marked = [];
      build(PAIRED, {
        autoSyncIntervalMs: 1000, stockSyncIntervalMs: 1000,
        stockSnapshotProvider: () => ({ rows: [], features: {} }),
        pendingCountProvider: () => 1, pendingListProvider: () => [{ id: "t1" }],
        markSynced: (ids) => { marked.push(ids); return { ok: true }; },
      });
      identity.markRegistered("store_1");
      await svc.setMonitoring(false);
      await vi.advanceTimersByTimeAsync(5 * 60 * 1000);

      expect(await svc.pushTransactions()).toMatchObject({ ok: false, disconnected: true });
      expect(await svc.exchangeStock()).toMatchObject({ ok: false, disconnected: true });
      expect(await svc.attendanceExchange({ action: "shift-close" })).toMatchObject({ ok: false, disconnected: true });
      expect(await svc.kdsSend([{ client_ticket_id: "k1" }])).toMatchObject({ ok: true, queued: 0 });
      expect(await svc.kdsCancel("bill-1")).toMatchObject({ ok: true, queued: 0 });
      expect(fetchImpl.calls).toHaveLength(0);
      expect(marked).toEqual([]);
      expect(svc.getStatus()).toMatchObject({ pendingCount: 1, kdsPendingCount: 0, status: "off" });
      expect(identity.isRegistered()).toBe(true);
    } finally { vi.useRealTimers(); }
  });
});

describe("device-sync-service: status pairing mengikuti server", () => {
  afterEach(() => { svc.stopAutoSync(); svc.stopStockSync(); vi.useRealTimers(); });

  it.each([
    ["DEVICE_REVOKED", 403, "revoked"],
    ["STORE_INACTIVE", 403, "store-inactive"],
    ["DEVICE_NOT_REGISTERED", 404, "unpaired"],
    ["DEVICE_NOT_PAIRED", 403, "unpaired"],
  ])("%s melepas pairing lokal", async (error, status, expected) => {
    build({ status, body: { error } }, idle);
    identity.markRegistered("store_1");
    const res = await svc.checkPairing();
    expect(res).toMatchObject({ ok: true, paired: false, status: expected, error: null });
    expect(identity.isRegistered()).toBe(false);
  });

  it.each([
    [401, { error: "TIMESTAMP_OUT_OF_RANGE" }, /Jam komputer/],
    [429, { error: "RATE_LIMITED" }, /Terlalu sering/],
    [500, { error: "DB_ERROR" }, /DB_ERROR/],
    [404, { code: "NOT_FOUND", message: "Requested function was not found" }, /function was not found/],
    [200, {}, /tidak dikenali/],
  ])("HTTP %s %o tidak memutus pairing", async (status, body, message) => {
    build({ status, body }, idle);
    identity.markRegistered("store_1");
    const res = await svc.checkPairing();
    expect(res).toMatchObject({ ok: status === 200, paired: true, status: "paired" });
    expect(res.checkError).toMatch(message);
    expect(identity.isRegistered()).toBe(true);
  });

  it("offline tidak memutus pairing", async () => {
    build(() => { throw new Error("ECONNREFUSED"); }, idle);
    identity.markRegistered("store_1");
    expect(await svc.checkPairing()).toMatchObject({ status: "paired", checkError: "ECONNREFUSED" });
  });

  it.each([
    ["transaksi", () => svc.pushTransactions()],
    ["stok", () => svc.exchangeStock()],
    ["presensi", () => svc.attendanceExchange({ action: "shift-close" })],
    ["KDS", async () => { await svc.kdsSend([{ client_ticket_id: "k1" }]); return svc.flushKdsOutbox(); }],
  ])("pencabutan terbaca dari balasan kirim %s", async (_name, send) => {
    const events = [];
    build({ status: 403, body: { error: "DEVICE_REVOKED" } }, {
      ...idle, notify: (event) => events.push(event),
      pendingCountProvider: () => 1, pendingListProvider: () => [{ id: "t1" }],
    });
    identity.markRegistered("store_1");
    const res = await send();
    expect(res.ok).toBe(false);
    expect(identity.isRegistered()).toBe(false);
    expect(svc.getStatus().status).toBe("revoked");
    expect(events.filter((event) => event.kind === "pairing-changed")).toHaveLength(1);
  });

  it("storeId diperbarui bila perangkat dipindah cabang, dan stok dikirim penuh lagi", async () => {
    build(server({ "devices-status": PAIRED, "stock-exchange": { body: { pending: [] } } }), { ...idle, stockSnapshotProvider: () => ({ rows: [{ id: "m1", type: "menu" }], features: {} }) });
    identity.markRegistered("store_lama");
    await svc.exchangeStock();
    await svc.checkPairing();
    expect(identity.getPublicIdentity().storeId).toBe("store_7");
    await svc.exchangeStock();
    expect(JSON.parse(fetchImpl.calls.at(-1).init.body).mode).toBe("full");
  });

  it("kode bertahan selama menunggu, lalu hilang saat terpasang tanpa membuka Pengaturan", async () => {
    vi.useFakeTimers();
    let status = { status: 403, body: { error: "DEVICE_REVOKED" } };
    build(server({ "devices-status": () => status, "devices-register": registerReply }), idle);
    await svc.register();
    await vi.advanceTimersByTimeAsync(5000);
    expect(fetchImpl.calls).toHaveLength(2);
    expect(svc.getStatus()).toMatchObject({ status: "waiting", pairing: { code: "AB12CD" } });
    status = PAIRED;
    await vi.advanceTimersByTimeAsync(5000);
    expect(svc.getStatus()).toMatchObject({ status: "paired", pairing: null });
  });

  it("kode hilang setelah kedaluwarsa dan renderer dikabari", async () => {
    vi.useFakeTimers();
    const events = [];
    build(server({ "devices-status": UNPAIRED, "devices-register": registerReply }), { ...idle, notify: (event) => events.push(event) });
    await svc.register();
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000 + 5000);
    expect(svc.getStatus()).toMatchObject({ status: "unpaired", pairing: null });
    expect(events.at(-1)).toMatchObject({ kind: "pairing-changed", pairing: null });
  });

  it("perangkat yang diaktifkan lagi dari web tersambung sendiri dalam 1 menit", async () => {
    vi.useFakeTimers();
    build(PAIRED, idle);
    svc.syncAutoSyncState();
    await vi.advanceTimersByTimeAsync(59 * 1000);
    expect(fetchImpl.calls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1000);
    expect(svc.getStatus().status).toBe("paired");
  });

  it("pengecekan bersamaan digabung menjadi satu request", async () => {
    build(PAIRED, idle);
    await Promise.all([svc.checkPairing(), svc.checkPairing(), svc.checkPairing()]);
    expect(fetchImpl.calls).toHaveLength(1);
  });

  it("balasan untuk kredensial lama tidak memasangkan kredensial baru", async () => {
    let reply;
    build({}, { ...idle, client: { getStatus: () => new Promise((resolve) => { reply = resolve; }) } });
    const check = svc.checkPairing();
    svc.rotateCredential();
    reply({ ok: true, paired: true, storeId: "store_7", raw: { paired: true } });
    await check;
    expect(identity.isRegistered()).toBe(false);
  });
});

describe("device-sync-service: titik presensi toko", () => {
  const point = { storeId: "store_1", locationId: "loc_1", latitude: -1.4, longitude: 124.8 };

  it("menyimpan, menyertakan di status, dan menghapus", () => {
    build({}, idle);
    expect(svc.setShopLocation({ ...point, secret: "x" })).toEqual({ ok: true });
    expect(svc.getStatus().shopLocation).toEqual(point);
    svc.setShopLocation(null);
    expect(svc.getStatus().shopLocation).toBeNull();
  });

  it.each([[{ latitude: 91 }], [{ longitude: "124.8" }], [{ storeId: "" }], [{ locationId: 5 }], [{ latitude: NaN }]])("menolak %o", (patch) => {
    build({}, idle);
    expect(svc.setShopLocation({ ...point, ...patch }).ok).toBe(false);
    expect(svc.getStatus().shopLocation).toBeNull();
  });

  it("menolak selain admin", () => {
    build({}, { ...idle, authorizeAttendanceManagement: () => false });
    expect(svc.setShopLocation(point).ok).toBe(false);
  });
});

describe("device-sync-service: saklar Resep & Bahan Baku", () => {
  it("syncStockNow mengirim keadaan terbaru walau kiriman lama masih berjalan", async () => {
    const menu = { id: "m1", type: "menu", name: "Kopi", stock: 1 };
    const bahan = { id: "b1", type: "ingredient", name: "Beras", stock: 1, usedIn: ["m1"] };
    let enabled = true;
    build({ body: { pending: [] } }, {
      ...idle,
      stockSnapshotProvider: () => ({ rows: enabled ? [menu, bahan] : [menu], features: { ingredientsEnabled: enabled } }),
    });
    identity.markRegistered("store_1");
    const sent = (index) => JSON.parse(fetchImpl.calls[index].init.body);

    const running = svc.exchangeStock();
    enabled = false;
    await svc.syncStockNow();
    await running;
    expect(fetchImpl.calls).toHaveLength(2);
    expect(sent(1)).toMatchObject({ features: { ingredientsEnabled: false }, deletedIds: [{ type: "ingredient", id: "b1" }] });

    enabled = true;
    await svc.syncStockNow();
    expect(sent(2)).toMatchObject({ features: { ingredientsEnabled: true }, rows: [bahan] });
  });
});
