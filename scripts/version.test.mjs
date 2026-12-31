import { expect, it } from "vitest";
import { VERSION, highest, newer, nextVersion } from "./version.mjs";

it("mengurutkan beta di bawah versi stabilnya", () => {
  expect(newer("1.7.0", "1.7.0-beta.9")).toBe(true);
  expect(newer("1.7.0-beta.10", "1.7.0-beta.9")).toBe(true);
  expect(newer("1.7.0-beta.1", "1.6.9")).toBe(true);
  expect(newer("1.7.0", "1.7.0")).toBe(false);
  expect(highest(["1.6.6", "1.7.0-beta.2", "1.7.0-beta.1"])).toBe("1.7.0-beta.2");
  expect(VERSION.test("1.7.0-rc.1")).toBe(false);
});

it("mengusulkan nomor berikutnya sesuai jalur", () => {
  expect(nextVersion({ latest: "1.6.6", current: "1.6.6", beta: true })).toBe("1.7.0-beta.1");
  expect(nextVersion({ latest: "1.7.0-beta.1", current: "1.7.0-beta.1", beta: true })).toBe("1.7.0-beta.2");
  expect(nextVersion({ latest: "1.6.6", current: "1.7.0-beta.2", beta: false })).toBe("1.7.0");
  expect(nextVersion({ latest: "1.6.5", current: "1.6.5", beta: false })).toBe("1.6.6");
});
