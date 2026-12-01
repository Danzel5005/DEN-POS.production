import { describe, expect, it } from "vitest";
import { isCashPaymentName } from "./payments.js";

describe("isCashPaymentName", () => {
  it.each(["Cash", "CASH", " cash ", "Tunai", "TUNAI", " tunai "])("matches cash label %s", (name) => {
    expect(isCashPaymentName(name)).toBe(true);
  });

  it.each(["Cashless", "Tunai QR", "QRIS", "", null, undefined])("does not match other names %s", (name) => {
    expect(isCashPaymentName(name)).toBe(false);
  });
});
