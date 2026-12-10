import { describe, expect, it } from "vitest";
import { formatRemaining } from "./LicenseSettingsTab.jsx";

// Countdown di tab "Status Lisensi": sisa waktu harus terbaca jelas dan
// tidak pernah negatif walau jam sistem lewat dari expiresAt.
describe("LicenseSettingsTab: format sisa waktu", () => {
  it("menampilkan hari + jam:menit:detik untuk sisa lebih dari sehari", () => {
    const ms = ((2 * 24 + 3) * 3600 + 4 * 60 + 5) * 1000;
    expect(formatRemaining(ms)).toBe("2 hari 03:04:05");
  });

  it("menampilkan jam:menit:detik untuk sisa kurang dari sehari", () => {
    expect(formatRemaining((5 * 3600 + 6 * 60 + 7) * 1000)).toBe("05:06:07");
  });

  it("tidak menampilkan angka negatif setelah lisensi habis", () => {
    expect(formatRemaining(0)).toBe("00:00:00");
    expect(formatRemaining(-5000)).toBe("00:00:00");
  });
});
