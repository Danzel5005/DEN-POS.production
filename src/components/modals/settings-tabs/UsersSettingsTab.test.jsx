import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { UsersSettingsTab } from "./UsersSettingsTab.jsx";

const base = {
  users: [{ username: "admin", nama: "Admin" }, { username: "kasir1", nama: "Budi" }],
  addUser: async () => true,
  changePassword: async () => true,
  deleteUser: async () => true,
  changeOwnPassword: async () => true,
};

describe("UsersSettingsTab", () => {
  it("merender bagian pengguna web app untuk admin", () => {
    const html = renderToStaticMarkup(<UsersSettingsTab authH={{ ...base, currentUser: { username: "admin", nama: "Admin", role: "admin" } }} />);
    expect(html).toContain("Budi");
    expect(html).toContain("Memuat pengguna web app");
  });

  it("menyembunyikan pengelolaan pengguna web app dari non-admin", () => {
    const html = renderToStaticMarkup(<UsersSettingsTab authH={{ ...base, currentUser: { username: "kasir1", nama: "Budi", role: "kasir" } }} />);
    expect(html).not.toContain("Memuat pengguna web app");
  });
});
