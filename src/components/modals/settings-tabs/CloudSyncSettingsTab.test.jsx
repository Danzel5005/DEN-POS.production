import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { BackendUrlPanel, CloudSyncSettingsTab, isUrlShortcut } from "./CloudSyncSettingsTab.jsx";

globalThis.React = React;
const device = {
  available: true, loaded: true, monitoringEnabled: true, status: "unpaired", paired: false, isDefaultUrl: true,
  baseUrl: "https://server.example/functions/v1", identity: { deviceId: "dev_1" }, pendingCount: 0,
};
const tab = (patch = {}, role = "admin") => renderToStaticMarkup(
  <CloudSyncSettingsTab authH={{ currentUser: { username: "u", role } }} deviceH={{ ...device, ...patch, paired: patch.status === "paired" }} />);
const pairing = { code: "ab12cd", expiresAt: "2027-01-01T00:00:00Z" };

describe("Sync Cloud: Monitoring", () => {
  it("saat mati hanya menawarkan Monitoring", () => {
    const html = tab({ monitoringEnabled: false, status: "off" });
    expect(html).toContain("Gunakan Monitoring");
    for (const text of ["Status pairing", "Minta Kode Baru", "Kirim Sekarang"]) expect(html).not.toContain(text);
  });

  it("saat aktif bisa dihentikan", () => {
    expect(tab()).toContain("Hentikan Monitoring");
  });

  it("selain admin tidak melihat pengaturan", () => {
    expect(tab({ monitoringEnabled: false }, "kasir")).not.toContain("Gunakan Monitoring");
  });
});

describe("Sync Cloud: status pairing", () => {
  it.each([
    ["paired", "Terhubung • Cabang A"],
    ["waiting", "Menunggu persetujuan"],
    ["revoked", "Dicabut dari Web-App"],
    ["store-inactive", "Cabang nonaktif"],
    ["unpaired", "Belum terhubung"],
  ])("%s tampil sebagai %s", (status, label) => {
    expect(tab({ status, storeName: "Cabang A" })).toContain(label);
  });

  it("gagal kirim tampil di baris sendiri dan tidak menutupi status", () => {
    const html = tab({ status: "paired", lastSync: { ok: false, error: "SERVER_ERROR", at: "2027-01-01T00:00:00Z" } });
    expect(html).toContain("Terhubung");
    expect(html).toContain("Gagal kirim: SERVER_ERROR");
  });

  it("alasan status belum bisa dicek ditampilkan", () => {
    const html = tab({ status: "paired", checkError: "Jam komputer tidak tepat." });
    expect(html).toContain("Status belum bisa dicek: Jam komputer tidak tepat.");
    expect(html).toContain("Terhubung");
  });

  it("kode tampil selama menunggu dan tidak pernah tampil saat terhubung", () => {
    expect(tab({ status: "waiting", pairing })).toContain("AB12CD");
    const html = tab({ status: "paired", pairing });
    expect(html).not.toContain("AB12CD");
    expect(html).not.toContain("Minta Kode Baru");
  });
});

describe("Sync Cloud: URL backend tersembunyi", () => {
  it.each([[true], [false]])("tidak ada kolom maupun petunjuk URL (Monitoring %s)", (monitoringEnabled) => {
    const html = tab({ monitoringEnabled });
    for (const text of ["URL", "server.example", "Ctrl"]) expect(html).not.toContain(text);
  });

  it("hanya Ctrl+Shift+U yang membuka panel", () => {
    const key = { ctrlKey: true, shiftKey: true, altKey: false, code: "KeyU" };
    expect(isUrlShortcut(key)).toBe(true);
    for (const patch of [{ shiftKey: false }, { ctrlKey: false }, { altKey: true }, { code: "KeyI" }]) expect(isUrlShortcut({ ...key, ...patch })).toBe(false);
  });

  it("panel menawarkan kembali ke default hanya saat memakai pengganti", () => {
    const button = (isDefaultUrl) => renderToStaticMarkup(<BackendUrlPanel d={{ ...device, isDefaultUrl, changeBaseUrl: vi.fn() }} />).match(/<button[^>]*>Kembalikan ke Default/)[0];
    expect(button(true)).toContain("disabled");
    expect(button(false)).not.toContain("disabled");
  });
});
