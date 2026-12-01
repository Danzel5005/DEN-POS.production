import ModifierEditor from "../ModifierEditor.jsx";

// Tab "Tag & Modifier" — pembungkus tipis supaya ModifierEditor tetap
// komponen mandiri (dipakai juga untuk test).
export function ModifierSettingsTab({ settingsH, advancedData }) {
  return (
    <div style={{ padding: 4 }}>
      <h3 style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>Tag &amp; Modifier</h3>
      <p style={{ fontSize: 11, color: "#666", marginBottom: 12 }}>
        Atur grup, pilihan, dan sub-opsi per tag. Semua kategori dengan tag yang sama memakai konfigurasi ini.
      </p>
      <ModifierEditor settingsH={settingsH} advancedData={advancedData} />
    </div>
  );
}
