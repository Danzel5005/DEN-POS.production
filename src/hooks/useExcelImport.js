import { useCallback, useMemo, useState } from "react";
import { api } from "../utilities/utils.js";
import {
  parseImportWorkbook,
  menuOnly,
  validateMenuRows,
  validateBahanRows,
  validateRestockRows,
  validateResepRows,
  buildResolvers,
  buildImportPlan,
  mergeResep,
  mergeBahan,
} from "../utilities/excelImport.js";

// Hook impor Excel (Menu / BahanBaku / Resep).
//
// Murni orkestrasi state + pemanggilan api. seluruh logika bisnis (parsing,
// validasi, perencanaan) ada di utilities/excelImport.js supaya bisa diuji
// tanpa React/IPC. Hook ini HANYA menyimpan state langkah, keputusan baris,
// dan menjalankan komit ke penyimpanan saat diminta.
//
// alur step: "idle" -> "preview" -> "committing" -> "done"
export function useExcelImport({ menu = [], cats = {}, advancedData, ingredientsEnabled = false, toast_, onImported }) {
  const [step, setStep] = useState("idle");
  const [fileName, setFileName] = useState("");
  const [rawParsed, setParsed] = useState(null); // hasil parseImportWorkbook
  const [error, setError] = useState(""); // error fatal (file rusak / sheet kosong)
  const [decisions, setDecisions] = useState({ menu: {}, bahan: {} });
  const [result, setResult] = useState(null); // ringkasan commit

  // Disaring saat dibaca, bukan saat dimuat: saklar bisa berubah selama preview.
  const parsed = useMemo(() => (rawParsed && !ingredientsEnabled ? menuOnly(rawParsed) : rawParsed), [rawParsed, ingredientsEnabled]);

  const existingMenu = useMemo(() => (Array.isArray(menu) ? menu : []), [menu]);
  const existingBahan = useMemo(
    () => (Array.isArray(advancedData?.bahanBaku) ? advancedData.bahanBaku : []),
    [advancedData?.bahanBaku],
  );
  const existingResep = useMemo(
    () => (advancedData?.resep && typeof advancedData.resep === "object" ? advancedData.resep : {}),
    [advancedData?.resep],
  );
  // Daftar kategori existing (object map key->label atau array).
  const existingCats = useMemo(() => {
    if (Array.isArray(cats)) return cats;
    if (cats && typeof cats === "object") {
      return Object.entries(cats).map(([key, label]) => ({ key, label }));
    }
    return [];
  }, [cats]);

  // ── Validasi turunan (recompute saat parsed / data existing / keputusan) ──
  const validated = useMemo(() => {
    if (!parsed) return null;

    const vMenu = validateMenuRows(parsed.menuRows, existingMenu, existingCats);
    const vBahan = validateBahanRows(parsed.bahanRows, existingBahan);
    const vRestock = validateRestockRows(parsed.restockRows, existingBahan);
    const resolvers = buildResolvers(vMenu, vBahan, existingMenu, existingBahan);
    const vResep = validateResepRows(parsed.resepRows, resolvers.menuMap, resolvers.bahanMap);
    const plan = buildImportPlan(vMenu, vBahan, vResep, decisions, vRestock);

    return { vMenu, vBahan, vRestock, vResep, plan };
  }, [parsed, existingMenu, existingBahan, existingCats, decisions]);

  const reset = useCallback(() => {
    setStep("idle");
    setFileName("");
    setParsed(null);
    setError("");
    setDecisions({ menu: {}, bahan: {} });
    setResult(null);
  }, []);

  // Baca file -> parse -> masuk mode preview.
  const loadFile = useCallback(async (file) => {
    if (!file) return;
    setError("");
    setResult(null);
    try {
      const buf = await file.arrayBuffer();
      const data = await parseImportWorkbook(buf);

      if (!(ingredientsEnabled ? data : menuOnly(data)).foundSheets.length) {
        setError(
          `Sheet tidak dikenali. Ditemukan: ${(data.sheetNames || []).join(", ") || "(kosong)"}. ` +
            (ingredientsEnabled ? "Butuh sheet minimal salah satu dari: Menu, BahanBaku, Resep, Restock." : "Butuh sheet Menu."),
        );
        setStep("idle");
        setParsed(null);
        return;
      }

      setFileName(file.name || "");
      setParsed(data);
      setDecisions({ menu: {}, bahan: {} });
      setStep("preview");
    } catch (err) {
      setError("Gagal membaca file Excel. Pastikan file .xlsx yang valid.");
      setStep("idle");
      setParsed(null);
    }
  }, [ingredientsEnabled]);

  // Set keputusan untuk satu baris konflik (menu atau bahan).
  const setRowDecision = useCallback((kind, index, value) => {
    setDecisions((prev) => {
      const bucket = { ...(prev[kind] || {}) };
      if (!value) delete bucket[index];
      else bucket[index] = value; // "keep" | "overwrite"
      return { ...prev, [kind]: bucket };
    });
  }, []);

  // Set keputusan sekaligus untuk semua baris konflik.
  const setAllDecisions = useCallback(
    (kind, value) => {
      if (!validated) return;
      const rows = kind === "menu" ? validated.vMenu.rows : validated.vBahan.rows;
      const next = {};
      for (const r of rows) {
        if (r.status === "conflict") next[r.index] = value;
      }
      setDecisions((prev) => ({ ...prev, [kind]: next }));
    },
    [validated],
  );

  // Komit seluruh rencana ke penyimpanan.
  const commit = useCallback(async () => {
    if (!validated) return { ok: false };
    const { plan } = validated;
    if (plan.hasPendingDecisions) {
      if (toast_) toast_(`Masih ada ${plan.pendingCount} baris konflik yang belum dipilih`, "err");
      return { ok: false };
    }

    setStep("committing");
    try {
      // 1. Menu (upsert massal, stok existing tidak ditimpa oleh main process).
      if (plan.menuToUpsert.length) {
        await api.bulkUpsertMenu(plan.menuToUpsert);
      }

      // 2. Kategori baru (auto-create untuk kategori tak dikenal).
      if (plan.newCategories.length) {
        const current = await api.loadCats();
        const list = Array.isArray(current) ? current : [];
        const seen = new Set(list.map((c) => String(c?.key || "")));
        const merged = [...list];
        for (const c of plan.newCategories) {
          if (!seen.has(String(c.key))) {
            merged.push(c);
            seen.add(String(c.key));
          }
        }
        await api.saveCats(merged);
      }

      // 3. Bahan baku: simpan FIELD (nama/satuan/harga/min) tanpa menyentuh
      //    stok lewat daftar biasa, lalu ubah stok HANYA untuk baris yang
      //    memang diminta. Dulu seluruh daftar dikirim dengan overwriteStock,
      //    sehingga stok bahan yang tidak ada di file ikut kembali ke angka
      //    lama — menghapus penjualan yang terjadi saat impor berjalan.
      if (plan.bahanToUpsert.length && advancedData?.saveBahanBaku) {
        await advancedData.saveBahanBaku(mergeBahan(existingBahan, plan.bahanToUpsert));
      }

      // 3b. Resep (gabung, resep import menggantikan baris menu ybs). Sebelum
      //     stok: resep baru menggeser stok bahan, dan "Timpa" harus menang.
      const resepMenuCount = Object.keys(plan.resepToSet).length;
      if (resepMenuCount && advancedData?.saveResep) {
        await advancedData.saveResep(mergeResep(existingResep, plan.resepToSet));
      }

      // 4. Stok: baris BahanBaku yang dipilih "Timpa" = stok akhir eksplisit;
      //     sheet Restock = delta tambahan. Keduanya satu transaksi di main.
      const restockById = plan.restockDeltas.reduce((acc, r) => {
        acc[r.bahanId] = (acc[r.bahanId] || 0) + Number(r.qty || 0);
        return acc;
      }, {});
      // Bahan baru sudah membawa stoknya saat INSERT; sel Stok kosong pada
      // bahan existing tidak pernah masuk daftar ini (lihat stokProvided).
      const sets = plan.bahanStockSets;
      const harga = plan.restockDeltas
        .filter((r) => r.hargaSatuan !== undefined)
        .map((r) => ({ id: r.bahanId, hargaSatuan: r.hargaSatuan }));
      const restockCount = Object.keys(restockById).length;
      const hasStockOps = sets.length || restockCount || harga.length;
      if (hasStockOps && advancedData?.setBahanStockBatch) {
        const res = await advancedData.setBahanStockBatch({ deltas: restockById, sets, harga });
        if (res && res.ok === false) throw new Error(res.error || "Gagal menerapkan stok");
      } else if (hasStockOps) {
        throw new Error("Penyimpanan stok tidak tersedia — tidak ada baris yang disimpan");
      }

      const summary = {
        menu: plan.menuToUpsert.length,
        bahan: plan.bahanToUpsert.length,
        resepMenu: resepMenuCount,
        kategori: plan.newCategories.length,
        restock: restockCount,
        stats: plan.stats,
      };
      setResult(summary);
      setStep("done");
      // Sinkronkan state menu/kategori di UI dengan data yang baru disimpan
      // (upsert massal dilakukan lewat api langsung, bukan lewat useMenu),
      // supaya menu baru langsung terlihat TANPA restart aplikasi.
      try {
        if (typeof onImported === "function") await onImported();
      } catch (refreshErr) {
        // Commit sudah sukses di penyimpanan; kegagalan refresh UI tidak fatal.
        if (toast_) toast_("Import tersimpan, tetapi gagal memuat ulang tampilan", "err");
      }
      if (toast_) toast_("Import selesai", "ok");
      return { ok: true, summary };
    } catch (err) {
      setStep("preview");
      if (toast_) toast_("Import gagal saat menyimpan", "err");
      return { ok: false, error: String(err?.message || err) };
    }
  }, [validated, advancedData, existingBahan, existingResep, toast_, onImported]);

  return {
    step,
    fileName,
    error,
    parsed,
    validated,
    decisions,
    result,
    loadFile,
    setRowDecision,
    setAllDecisions,
    commit,
    reset,
  };
}
