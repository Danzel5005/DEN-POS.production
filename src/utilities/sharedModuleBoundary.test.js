import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

// Regresi: renderer (src/) TIDAK boleh meng-import file .cjs.
// Vite dev menyajikan .cjs apa adanya (tanpa shim CJS->ESM), jadi
// `import x from "./foo.cjs"` di browser gagal dengan
// "does not provide an export named 'default'" walau `vite build` sukses.
// Bug ini lolos build dan hanya meledak saat dev, jadi dijaga di sini.
const here = path.dirname(fileURLToPath(import.meta.url));
const srcRoot = path.resolve(here, "..");

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });

const sourceFiles = walk(srcRoot).filter(
  (file) => /\.(jsx?|mjs)$/.test(file) && !/\.test\.jsx?$/.test(file),
);

describe("batas modul renderer", () => {
  it("tidak ada file src/ yang meng-import .cjs", () => {
    const offenders = sourceFiles.filter((file) => {
      const src = readFileSync(file, "utf8");
      return /\b(?:from|require\()\s*["'][^"']+\.cjs["']/.test(src);
    });
    expect(
      offenders.map((file) => path.relative(srcRoot, file)),
      "import .cjs dari renderer akan gagal di vite dev (bukan di build)",
    ).toEqual([]);
  });

  it("modifier-format.js memakai export ESM, bukan module.exports", () => {
    const src = readFileSync(path.resolve(srcRoot, "../electron/modifier-format.js"), "utf8");
    expect(src).not.toContain("module.exports");
    for (const name of ["formatSnapshotLine", "formatLegacyAdditionals", "formatItemModifiers"]) {
      expect(src).toMatch(new RegExp(`export\\s*{[^}]*\\b${name}\\b`));
    }
  });
});
