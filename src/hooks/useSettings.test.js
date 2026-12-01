import { describe, expect, it } from "vitest";
import { normalizeCashDrawer } from "./useSettings.js";

describe("normalizeCashDrawer", () => {
  it("uses safe defaults for missing and invalid legacy settings", () => {
    expect(normalizeCashDrawer()).toEqual({ enabled: false, pin: 0, command: "escp", portConfirmed: false });
    expect(normalizeCashDrawer({ enabled: 1, pin: 5, command: "star", portConfirmed: "yes" }))
      .toEqual({ enabled: false, pin: 0, command: "escp", portConfirmed: false });
  });

  it("preserves only valid supported settings", () => {
    expect(normalizeCashDrawer({ enabled: true, pin: 1, command: "dle", portConfirmed: true }))
      .toEqual({ enabled: true, pin: 1, command: "dle", portConfirmed: true });
  });
});
