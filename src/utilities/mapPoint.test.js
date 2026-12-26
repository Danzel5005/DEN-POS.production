import { describe, expect, it } from "vitest";
import { parsePoint, pointToFields } from "./mapPoint.js";

describe("titik lokasi presensi", () => {
  it("lokasi tersimpan menjadi titik peta dengan urutan longitude, latitude", () => {
    expect(parsePoint("-6.2", "106.8")).toEqual([106.8, -6.2]);
    expect(parsePoint(0, 0)).toEqual([0, 0]);
  });

  it("menolak kolom kosong, bukan angka, dan di luar rentang", () => {
    for (const [lat, lng] of [["", ""], ["-6.2", " "], [null, 1], ["abc", "1"], ["91", "0"], ["0", "-181"]]) {
      expect(parsePoint(lat, lng)).toBeNull();
    }
  });

  it("klik peta mengisi kolom yang lolos validasi", () => {
    const fields = pointToFields({ lng: 106.81666649, lat: -6.2000001 });
    expect(fields).toEqual({ latitude: "-6.200000", longitude: "106.816666" });
    expect(parsePoint(fields.latitude, fields.longitude)).toEqual([106.816666, -6.2]);
  });
});
