// Dipakai .github/workflows/release.yml: memastikan tag sama dengan versi di
// package.json, lalu mencetak bagian CHANGELOG.md versi itu sebagai catatan rilis.
import { readFileSync } from "node:fs";

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const tag = process.argv[2] || "";
const { version } = JSON.parse(read("package.json"));

if (tag !== `v${version}`) {
  console.error(`Tag "${tag}" tidak sama dengan versi package.json "v${version}".`);
  process.exit(1);
}

const sections = read("CHANGELOG.md").replace(/\r\n/g, "\n").split(/^(?=## )/m);
const section = sections.find((text) => text.split("\n", 1)[0].split(/\s+/)[1] === tag);
console.log(section ? section.replace(/\n---\s*$/, "").trim() : `DEN POS ${tag}`);
