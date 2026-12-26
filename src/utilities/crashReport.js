// Meneruskan error di layar ke log crash di main process (electron/crash-log.cjs).
// Di luar Electron (browser, Android) tidak melakukan apa-apa.
export function reportError(kind, error, componentStack = "") {
  try {
    const isError = error && typeof error === "object";
    // Objek biasa tidak dikirim: bisa berisi data transaksi atau pelanggan.
    const message = isError ? String(error.message || "[objek tanpa pesan error]") : String(error);
    const stack = `${(isError && error.stack) || ""}${componentStack}`;
    window.kasirAPI?.reportError?.({ kind, message: message.slice(0, 4000), stack: stack.slice(0, 4000) });
  } catch { /* melaporkan error tidak boleh menimbulkan error baru */ }
}

export function installErrorReporting(target = window) {
  target.addEventListener("error", (event) => reportError("error", event.error || event.message));
  target.addEventListener("unhandledrejection", (event) => reportError("unhandledrejection", event.reason));
}
