import { describe, expect, it } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const { createCashDrawerCommand } = require("./printing.cjs");

describe("createCashDrawerCommand", () => {
  it.each([
    [0, "escp", [0x1b, 0x70, 0, 0x13, 0xfa]],
    [1, "escp", [0x1b, 0x70, 1, 0x13, 0xfa]],
    [0, "dle", [0x10, 0x14, 0x01, 0, 0x03]],
    [1, "dle", [0x10, 0x14, 0x01, 1, 0x03]],
  ])("builds %s pin command %s", (pin, command, expected) => {
    expect([...createCashDrawerCommand(pin, command)]).toEqual(expected);
  });

  it("rejects unsupported pins and command modes", () => {
    expect(() => createCashDrawerCommand(2, "escp")).toThrow(RangeError);
    expect(() => createCashDrawerCommand(0, "star")).toThrow(RangeError);
  });
});
