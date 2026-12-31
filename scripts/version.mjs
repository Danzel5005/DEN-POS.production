/** Versi stabil "1.7.0" atau beta "1.7.0-beta.1". */
export const VERSION = /^\d+\.\d+\.\d+(-beta\.\d+)?$/;
export const isBeta = (version) => version.includes("-beta.");

/** Beta dari 1.7.0 selalu di bawah 1.7.0. */
export function newer(a, b) {
  const parts = (version) => {
    const [core, beta] = version.split("-beta.");
    return [...core.split(".").map(Number), beta === undefined ? Infinity : Number(beta)];
  };
  const [x, y] = [parts(a), parts(b)];
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i] > y[i];
}

export const highest = (versions) => versions.reduce((a, b) => (newer(b, a) ? b : a), "0.0.0");

/** Usulan nomor berikutnya. Setelah beta digabung ke master, 1.7.0-beta.3 menjadi 1.7.0. */
export function nextVersion({ latest, current, beta }) {
  const [core, number] = latest.split("-beta.");
  const [major, minor, patch] = core.split(".").map(Number);
  if (beta) return number ? `${core}-beta.${Number(number) + 1}` : `${major}.${minor + 1}.0-beta.1`;
  const finished = current.split("-beta.")[0];
  return newer(finished, latest) ? finished : `${major}.${minor}.${patch + 1}`;
}
