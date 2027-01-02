export async function syncShiftAttendance(shift, { getDeviceStatus, getPosition, exchange }) {
  try {
    const status = await getDeviceStatus();
    if (!status?.monitoringEnabled || !status.identity?.registered) return { shift, error: null };

    // Titik toko yang disimpan admin lebih tepat daripada lokasi Windows, asal
    // milik cabang yang sedang terpasang.
    const shop = status.shopLocation;
    const position = shop && shop.storeId === status.identity.storeId
      ? { latitude: shop.latitude, longitude: shop.longitude }
      : await getPosition();
    const result = await exchange({
      action: "shift-open",
      shift: {
        id: shift.id,
        shiftNum: shift.shiftNum,
        operator: shift.operator,
        openedAt: shift.startTime,
        latitude: position.latitude,
        longitude: position.longitude,
        accuracy: position.accuracy,
      },
    });
    if (!result?.ok) throw new Error(result?.error || "Presensi Web-App gagal disinkronkan.");

    return {
      shift: { ...shift, attendanceShiftId: result.data?.shiftId, attendanceRadiusM: result.data?.radiusM },
      error: null,
    };
  } catch (error) {
    return { shift, error };
  }
}

/** Boleh tidaknya shift lokal ditutup setelah server presensi membalas. */
export function attendanceCloseOutcome(result) {
  if (result?.data?.code === "CHECKOUTS_PENDING") return { canClose: false, pending: result.data.pending || [] };
  if (result?.ok && result.data?.ok) return { canClose: true };
  if (result?.disconnected) {
    return { canClose: true, message: `Shift ditutup di kasir saja. Presensi di Web-App tetap terbuka: ${result.error}.` };
  }
  return { canClose: false, message: result?.error || "Shift gagal ditutup di server presensi." };
}
