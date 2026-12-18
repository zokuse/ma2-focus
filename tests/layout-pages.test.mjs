import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computePageVisibilityOverrides,
  extractLayoutPages,
} from "../src/lib/layout-pages.ts";
import { MOCK_CONSOLE_LAYOUTS } from "../src/lib/mock-console-layout.ts";

describe("layout-pages", () => {
  const mmg = MOCK_CONSOLE_LAYOUTS[0];

  it("extracts Surface Utama plus top-level TouchOSC groups with control counts", () => {
    const pages = extractLayoutPages(mmg.root);
    assert.ok(pages.length >= 4);
    assert.equal(pages[0].id, "all");
    assert.equal(pages[0].label, "Surface Utama");
    assert.ok(pages[0].controlCount > 50);

    const execPage = pages.find((p) => p.id === "pop-exec-1-15");
    assert.ok(execPage);
    assert.equal(execPage.label, "Exec 1 - 14");
    assert.equal(execPage.defaultVisible, false);
    assert.ok(execPage.controlCount > 20);
  });

  it("computes visibility overrides cleanly for all vs single selected page", () => {
    const allVis = computePageVisibilityOverrides(mmg.root, "all");
    assert.equal(allVis["cmd-group"], true);
    assert.equal(allVis["pop-exec-1-15"], false);
    assert.equal(allVis["help-overlay"], false);

    const execOnly = computePageVisibilityOverrides(mmg.root, "pop-exec-1-15");
    assert.equal(execOnly["cmd-group"], false);
    assert.equal(execOnly["pop-exec-1-15"], true);
    assert.equal(execOnly["help-overlay"], false);
  });
});
