/**
 * Lokasi komputer lewat Layanan Lokasi Windows, tanpa modul native dan tanpa
 * API key. navigator.geolocation di Electron butuh Google API key berbayar.
 */
const childProcess = require("child_process");

const TIMEOUT_MS = 20000;

const LOCATION_SCRIPT = [
  "$ErrorActionPreference = 'Stop';",
  "Add-Type -AssemblyName System.Device;",
  "$w = New-Object System.Device.Location.GeoCoordinateWatcher([System.Device.Location.GeoPositionAccuracy]::High);",
  "$w.Start();",
  "$end = (Get-Date).AddSeconds(15);",
  "while ($w.Position.Location.IsUnknown -and $w.Permission -ne 'Denied' -and (Get-Date) -lt $end) { Start-Sleep -Milliseconds 200 };",
  "if ($w.Permission -eq 'Denied') { '{\"code\":\"denied\"}' }",
  "elseif ($w.Position.Location.IsUnknown) { '{\"code\":\"timeout\"}' }",
  "else { $p = $w.Position.Location; [pscustomobject]@{ latitude = $p.Latitude; longitude = $p.Longitude; accuracy = $p.HorizontalAccuracy } | ConvertTo-Json -Compress }",
  "$w.Stop()",
].join(" ");

const ERRORS = {
  denied: "Izin lokasi Windows ditolak. Nyalakan di Setelan Windows → Privasi & keamanan → Lokasi.",
  timeout: "Windows belum menemukan lokasi komputer ini. Coba lagi, atau pilih titik di peta.",
  unavailable: "Lokasi Windows tidak bisa dibaca di komputer ini. Pilih titik di peta.",
};
const failure = (code) => ({ ok: false, code, error: ERRORS[code] });

function parseOutput(stdout) {
  let value;
  try { value = JSON.parse(String(stdout).trim()); } catch { return failure("unavailable"); }
  if (value?.code) return failure(ERRORS[value.code] ? value.code : "unavailable");
  const { latitude, longitude, accuracy } = value || {};
  const valid = [latitude, longitude, accuracy].every(Number.isFinite)
    && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 && accuracy > 0;
  return valid ? { ok: true, latitude, longitude, accuracy } : failure("unavailable");
}

function createWindowsLocation({ execFile = childProcess.execFile, platform = process.platform } = {}) {
  let inFlight = null;

  function read() {
    return new Promise((resolve) => {
      try {
        execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", LOCATION_SCRIPT], {
          timeout: TIMEOUT_MS, windowsHide: true, encoding: "utf8",
        }, (err, stdout) => resolve(err ? failure(err.killed ? "timeout" : "unavailable") : parseOutput(stdout)));
      } catch { resolve(failure("unavailable")); }
    });
  }

  return function getLocation() {
    if (platform !== "win32") return Promise.resolve(failure("unavailable"));
    inFlight ||= read().finally(() => { inFlight = null; });
    return inFlight;
  };
}

module.exports = { createWindowsLocation };
