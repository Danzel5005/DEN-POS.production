// Ikon garis kecil, pengganti emoji. Selalu dekoratif: teks atau aria-label
// pada tombolnya yang menjelaskan.
const PATHS = {
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4",
  cart: "M3 4h2l2.4 11h10.8L21 7H6M9 20h.01M17 20h.01",
};

// Ikon Pengaturan digambar khusus untuk DEN POS: garis bersudut tegas dengan
// satu bidang terisi, mengikuti logo. `solid` = bidang terisi, `line` = garis.
const DUOTONE = {
  settings: { line: "M9.7 5.4L9.8 2.3L14.2 2.3L14.3 5.4L16.6 6.7L19.3 5.2L21.6 9.1L18.9 10.7L18.9 13.3L21.6 14.9L19.3 18.8L16.6 17.3L14.3 18.6L14.2 21.7L9.8 21.7L9.7 18.6L7.4 17.3L4.7 18.8L2.4 14.9L5.1 13.3L5.1 10.7L2.4 9.1L4.7 5.2L7.4 6.7z", solid: "M12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6z" },
  // Etalase dengan tenda.
  store: { line: "M4 10v11h16V10M10 21v-6h5v6", solid: "M5 2h14l3 8H2z" },
  // Kartu dengan pita magnetik.
  payment: { line: "M2 5h20v14H2zM6 15.5h5", solid: "M2 8h20v4H2z" },
  // Struk dengan kotak total.
  receipt: { line: "M5 2h14v19l-3.5-2.5L12 21l-3.5-2.5L5 21zM8.5 14h7", solid: "M8 6h8v4.5H8z" },
  // Printer struk.
  printer: { line: "M6 8V3h12v5M7 14v7h10v-7", solid: "M2 8h20v10h-4v-5H6v5H2z" },
  user: { line: "M4 21v-2.5L8 14h8l4 4.5V21z", solid: "M12 2a4.5 4.5 0 1 0 0 9a4.5 4.5 0 0 0 0-9z" },
  // Tabung penyimpanan data.
  data: { line: "M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3", solid: "M12 2.5c4.7 0 8.5 1.5 8.5 3.5S16.7 9.5 12 9.5 3.5 8 3.5 6 7.3 2.5 12 2.5z" },
  // Layar kasir.
  screen: { line: "M2 4h20v13H2zM12 17v4M7 21h10M15 8h4M15 12h4", solid: "M5 7h7v7H5z" },
  // Balon pesan dengan tanda informasi.
  help: { line: "M3 3h18v14h-9l-5 4v-4H3z", solid: "M10.8 6h2.4v2.2h-2.4zM10.8 9.6h2.4V14h-2.4z" },
};

export default function Icon({ name, size = 16 }) {
  const duotone = DUOTONE[name];
  if (duotone) return (
    <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0 }}>
      <path d={duotone.line} />
      <path d={duotone.solid} fill="currentColor" stroke="none" />
    </svg>
  );
  return (
    <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
      <path d={PATHS[name]} />
    </svg>
  );
}
