import { useState, useCallback, useRef } from "react";
import { api } from "../utilities/utils.js";
import { resolveShiftTarget } from "../utilities/shiftState.js";
import { getPettyCashSummary } from "../utilities/pettyCash.js";

function useShiftCashFlow({ authH, toastH, settingsH }) {
  const [openingCashModal, setOpeningCashModal] = useState(false);
  const [openingCashInput, setOpeningCashInput] = useState("");
  const [expenseModal, setExpenseModal] = useState(false);
  const [expenseForm, setExpenseForm] = useState({ deskripsi: "", kategori: "operasional", jumlah: "" });
  const [expenseCategoryDraft, setExpenseCategoryDraft] = useState("");
  const [isSavingExpense, setIsSavingExpense] = useState(false);
  const isSavingExpenseRef = useRef(false);

  const handleSaveOpeningCash = useCallback(async () => {
    try {
      const savedShifts = await api.loadShifts();
      const targetShift = resolveShiftTarget({
        shifts: savedShifts || authH.shifts || [],
        activeShift: authH.activeShift,
        selectedShiftId: authH.selectedShiftId,
      });
      const targetShiftId = targetShift?.id || authH.selectedShiftId;
      if (!targetShiftId) return;

      const value = Number(String(openingCashInput).replace(/[^\d]/g, "")) || 0;
      authH.setSelectedShiftId(targetShiftId);
      const updated = await authH.updateShift(targetShiftId, { openingCash: value }, savedShifts || authH.shifts || []);
      if (!updated) {
        toastH.toast_("Shift aktif tidak ditemukan", "err");
        return;
      }

      setOpeningCashInput("");
      setOpeningCashModal(false);
      toastH.toast_("Petty Cash awal berhasil disimpan", "ok");
    } catch (err) {
      console.error("[App] save opening cash failed:", err);
      toastH.toast_("Gagal menyimpan Petty Cash awal", "err");
    }
  }, [authH, openingCashInput, toastH]);

  const handleSkipOpeningCash = useCallback(() => {
    setOpeningCashInput("");
    setOpeningCashModal(false);
  }, []);

  const handleSaveExpense = useCallback(async () => {
    if (isSavingExpenseRef.current) return;
    if (!authH.activeShift || !expenseForm.deskripsi.trim() || !expenseForm.jumlah) return;
    const amount = Number(String(expenseForm.jumlah).replace(/[^\d]/g, "")) || 0;
    if (amount <= 0) {
      toastH.toast_("Jumlah pengeluaran harus lebih dari Rp0", "err");
      return;
    }
    const balance = getPettyCashSummary(authH.activeShift).remaining;
    if (amount > balance) {
      toastH.toast_("Pengeluaran melebihi sisa Petty Cash", "err");
      return;
    }

    isSavingExpenseRef.current = true;
    setIsSavingExpense(true);
    const nextExpense = {
      id: `exp_${Date.now()}`,
      deskripsi: expenseForm.deskripsi.trim(),
      kategori: expenseForm.kategori,
      jumlah: amount,
      createdAt: new Date().toISOString(),
    };
    const currentExpenses = Array.isArray(authH.activeShift?.expenses) ? authH.activeShift.expenses : [];
    try {
      const updated = await authH.updateShift(authH.activeShift.id, { expenses: [...currentExpenses, nextExpense] });
      if (!updated) {
        toastH.toast_("Gagal menyimpan pengeluaran", "err");
        return;
      }
      setExpenseForm({ deskripsi: "", kategori: "operasional", jumlah: "" });
      setExpenseModal(false);
      toastH.toast_("Pengeluaran Petty Cash berhasil ditambahkan", "ok");
    } catch (err) {
      console.error("[App] save petty cash expense failed:", err);
      toastH.toast_("Gagal menyimpan pengeluaran Petty Cash", "err");
    } finally {
      isSavingExpenseRef.current = false;
      setIsSavingExpense(false);
    }
  }, [authH, expenseForm, toastH]);

  const openOpeningCashModal = useCallback(() => {
    const contribution = Number(authH.activeShift?.openingCash || 0);
    setOpeningCashInput(contribution ? String(contribution) : "");
    setOpeningCashModal(true);
  }, [authH.activeShift]);

  const expenseCategories = settingsH.settings.expenseCategories || [];
  const currentShiftExpenses = Array.isArray(authH.activeShift?.expenses) ? authH.activeShift.expenses : [];
  const totalExpenses = currentShiftExpenses.reduce((sum, item) => sum + Number(item.jumlah || 0), 0);
  const pettyCashSummary = getPettyCashSummary(authH.activeShift);

  return {
    openingCashModal,
    openingCashInput,
    setOpeningCashInput,
    expenseModal,
    setExpenseModal,
    expenseForm,
    setExpenseForm,
    expenseCategoryDraft,
    setExpenseCategoryDraft,
    handleSaveOpeningCash,
    handleSkipOpeningCash,
    handleSaveExpense,
    expenseCategories,
    currentShiftExpenses,
    totalExpenses,
    openingCashCarryIn: pettyCashSummary.carryIn,
    pettyCashRemaining: pettyCashSummary.remaining,
    openOpeningCashModal,
    isSavingExpense,
  };
}

export { useShiftCashFlow };
