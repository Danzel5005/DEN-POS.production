// Laporan bug = halaman "issue baru" GitHub yang sudah terisi. Aplikasi tidak
// menyimpan token GitHub; pengguna mengirim dari akunnya sendiri di browser.
const NEW_ISSUE = "https://github.com/Danzel5005/DEN-POS.production/issues/new";
const TITLE_LENGTH = 70;

export const MAX_REPORT_LENGTH = 1000;
// shell.openExternal di Windows menolak URL di atas 2081 karakter.
export const MAX_URL_LENGTH = 2081;

export function bugReportUrl(description, { version, system }) {
  const text = description.trim();
  const line = text.split("\n")[0].trim();
  const title = line.length <= TITLE_LENGTH ? line : `${line.slice(0, TITLE_LENGTH).trimEnd()}...`;
  const body = `### Apa yang terjadi\n\n${text}\n\n### Perangkat\n\n- DEN POS ${version}\n- ${system}\n`;
  return `${NEW_ISSUE}?${new URLSearchParams({ title: `Bug: ${title}`, body })}`;
}
