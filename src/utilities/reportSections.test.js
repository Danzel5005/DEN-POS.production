import { describe, expect, it } from "vitest";
import { buildTagSections, latestRows } from "./reportSections.js";
import { normalizeConfig } from "./categoryTags.js";
import { csvPerMenu } from "./csvbuild.js";
import { formatSnapshotLine, formatLegacyAdditionals, formatItemModifiers } from "../../electron/modifier-format.js";

const cats = [
  { key: "kopi", label: "Kopi", tags: ["minuman"] },
  { key: "nasi", label: "Nasi", tags: ["makanan"] },
  { key: "rokok", label: "Rokok", tags: [] },
];

const tagConfig = normalizeConfig(null);

const trx = (items, extra = {}) => ({
  id: "TRX-1",
  status: "lunas",
  subtotal: items.reduce((s, i) => s + i.harga * i.qty, 0),
  items,
  ...extra,
});

describe("reportSections: aggregation by tag", () => {
  it("splits items into Makanan/Minuman/Lainnya sections", () => {
    const sections = buildTagSections([
      trx([
        { nama: "Kopi Susu", kategori: "kopi", harga: 15000, qty: 2 },
        { nama: "Nasi Goreng", kategori: "nasi", harga: 20000, qty: 1 },
        { nama: "Rokok Dji Sam Soe", kategori: "rokok", harga: 25000, qty: 3 },
      ]),
    ], cats, tagConfig);

    expect(sections.map((s) => s.key)).toEqual(["makanan", "minuman", "lainnya"]);
    expect(sections.find((s) => s.key === "makanan").total).toBe(20000);
    expect(sections.find((s) => s.key === "minuman").total).toBe(30000);
    expect(sections.find((s) => s.key === "lainnya").total).toBe(75000);
  });

  it("latestRows mengurutkan dari penjualan terakhir, apa pun urutan transaksinya", () => {
    const sale = (nama, timestamp) => trx([{ nama, kategori: "kopi", harga: 1000, qty: 1 }], { timestamp });
    const [{ rows }] = buildTagSections([
      sale("Lama", "2026-12-01T01:00:00.000Z"),
      sale("Laris", "2026-12-02T01:00:00.000Z"),
      sale("Baru", "2026-12-04T01:00:00.000Z"),
      sale("Laris", "2026-12-05T01:00:00.000Z"),
    ], cats, tagConfig);

    expect(latestRows(rows, 2).map((row) => row.nama)).toEqual(["Laris", "Baru"]);
  });

  it("hides empty sections", () => {
    const sections = buildTagSections([trx([{ nama: "Kopi", kategori: "kopi", harga: 10000, qty: 1 }])], cats, tagConfig);
    expect(sections.map((s) => s.key)).toEqual(["minuman"]);
  });

  it("follows registry order, not transaction order", () => {
    const sections = buildTagSections([
      trx([{ nama: "Rokok", kategori: "rokok", harga: 20000, qty: 1 }]),
      trx([{ nama: "Nasi", kategori: "nasi", harga: 20000, qty: 1 }]),
    ], cats, tagConfig);
    expect(sections.map((s) => s.key)).toEqual(["makanan", "lainnya"]);
  });

  it("counts modifier revenue because it is already inside item.harga", () => {
    const sections = buildTagSections([
      trx([{ nama: "Kopi Susu", kategori: "kopi", harga: 18000, qty: 2 }]),
    ], cats, tagConfig);
    expect(sections[0].total).toBe(36000);
  });

  it("excludes voided transactions", () => {
    const sections = buildTagSections([
      trx([{ nama: "Kopi", kategori: "kopi", harga: 10000, qty: 1 }], { status: "voided" }),
      trx([{ nama: "Kopi", kategori: "kopi", harga: 10000, qty: 1 }], { voided: true }),
    ], cats, tagConfig);
    expect(sections).toHaveLength(0);
  });

  it("uses the snapshot tag label so a rename does not rewrite history", () => {
    const renamed = normalizeConfig({ registry: [{ key: "minuman", label: "Beverage" }, { key: "lainnya", label: "Lainnya" }] });
    const sections = buildTagSections([
      trx([{
        nama: "Kopi Lama", kategori: "kopi", harga: 10000, qty: 1,
        modifierSnapshot: { tagKey: "minuman", tagLabel: "Minuman", groups: [], totalAdjustment: 0 },
      }]),
    ], cats, renamed);
    expect(sections[0].label).toBe("Minuman");
  });

  it("moves snapshots for deleted tags into Lainnya", () => {
    const config = normalizeConfig({ registry: [{ key: "lainnya", label: "Lainnya" }] });
    const sections = buildTagSections([
      trx([{
        nama: "Kopi Lama", kategori: "kopi", harga: 10000, qty: 1,
        modifierSnapshot: { tagKey: "minuman", tagLabel: "Minuman", groups: [], totalAdjustment: 0 },
      }]),
    ], cats, config);
    expect(sections.map((section) => [section.key, section.label])).toEqual([["lainnya", "Lainnya"]]);
  });

  it("aggregates the same item across many transactions into one row", () => {
    const sections = buildTagSections([
      trx([{ nama: "Kopi", kategori: "kopi", harga: 10000, qty: 1 }]),
      trx([{ nama: "Kopi", kategori: "kopi", harga: 10000, qty: 2 }]),
    ], cats, tagConfig);
    expect(sections[0].rows).toHaveLength(1);
    expect(sections[0].rows[0].qty).toBe(3);
    expect(sections[0].total).toBe(30000);
  });

  it("handles a shift with more than 100 transactions", () => {
    const many = Array.from({ length: 237 }, () => trx([{ nama: "Kopi", kategori: "kopi", harga: 10000, qty: 1 }]));
    const sections = buildTagSections(many, cats, tagConfig);
    expect(sections[0].rows[0].qty).toBe(237);
    expect(sections[0].total).toBe(2370000);
  });

  it("nets item revenue against the transaction discount so the section total matches Hasil Bersih", () => {
    const sections = buildTagSections([
      trx([
        { nama: "Kopi", kategori: "kopi", harga: 20000, qty: 1 },
        { nama: "Nasi", kategori: "nasi", harga: 30000, qty: 1 },
      ], { discount: 10000, total: 40000 }),
    ], cats, tagConfig);

    // Diskon dibagi proporsional (0,8): 16.000 + 24.000 = 40.000 = 50.000 - 10.000.
    expect(sections.find((s) => s.key === "minuman").total).toBe(16000);
    expect(sections.find((s) => s.key === "makanan").total).toBe(24000);
    expect(sections.reduce((sum, s) => sum + s.total, 0)).toBe(40000);
  });

  it("keeps qty of a 100% discounted transaction but reports zero revenue", () => {
    const sections = buildTagSections([
      trx([{ nama: "Kopi", kategori: "kopi", harga: 20000, qty: 2 }], { discount: 40000, total: 0, isFree: true }),
    ], cats, tagConfig);

    expect(sections[0].qty).toBe(2);
    expect(sections[0].rows[0].qtyGratis).toBe(2);
    expect(sections[0].total).toBe(0);
  });

  it("handles an empty report", () => {
    expect(buildTagSections([], cats, tagConfig)).toEqual([]);
    expect(buildTagSections(undefined, cats, tagConfig)).toEqual([]);
  });
});

