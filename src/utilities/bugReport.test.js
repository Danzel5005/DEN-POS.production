import { describe, expect, it } from "vitest";
import { bugReportUrl, MAX_REPORT_LENGTH, MAX_URL_LENGTH } from "./bugReport.js";

const device = { version: "1.5.6", system: "Windows NT 10.0; Win64; x64" };

describe("bugReportUrl", () => {
  it("membuka issue baru di repo DEN POS dengan teks utuh", () => {
    const text = "Total & diskon salah 100% #1\nLangkah: buka Laporan + ganti shift";
    const url = new URL(bugReportUrl(text, device));
    expect(url.origin + url.pathname).toBe("https://github.com/Danzel5005/DEN-POS.production/issues/new");
    expect(url.hash).toBe("");
    expect([...url.searchParams.keys()]).toEqual(["title", "body"]);
    expect(url.searchParams.get("title")).toBe("Bug: Total & diskon salah 100% #1");
    expect(url.searchParams.get("body")).toContain(text);
    expect(url.searchParams.get("body")).toContain("- DEN POS 1.5.6\n- Windows NT 10.0; Win64; x64");
  });

  it("hanya memendekkan baris pertama di judul", () => {
    const text = "a".repeat(200);
    const { searchParams } = new URL(bugReportUrl(text, device));
    expect(searchParams.get("title")).toBe(`Bug: ${"a".repeat(70)}...`);
    expect(searchParams.get("body")).toContain(text);
  });

  it("laporan biasa sepanjang batas masih muat di URL Windows", () => {
    const text = "Stok menu tidak berkurang, lalu total salah.\n".repeat(30).slice(0, MAX_REPORT_LENGTH);
    expect(bugReportUrl(text, device).length).toBeLessThanOrEqual(MAX_URL_LENGTH);
  });
});
