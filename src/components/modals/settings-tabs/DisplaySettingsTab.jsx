import { G, MT, TYPOGRAPHY } from "../../../constants/design.js";
import { UI_SCALES } from "../../../constants/uiScale.js";
import { api } from "../../../utilities/utils.js";

export function DisplaySettingsTab({ settingsH }) {
  const current = settingsH.settings.uiScale || 1;
  const choose = (uiScale) => {
    const next = { ...settingsH.settings, uiScale };
    settingsH.setSettings(next);
    api.saveSettings(next).catch(() => settingsH.toast_?.("Ukuran tampilan gagal disimpan", "err"));
  };
  return <div>
    <div id="ui-scale-label" style={{ fontSize: TYPOGRAPHY.body.fontSize, fontWeight: 700, color: G, marginBottom: 4 }}>Ukuran huruf dan tampilan</div>
    <div style={{ fontSize: TYPOGRAPHY.small.fontSize, color: MT, marginBottom: 12 }}>Huruf, tombol, dan jarak berubah bersama. Langsung berlaku dan tersimpan di perangkat ini.</div>
    <div role="group" aria-labelledby="ui-scale-label" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {UI_SCALES.map(([value, label]) => <button key={value} type="button" className={`btn ${value === current ? "btn-primary" : "btn-ghost"}`} aria-pressed={value === current} onClick={() => choose(value)}>{label} ({Math.round(value * 100)}%)</button>)}
    </div>
  </div>;
}
