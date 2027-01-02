const GEO_ERRORS = { 1: "Izin lokasi ditolak.", 3: "Permintaan lokasi melewati batas waktu." };

/**
 * Lokasi perangkat ini: { latitude, longitude, accuracy }, atau Error berisi
 * pesan untuk pengguna. Desktop memakai Layanan Lokasi Windows; Android dan
 * browser memakai GPS bawaannya.
 */
export async function getDevicePosition() {
  if (window.kasirAPI?.deviceLocation) {
    const { ok, error, latitude, longitude, accuracy } = await window.kasirAPI.deviceLocation();
    if (!ok) throw new Error(error || "Lokasi perangkat tidak tersedia.");
    return { latitude, longitude, accuracy };
  }
  if (!navigator.geolocation) throw new Error("GPS tidak tersedia.");
  const { coords } = await new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, (error) => reject(new Error(GEO_ERRORS[error?.code] || "Lokasi perangkat tidak tersedia.")),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  });
  return { latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy };
}
