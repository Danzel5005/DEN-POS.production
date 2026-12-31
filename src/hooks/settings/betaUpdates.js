import { useCallback } from "react";
import { api } from "../../utilities/utils.js";

// Factory, bukan hook: memakai `settings`/`setSettings` milik useSettings.
export function createBetaUpdatesHandlers({ settings, setSettings, toast_ }) {
  // Dibaca main process saat memeriksa pembaruan (electron/updater.cjs).
  const setBetaUpdates = useCallback(async (on) => {
    const s = { ...settings, betaUpdates: on };
    try {
      await api.saveSettings(s);
    } catch (error) {
      toast_(error?.message || "Pilihan versi beta gagal disimpan", "err");
      return false;
    }
    setSettings(s);
    return true;
  }, [settings, toast_]);

  return { setBetaUpdates };
}
