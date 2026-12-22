// modifier-format.js — ONE formatter shared by the HTML receipt
// (src/utilities/receipt.js, ESM import) and the ESC/POS printer
// (electron/printing.cjs, dynamic import()). Two implementations used to be the
// risk; this file is the single source of truth for modifier text.
//
// Deliberately ESM (.js, not .cjs): the Vite dev server serves .cjs files
// verbatim, so a browser `import` of one finds no `export default` and throws
// "does not provide an export named 'default'" — even though the bundle builds.
// Do not rename this back to .cjs.
//
// Two paths deliberately kept apart:
//   formatSnapshotLine   — new transactions (frozen snapshot). Used by BOTH
//                          HTML and ESC/POS so the two receipt paths agree.
//   formatLegacyAdditionals — old transactions (item.additionals). Used by
//                          HTML only, because ESC/POS never printed them and
//                          old receipts must stay byte-identical there.

const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const fmtNum = (value) => Math.round(num(value)).toLocaleString("id-ID");

// "Medium • Less Sugar • Ice (Less Ice)" from a frozen snapshot.
function snapshotParts(snapshot) {
  const groups = Array.isArray(snapshot?.groups) ? snapshot.groups : [];
  return groups
    .map((group) => {
      const subs = (group?.subOptions || []).map((s) => String(s?.label ?? "").trim()).filter(Boolean);
      const label = String(group?.optionLabel ?? "").trim();
      if (!label) return subs.join(", ");
      return subs.length ? `${label} (${subs.join(", ")})` : label;
    })
    .filter(Boolean);
}

// Compact one-liner for the receipt body, e.g. "Medium • Less Sugar +1.000".
// The adjustment suffix is omitted when it is zero, per the receipt spec.
function formatSnapshotLine(snapshot) {
  const parts = snapshotParts(snapshot);
  if (!parts.length) return "";
  const total = num(snapshot?.totalAdjustment);
  const suffix = total === 0 ? "" : ` ${total > 0 ? "+" : "-"}${fmtNum(Math.abs(total))}`;
  return parts.join(" • ") + suffix;
}

// Legacy drinks shape { cupsize, sugar, temperature, ice_level }. Output must
// stay identical to the previous receipt.js implementation.
function formatLegacyAdditionals(additionals) {
  if (!additionals) return "";
  const parts = [];
  if (additionals.cupsize) parts.push(additionals.cupsize);
  if (additionals.sugar) parts.push(additionals.sugar);
  if (additionals.temperature) {
    if (additionals.temperature === "ice" && additionals.ice_level) {
      parts.push(`${additionals.temperature} (${additionals.ice_level})`);
    } else {
      parts.push(additionals.temperature);
    }
  }
  return parts.join(" • ");
}

// One entry point for renderers: prefer the snapshot, fall back to legacy.
function formatItemModifiers(item, { includeLegacy = true } = {}) {
  if (item?.modifierSnapshot) return formatSnapshotLine(item.modifierSnapshot);
  return includeLegacy ? formatLegacyAdditionals(item?.additionals) : "";
}

// Catatan item, mis. "(tanpa Telor)". Kosong bila item tidak punya catatan.
function formatItemNote(item) {
  const note = String(item?.catatan ?? "").trim();
  return note && !note.startsWith("(") ? `(${note})` : note;
}

function receiptBasePrice(item) {
  if (typeof item?.hargaAwal === "number" && Number.isFinite(item.hargaAwal)) return item.hargaAwal;
  const price = Number(item?.harga);
  const harga = Number.isFinite(price) ? price : 0;
  const adjustment = Number(item?.modifierSnapshot?.totalAdjustment);
  if (Number.isFinite(adjustment) && adjustment !== 0 && !item?.unit) return Math.max(0, harga - adjustment);
  return harga;
}

export { formatSnapshotLine, formatLegacyAdditionals, formatItemModifiers, formatItemNote, snapshotParts, fmtNum, receiptBasePrice };
