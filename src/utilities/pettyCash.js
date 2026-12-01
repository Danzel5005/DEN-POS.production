function getPettyCashSummary(shift = {}) {
  const carryIn = Number(shift?.pettyCashCarryIn) || 0;
  const additionalOpeningCash = Number(shift?.openingCash) || 0;
  const openingCash = carryIn + additionalOpeningCash;
  const expenses = Array.isArray(shift?.expenses) ? shift.expenses : [];
  const totalExpenses = expenses.reduce((sum, item) => sum + (Number(item?.jumlah) || 0), 0);

  return {
    carryIn,
    additionalOpeningCash,
    openingCash,
    totalExpenses,
    remaining: openingCash - totalExpenses,
  };
}

function comparePettyCashShifts(a, b) {
  const dateDifference = getShiftDateKey(a).localeCompare(getShiftDateKey(b));
  return dateDifference || (Number(a?.shiftNum) || 0) - (Number(b?.shiftNum) || 0);
}

function getPettyCashCarryIn(shifts = []) {
  const closedShifts = (Array.isArray(shifts) ? shifts : [])
    .filter((shift) => shift?.status === "closed")
    .sort((a, b) => {
      const shiftNumberDifference = (Number(a?.shiftNum) || 0) - (Number(b?.shiftNum) || 0);
      if (shiftNumberDifference) return shiftNumberDifference;
      return String(a?.startTime || "").localeCompare(String(b?.startTime || ""));
    });
  const previousShift = closedShifts[closedShifts.length - 1];
  return previousShift ? getPettyCashSummary(previousShift).remaining : 0;
}

function getShiftDateKey(shift = {}) {
  const dateKey = String(shift?.dateKey || "");
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateKey;

  const year = String(shift?.thn || "");
  const month = String(shift?.blnNum || "");
  const day = String(shift?.tgl || "");
  if (/^\d{4}$/.test(year) && /^\d{1,2}$/.test(month) && /^\d{1,2}$/.test(day)) {
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }

  const startedAt = new Date(shift?.startTime);
  if (Number.isNaN(startedAt.getTime())) return "";
  return `${startedAt.getFullYear()}-${String(startedAt.getMonth() + 1).padStart(2, "0")}-${String(startedAt.getDate()).padStart(2, "0")}`;
}

function getExpenseTimestamp(expense = {}) {
  const value = expense?.createdAt || expense?.timestamp;
  if (!value) return null;
  const timestamp = new Date(value);
  return Number.isNaN(timestamp.getTime()) ? null : timestamp;
}

function formatPettyCashDate(timestamp, shift = {}) {
  if (timestamp) return getShiftDateKey({ startTime: timestamp.toISOString() });
  const dateKey = getShiftDateKey(shift);
  if (dateKey) return dateKey;
  return "Tanggal tidak tercatat";
}

export {
  getPettyCashSummary,
  comparePettyCashShifts,
  getPettyCashCarryIn,
  getShiftDateKey,
  getExpenseTimestamp,
  formatPettyCashDate,
};
