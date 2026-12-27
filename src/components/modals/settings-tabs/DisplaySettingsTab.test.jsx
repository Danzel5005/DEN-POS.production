import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DisplaySettingsTab } from "./DisplaySettingsTab.jsx";

describe("DisplaySettingsTab", () => {
  it("menandai ukuran yang tersimpan", () => {
    const markup = renderToStaticMarkup(createElement(DisplaySettingsTab, { settingsH: { settings: { uiScale: 1.15 } } }));
    expect(markup).toMatch(/aria-pressed="true"[^>]*>Besar[^<]*(<!-- -->[^<]*)*115/);
    expect(markup.match(/aria-pressed="true"/g)).toHaveLength(1);
  });
});
