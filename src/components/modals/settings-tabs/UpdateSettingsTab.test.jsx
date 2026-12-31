import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { UpdateSettingsTab } from "./UpdateSettingsTab.jsx";
import UpdateBanner from "../../UpdateBanner.jsx";
import { takeUpdatedNotice, updateBlockReason } from "../../../hooks/useAppUpdate.js";

globalThis.React = React;
const base = { status: "idle", currentVersion: "1.5.5", version: null, percent: 0, error: null };
const tab = (patch, blockReason = null, settings = {}) => renderToStaticMarkup(
  <UpdateSettingsTab update={{ state: { ...base, ...patch }, check() {} }} blockReason={blockReason} onInstall={() => {}} settingsH={{ settings }} />);

describe("Pembaruan Aplikasi", () => {
  it("menampilkan versi dan tombol cek", () => {
    expect(tab({})).toContain("1.5.5");
    expect(tab({})).toContain("Cek Pembaruan");
  });

  it("menampilkan progress saat mengunduh", () => {
    const html = tab({ status: "downloading", version: "1.5.6", percent: 40 });
    expect(html).toContain("40%");
    expect(html).toContain("<progress");
  });

  it("menahan pemasangan selama keranjang berisi", () => {
    const reason = updateBlockReason({ cartItems: 2 });
    const html = tab({ status: "downloaded", version: "1.5.6" }, reason);
    expect(html).toContain("Restart &amp; Pasang Pembaruan");
    expect(html).toContain("disabled");
    expect(html).toContain(reason);
    expect(tab({ status: "downloaded", version: "1.5.6" })).not.toContain("disabled");
  });

  it("menjelaskan nasib beta yang terpasang setelah keluar dari jalur beta", () => {
    expect(tab({})).not.toContain("checked");
    expect(tab({}, null, { betaUpdates: true })).toContain("checked");
    expect(tab({ currentVersion: "1.7.0-beta.1" })).toContain("tetap terpasang");
  });

  it("hanya menahan saat ada pesanan atau pembayaran", () => {
    expect(updateBlockReason({})).toBeNull();
    expect(updateBlockReason({ paying: true })).toMatch(/pembayaran/);
  });

  it("memberi tahu sekali setelah versi berganti", () => {
    const store = {};
    globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
    expect(takeUpdatedNotice(undefined)).toBeNull();
    expect(takeUpdatedNotice("1.5.7")).toBeNull();
    expect(takeUpdatedNotice("1.5.8")).toContain("v1.5.8");
    expect(takeUpdatedNotice("1.5.8")).toBeNull();
  });

  it("banner hanya muncul setelah unduhan selesai", () => {
    const banner = (status) => renderToStaticMarkup(<UpdateBanner state={{ ...base, status, version: "1.5.6" }} onInstall={() => {}} />);
    expect(banner("downloading")).toBe("");
    expect(banner("error")).toBe("");
    expect(banner("downloaded")).toContain("1.5.6");
  });
});
