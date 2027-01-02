import { expect, it } from "vitest";
import { isResepShortcut } from "./ResepTransaksiBackdoor.jsx";

it("hanya Ctrl+Shift+L yang membuka saklar resep", () => {
  const key = { ctrlKey: true, shiftKey: true, altKey: false, code: "KeyL" };
  expect(isResepShortcut(key)).toBe(true);
  for (const patch of [{ shiftKey: false }, { ctrlKey: false }, { altKey: true }, { code: "KeyU" }]) expect(isResepShortcut({ ...key, ...patch })).toBe(false);
});
