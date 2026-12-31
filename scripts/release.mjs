// Dipanggil rilis.bat: periksa, naikkan versi, commit, lalu push branch + tag.
// Branch master merilis versi stabil, branch beta merilis versi beta.
// Installer dibangun dan diterbitkan GitHub Actions (.github/workflows/release.yml).
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { VERSION, highest, isBeta, newer, nextVersion } from "./version.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const run = (command) => {
  console.log(`\n> ${command}`);
  const env = { ...process.env, TZ: "Asia/Jakarta" };
  if (spawnSync(command, { cwd: root, stdio: ["ignore", "inherit", "inherit"], shell: true, env }).status !== 0) stop(`Gagal: ${command}`);
};
function stop(message) {
  console.error(`\n[BERHENTI] ${message}`);
  process.exit(1);
}

const rl = createInterface({ input: process.stdin });
const lines = rl[Symbol.asyncIterator]();
const ask = async (question) => {
  process.stdout.write(question);
  return ((await lines.next()).value ?? "").trim();
};

async function main() {
  const branch = git("branch", "--show-current");
  if (branch !== "master" && branch !== "beta") stop("Pindah dulu ke branch master (rilis stabil) atau beta (rilis beta): git switch master");
  const beta = branch === "beta";
  console.log(`Rilis ${beta ? "BETA" : "STABIL"} dari branch ${branch}. Memeriksa GitHub...`);
  // Branch beta yang baru dibuat belum ada di GitHub.
  if (git("ls-remote", "--heads", "origin", `refs/heads/${branch}`)) {
    git("fetch", "origin", branch);
    if (Number(git("rev-list", "--count", "HEAD..FETCH_HEAD")) > 0) stop("GitHub punya commit yang belum ada di sini. Jalankan: git pull");
  }

  const published = [...git("ls-remote", "--tags", "origin").matchAll(/refs\/tags\/v(\S+)$/gm)].map((m) => m[1]).filter((name) => VERSION.test(name));
  // Versi stabil hanya dibandingkan dengan stabil: 1.6.7 boleh terbit walau 1.7.0-beta.1 sudah ada.
  const latest = highest(beta ? published : published.filter((name) => !isBeta(name)));
  const current = JSON.parse(read("package.json")).version;

  let version = current;
  if (!newer(current, latest) || isBeta(current) !== beta) {
    const next = nextVersion({ latest, current, beta });
    version = (await ask(`Versi terakhir di GitHub: ${latest}\nVersi baru [${next}]: `)).replace(/^v/i, "") || next;
  }
  if (!VERSION.test(version) || isBeta(version) !== beta) stop(`Format versi "${version}" salah untuk branch ${branch}. Contoh: ${beta ? "1.7.0-beta.1" : "1.6.7"}`);
  if (!newer(version, latest)) stop(`Versi ${version} harus lebih tinggi dari ${latest}.`);
  const tag = `v${version}`;

  const hasNotes = read("CHANGELOG.md").split(/\r?\n/).some((line) => line.startsWith("## ") && line.split(/\s+/)[1] === tag);
  if (!hasNotes) stop(`CHANGELOG.md belum punya bagian "## ${tag} - ...". Tambahkan dulu di paling atas.`);

  console.log(`\nMenyiapkan rilis ${tag}`);
  if (version !== current) run(`npm version ${version} --no-git-tag-version`);
  run("npm test");
  run("npm run build");

  const changes = git("status", "--short");
  console.log(`\nBerkas yang akan di-commit:\n${changes || "(tidak ada, semua sudah di-commit)"}`);
  console.log(`\nSetelah ini ${tag} terbit otomatis dan diunduh ${beta ? "kasir yang ikut versi beta" : "SEMUA kasir versi 1.5.5 ke atas"}.`);
  if ((await ask(`Ketik ${version} untuk merilis, atau Enter untuk batal: `)) !== version) stop("Dibatalkan. Belum ada yang di-commit atau di-push.");

  if (changes) {
    git("add", "-A");
    git("commit", "-m", `Rilis ${tag}`);
  }
  git("tag", "-f", tag); // -f: sisa tag lokal dari percobaan yang gagal di-push
  console.log("Mengirim ke GitHub...");
  git("push", "--atomic", "origin", branch, `refs/tags/${tag}`);
  console.log(`\n[SELESAI] ${tag} dikirim. GitHub sedang membuat installer; pantau di tab Actions.`);
}

main().then(() => process.exit(0), (err) => stop(err.stderr?.toString().trim() || err.message));