describe("csvPerMenu: per-tag segmentation", () => {
  const menuList = [
    { nama: "Kopi Susu", kategori: "kopi", harga: 15000, modal: 5000 },
    { nama: "Nasi Goreng", kategori: "nasi", harga: 20000, modal: 8000 },
    { nama: "Rokok", kategori: "rokok", harga: 25000, modal: 20000 },
  ];
  const trxs = [trx([
    { nama: "Kopi Susu", kategori: "kopi", harga: 15000, qty: 2, modal: 5000 },
    { nama: "Nasi Goreng", kategori: "nasi", harga: 20000, qty: 1, modal: 8000 },
  ])];

  it("groups rows under tag headers and keeps the summary block", () => {
    const csv = csvPerMenu(trxs, menuList, "now", cats, tagConfig);
    expect(csv).toContain("=== TAG: Makanan ===");
    expect(csv).toContain("=== TAG: Minuman ===");
    expect(csv).toContain("RINGKASAN TRANSAKSI");
    // Rokok tidak terjual → section Lainnya tidak muncul (section kosong disembunyikan).
    expect(csv).not.toContain("=== TAG: Lainnya ===");
  });

  it("section total uses actual revenue (modifier included in harga)", () => {
    const csv = csvPerMenu([trx([{ nama: "Kopi Susu", kategori: "kopi", harga: 18000, qty: 2, modal: 5000 }])], menuList, "now", cats, tagConfig);
    // 18.000 (base 15.000 + modifier 3.000) x 2 = 36.000, bukan 15.000 x 2.
    expect(csv).toContain("36000");
    expect(csv).not.toContain("15000,5000,2,30000");
  });

  it("falls back to the legacy flat layout without a tag config", () => {
    const csv = csvPerMenu(trxs, menuList, "now", cats);
    expect(csv).not.toContain("=== TAG:");
    expect(csv).toContain("RINGKASAN TRANSAKSI");
  });
});

