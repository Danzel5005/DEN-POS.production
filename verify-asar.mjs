import fs from "node:fs";
const b = fs.readFileSync("release/win-unpacked/resources/app.asar").toString("latin1");
const checks = {
  "ESC/POS label tanpa (Subtotal)": b.includes('kvReportLine("Hasil Bersih"'),
  "label subtotal wrap": b.includes(".kv.subtotal .k { flex:0 1 auto; overflow-wrap:anywhere; }"),
  "font 9.5px saat print": b.includes(".kv.subtotal, .kv.subtotal .v { font-size:9.5px; }"),
  "nilai nowrap": b.includes("white-space:nowrap"),
};
console.log(checks);
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
