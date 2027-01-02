// Titik valid sebagai [longitude, latitude] (urutan MapLibre), atau null.
// Kolom kosong bukan nol: tanpa cek ini lokasi kosong tersimpan di 0,0.
export function parsePoint(latitude, longitude) {
  if ([latitude, longitude].some((value) => value == null || String(value).trim() === "")) return null;
  const lat = Number(latitude), lng = Number(longitude);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lng, lat] : null;
}

// Hasil klik peta dalam bentuk kolom form. Enam desimal = sekitar 10 cm.
export function pointToFields({ lng, lat }) {
  return { latitude: lat.toFixed(6), longitude: lng.toFixed(6) };
}

// Lokasi otomatis komputer biasanya berbasis Wi-Fi, jauh lebih kasar dari radius presensi.
export function accuracyNote(accuracy, maxAccuracy) {
  const text = `Akurasi ±${Math.round(accuracy)} m.`;
  return accuracy > Number(maxAccuracy) ? `${text} Geser penanda ke posisi toko sebelum menyimpan.` : `${text} Periksa penanda di peta sebelum menyimpan.`;
}