describe("shared modifier formatter", () => {
  const snapshot = {
    tagKey: "minuman",
    tagLabel: "Minuman",
    totalAdjustment: 1000,
    groups: [
      { groupKey: "cupsize", groupLabel: "Ukuran", optionKey: "medium", optionLabel: "Medium", optionPrice: 0, subOptions: [] },
      { groupKey: "temperature", groupLabel: "Panas/Dingin", optionKey: "ice", optionLabel: "Ice", optionPrice: 0, subOptions: [{ key: "less", label: "Less Ice", price: 0 }] },
      { groupKey: "topping", groupLabel: "Topping", optionKey: "boba", optionLabel: "Boba", optionPrice: 1000, subOptions: [] },
    ],
  };

  it("renders options and sub-options compactly", () => {
    expect(formatSnapshotLine(snapshot)).toBe("Medium • Ice (Less Ice) • Boba +1.000");
  });

  it("omits the nominal when the adjustment is zero", () => {
    expect(formatSnapshotLine({ ...snapshot, totalAdjustment: 0 })).toBe("Medium • Ice (Less Ice) • Boba");
  });

  it("renders a negative adjustment with a minus sign", () => {
    expect(formatSnapshotLine({ ...snapshot, totalAdjustment: -1000 })).toBe("Medium • Ice (Less Ice) • Boba -1.000");
  });

  it("returns an empty string for an empty snapshot", () => {
    expect(formatSnapshotLine(null)).toBe("");
    expect(formatSnapshotLine({ groups: [] })).toBe("");
  });

  it("keeps the legacy drinks output byte-identical", () => {
    expect(formatLegacyAdditionals({ cupsize: "medium", sugar: "less" })).toBe("medium • less");
    expect(formatLegacyAdditionals({ temperature: "ice", ice_level: "less" })).toBe("ice (less)");
    expect(formatLegacyAdditionals({ temperature: "hot" })).toBe("hot");
    expect(formatLegacyAdditionals(null)).toBe("");
  });

  it("prefers the snapshot and falls back to legacy additionals", () => {
    expect(formatItemModifiers({ modifierSnapshot: snapshot })).toBe("Medium • Ice (Less Ice) • Boba +1.000");
    expect(formatItemModifiers({ additionals: { cupsize: "large" } })).toBe("large");
    expect(formatItemModifiers({})).toBe("");
  });

  it("produces nothing on the ESC/POS path for an unwrapped legacy item", () => {
    // printing.cjs prints formatSnapshotLine(item.modifierSnapshot) only.
    expect(formatSnapshotLine({ additionals: { cupsize: "large" } }.modifierSnapshot)).toBe("");
  });
});
