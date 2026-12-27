// Ikon garis kecil, pengganti emoji. Selalu dekoratif: teks atau aria-label
// pada tombolnya yang menjelaskan.
const PATHS = {
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4",
  cart: "M3 4h2l2.4 11h10.8L21 7H6M9 20h.01M17 20h.01",
};

export default function Icon({ name, size = 16 }) {
  return (
    <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
      <path d={PATHS[name]} />
    </svg>
  );
}
