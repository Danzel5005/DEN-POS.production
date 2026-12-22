import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizeCashDrawer } from "./useSettings.js";
import { createWarungHandlers } from "./settings/warung.js";
import { api } from "../utilities/utils.js";

describe("normalizeCashDrawer", () => {
  it("uses safe defaults for missing and invalid legacy settings", () => {
    expect(normalizeCashDrawer()).toEqual({ enabled: false, pin: 0, command: "escp", portConfirmed: false });
    expect(normalizeCashDrawer({ enabled: 1, pin: 5, command: "star", portConfirmed: "yes" }))
      .toEqual({ enabled: false, pin: 0, command: "escp", portConfirmed: false });
  });

  it("preserves only valid supported settings", () => {
    expect(normalizeCashDrawer({ enabled: true, pin: 1, command: "dle", portConfirmed: true }))
      .toEqual({ enabled: true, pin: 1, command: "dle", portConfirmed: true });
  });
});

describe("setReceiptStyle", () => {
  afterEach(() => vi.restoreAllMocks());
  const run = async (saveResult, style) => {
    const save = vi.spyOn(api, "saveSettings").mockImplementation(saveResult);
    const setSettings = vi.fn(); const toast_ = vi.fn(); let handlers;
    renderToStaticMarkup(createElement(() => { handlers = createWarungHandlers({ settings: { a: 1 }, setSettings, toast_ }); return null; }));
    await handlers.setReceiptStyle(style);
    return { save, setSettings, toast_ };
  };

  it("menyimpan gaya; nilai tak dikenal jadi resto", async () => {
    const ok = await run(async () => ({ ok: true }), "warung");
    expect(ok.save).toHaveBeenCalledWith({ a: 1, receiptStyle: "warung" });
    expect(ok.setSettings).toHaveBeenCalledWith({ a: 1, receiptStyle: "warung" });
    expect((await run(async () => undefined, "aneh")).setSettings).toHaveBeenCalledWith({ a: 1, receiptStyle: "resto" });
  });

  it("gagal simpan: pesan error dan state tidak berubah", async () => {
    for (const fail of [async () => ({ ok: false, error: "disk penuh" }), async () => { throw new Error("disk penuh"); }]) {
      const res = await run(fail, "warung");
      expect(res.setSettings).not.toHaveBeenCalled();
      expect(res.toast_).toHaveBeenCalledWith("disk penuh", "err");
    }
  });
});

describe("setBahanHabisMode", () => {
  it("menyimpan pilihan Blokir", async () => {
    const save = vi.spyOn(api, "saveSettings").mockResolvedValue({ ok: true });
    let handlers;
    renderToStaticMarkup(createElement(() => { handlers = createWarungHandlers({ settings: {}, setSettings: vi.fn(), toast_: vi.fn() }); return null; }));
    await handlers.setBahanHabisMode("blokir");
    expect(save).toHaveBeenCalledWith({ bahanHabisMode: "blokir" });
    vi.restoreAllMocks();
  });
});
