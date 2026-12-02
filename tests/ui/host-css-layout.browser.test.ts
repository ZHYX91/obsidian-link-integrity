import { execFile } from "node:child_process";
import { constants } from "node:fs";
import {
  access,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";

import { build } from "esbuild";
import { beforeAll, describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);
const PROJECT_ROOT = path.resolve(import.meta.dirname, "../..");
const LAYOUT_RESULT_PATTERN = /<pre id="layout-results">([^<]+)<\/pre>/u;
const CHROMIUM_TIMEOUT_MS = 45_000;

interface SidebarFocusMeasurements {
  readonly focusedBefore: boolean;
  readonly focusedAfter: boolean;
  readonly mainRealmElement: boolean;
  readonly ownerRealmElement: boolean;
  readonly replaced: boolean;
  readonly updatedLocation: boolean;
  readonly toolbarFocus: readonly boolean[];
  readonly filterFocus: readonly boolean[];
  readonly categoryStaysOpen: boolean;
}

interface LayoutMeasurements {
  readonly bodyHints: {
    readonly marked: readonly { readonly line: string; readonly style: string; readonly color: string }[];
    readonly native: { readonly style: string; readonly color: string };
    readonly virtual: { readonly style: string; readonly color: string };
  };
  readonly dialog: { readonly scrollable: boolean; readonly footerVisibleAfterScroll: boolean };
  readonly checkbox: {
    readonly height: number;
    readonly targetHeight: number;
    readonly targetWidth: number;
    readonly width: number;
  };
  readonly customSetting: {
    readonly bodyHeight: number;
    readonly hiddenRowHeight: number;
    readonly hiddenRetryHeight: number;
  };
  readonly expectedToggle: { readonly labelWidth: number; readonly badgeOnNextLine: boolean };
  readonly restoredTab: readonly {
    readonly initialClip: number;
    readonly narrowedClip: number;
    readonly settledClip: number;
    readonly manualClip: number;
  }[];
  readonly statusContrast: readonly number[];
  readonly scanRecovery: readonly { readonly messageWidth: number; readonly wrapped: boolean; readonly fits: boolean }[];
  readonly folderAction: {
    readonly height: number;
    readonly width: number;
  };
  readonly narrow: {
    readonly clientWidth: number;
    readonly scrollWidth: number;
  };
  readonly result: {
    readonly badgeWidth: number;
    readonly clientHeight: number;
    readonly lineOverlap: boolean;
    readonly mainWidth: number;
    readonly rowClientWidth: number;
    readonly rowScrollWidth: number;
    readonly scrollHeight: number;
  };
  readonly rtl: {
    readonly paddingInlineEnd: number;
    readonly paddingInlineStart: number;
  };
  readonly rule: {
    readonly clientWidth: number;
    readonly scrollWidth: number;
  };
  readonly settingsTabs: {
    readonly visibleUnderline: number;
    readonly background: string;
    readonly borderRadius: string;
    readonly clientWidth: number;
    readonly minHeight: number;
    readonly scrollWidth: number;
    readonly shadow: string;
  };
  readonly sidebarFocus: {
    readonly main: SidebarFocusMeasurements;
    readonly secondary: SidebarFocusMeasurements;
  };
  readonly summaryDisplay: string;
  readonly measuredSelectOverflow: number;
  readonly largeTextOverflow: number[];
  readonly dropdownLayout: Record<"first" | "redrawn" | "migrated",
    readonly { value: string; width: number; labelWidth: number }[]>;
  readonly surfaces: {
    readonly resultBackground: string;
    readonly resultShadow: string;
    readonly tabBackground: string;
    readonly tabShadow: string;
  };
  readonly viewToggle: {
    readonly groupWidth: number;
    readonly listWidth: number;
  };
}

describe("Obsidian host CSS layout contract", () => {
  let measurements: LayoutMeasurements;

  beforeAll(async () => {
    measurements = await renderLayoutMeasurements();
  }, CHROMIUM_TIMEOUT_MS + 15_000);

  it("keeps the stale scan message readable in both default host palettes", () => {
    expect(measurements.statusContrast).toHaveLength(2);
    for (const ratio of measurements.statusContrast) expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps scan errors and retry readable at large text sizes in both writing directions", () => {
    expect(measurements.scanRecovery).toHaveLength(3);
    for (const result of measurements.scanRecovery.slice(0, 2)) {
      expect(result).toMatchObject({ wrapped: true, fits: true });
      expect(result.messageWidth).toBeGreaterThan(170);
    }
    expect(measurements.scanRecovery[2]).toMatchObject({ wrapped: false, fits: true });
  });

  it("follows the restored settings tab when an automatic scroll arrives after the pane narrows", () => {
    expect(measurements.restoredTab).toHaveLength(2);
    for (const tab of measurements.restoredTab) {
      expect(tab.initialClip).toBeLessThanOrEqual(1);
      expect(tab.narrowedClip).toBeGreaterThan(1);
      expect(tab.settledClip).toBeLessThanOrEqual(1);
      expect(tab.manualClip).toBeGreaterThan(1);
    }
  });

  it("keeps warning waves above native unresolved and hover rules without styling unmarked links", () => {
    expect(measurements.bodyHints.marked).toHaveLength(4);
    for (const hint of measurements.bodyHints.marked) {
      expect(hint).toEqual({ line: "underline", style: "wavy", color: "rgb(220, 53, 69)" });
    }
    expect(measurements.bodyHints.native).toEqual({ style: "solid", color: "rgb(109, 140, 255)" });
    expect(measurements.bodyHints.virtual).toEqual(measurements.bodyHints.native);
  });

  it("keeps the rule editor scrollable and its actions reachable in a short window", () => {
    expect(measurements.dialog.scrollable).toBe(true);
    expect(measurements.dialog.footerVisibleAfterScroll).toBe(true);
  });

  it("keeps multi-line result content inside its row", () => {
    expect(measurements.result.lineOverlap).toBe(false);
    expect(measurements.result.scrollHeight).toBeLessThanOrEqual(
      measurements.result.clientHeight,
    );
    expect(measurements.result.rowScrollWidth).toBeLessThanOrEqual(
      measurements.result.rowClientWidth,
    );
    expect(measurements.result.badgeWidth).toBeLessThanOrEqual(
      measurements.result.mainWidth,
    );
  });

  it("keeps the host's hidden dropdown measurement out of a narrow panel's scroll area", () => {
    expect(measurements.measuredSelectOverflow).toBeLessThanOrEqual(1);
  });

  it("wraps large localized setting names, format labels and rule fields inside a narrow pane", () => {
    for (const excess of measurements.largeTextOverflow) expect(excess).toBeLessThanOrEqual(1);
  });

  it("preserves square host checkboxes and disclosure markers", () => {
    expect(Math.abs(
      measurements.checkbox.width - measurements.checkbox.height,
    )).toBeLessThanOrEqual(1);
    expect(measurements.checkbox.width).toBeLessThanOrEqual(24);
    expect(measurements.checkbox.targetHeight).toBeGreaterThanOrEqual(34);
    expect(measurements.checkbox.targetWidth).toBeGreaterThanOrEqual(34);
    expect(measurements.summaryDisplay).toBe("list-item");
  });

  it("keeps declarative custom settings content-sized in a vertical host row", () => {
    expect(measurements.customSetting.bodyHeight).toBeLessThan(100);
  });

  it("honors hidden save status and retry controls above host display rules", () => {
    expect(measurements.customSetting.hiddenRowHeight).toBe(0);
    expect(measurements.customSetting.hiddenRetryHeight).toBe(0);
  });

  it("keeps the expected-isolation label readable beside a full-text count", () => {
    expect(measurements.expectedToggle.labelWidth).toBeGreaterThan(measurements.narrow.clientWidth * 0.75);
    expect(measurements.expectedToggle.badgeOnNextLine).toBe(true);
  });

  it("keeps folder actions comfortably tappable without coarse-pointer detection", () => {
    expect(measurements.folderAction.height).toBeGreaterThanOrEqual(44);
    expect(measurements.folderAction.width).toBeGreaterThanOrEqual(44);
  });

  it("keeps flat plugin surfaces above the host button defaults", () => {
    expect(measurements.surfaces.resultBackground).toBe("rgba(0, 0, 0, 0)");
    expect(measurements.surfaces.resultShadow).toBe("none");
    expect(measurements.surfaces.tabBackground).toBe("rgba(0, 0, 0, 0)");
    expect(measurements.surfaces.tabShadow).toBe("none");
    expect(measurements.settingsTabs.background).toBe("rgba(0, 0, 0, 0)");
    expect(measurements.settingsTabs.shadow).toBe("none");
    expect(measurements.settingsTabs.borderRadius).toBe("0px");
  });

  it("keeps both selected underline pixels inside the tab scrollport", () => {
    expect(measurements.settingsTabs.visibleUnderline).toBe(2);
  });

  it("keeps settings tabs scrollable and comfortably sized", () => {
    expect(measurements.settingsTabs.scrollWidth).toBeGreaterThan(
      measurements.settingsTabs.clientWidth,
    );
    expect(measurements.settingsTabs.minHeight).toBeGreaterThanOrEqual(34);
  });

  it.each(["first", "redrawn", "migrated"] as const)(
    "shows both selected dropdown labels in the %s settings panel",
    (state) => {
      const controls = measurements.dropdownLayout[state];
      expect(controls.map(({ value }) => value)).toEqual(["auto", "isolated-files"]);
      for (const control of controls) expect(control.width + 1).toBeGreaterThanOrEqual(control.labelWidth);
    },
  );

  it("contains narrow sidebar and body-mounted rule editor content", () => {
    expect(measurements.narrow.scrollWidth).toBeLessThanOrEqual(
      measurements.narrow.clientWidth,
    );
    expect(measurements.rule.clientWidth).toBeGreaterThan(0);
    expect(measurements.rule.scrollWidth).toBeLessThanOrEqual(
      measurements.rule.clientWidth,
    );
  });

  it("gives grouped and list view segments equal width", () => {
    expect(Math.abs(
      measurements.viewToggle.groupWidth - measurements.viewToggle.listWidth,
    )).toBeLessThanOrEqual(1);
  });

  it("uses logical indentation for RTL file formats", () => {
    expect(measurements.rtl.paddingInlineStart).toBeGreaterThan(
      measurements.rtl.paddingInlineEnd,
    );
  });

  it("keeps focus on sidebar view, grouping, sort and mode controls in each window", () => {
    for (const result of Object.values(measurements.sidebarFocus)) {
      expect(result.toolbarFocus).toEqual([true, true, true, true, true, true, true]);
      expect(result.filterFocus).toEqual([true, true, true, true]);
      expect(result.categoryStaysOpen).toBe(true);
    }
  });

  it("restores result focus after a location update in another window realm", () => {
    expect(measurements.sidebarFocus.main.mainRealmElement).toBe(true);
    expect(measurements.sidebarFocus.secondary.mainRealmElement).toBe(false);
    for (const result of Object.values(measurements.sidebarFocus)) {
      expect(result.ownerRealmElement).toBe(true);
      expect(result.focusedBefore).toBe(true);
      expect(result.replaced).toBe(true);
      expect(result.updatedLocation).toBe(true);
      expect(result.focusedAfter).toBe(true);
    }
  });
});

async function renderLayoutMeasurements(): Promise<LayoutMeasurements> {
  const chromePath = await findChromeExecutable();
  if (chromePath === null) {
    throw new Error(
      "Chrome or Chromium is required for the host CSS layout contract. " +
      "Set LINK_INTEGRITY_CHROME_PATH to its executable.",
    );
  }
  const pluginCss = await readFile(path.join(PROJECT_ROOT, "styles.css"), "utf8");
  const sidebarFocusProbe = await buildSidebarFocusProbe();
  const tempDirectory = await mkdtemp(path.join(os.tmpdir(), "link-integrity-layout-"));
  const htmlPath = path.join(tempDirectory, "layout.html");
  const profilePath = path.join(tempDirectory, "profile");
  let outcome: { measurements: LayoutMeasurements } | { error: unknown };
  try {
    await writeFile(htmlPath, createLayoutDocument(pluginCss, sidebarFocusProbe), "utf8");
    const { stdout, stderr } = await execFileAsync(chromePath, [
      "--headless=new",
      "--disable-background-networking",
      "--disable-component-update",
      "--disable-dev-shm-usage",
      "--disable-extensions",
      "--disable-gpu",
      "--no-first-run",
      "--no-sandbox",
      `--user-data-dir=${profilePath}`,
      "--dump-dom",
      pathToFileURL(htmlPath).href,
    ], { maxBuffer: 4 * 1024 * 1024, timeout: CHROMIUM_TIMEOUT_MS });
    const match = LAYOUT_RESULT_PATTERN.exec(stdout);
    if (match?.[1] === undefined) {
      throw new Error(`Chromium did not emit layout measurements:\n${stdout.slice(0, 1_000)}\n${stderr.slice(-2_000)}`);
    }
    outcome = { measurements: JSON.parse(match[1]) as LayoutMeasurements };
  } catch (error) {
    outcome = { error };
  }
  try {
    // Chromium subprocesses can still be finishing writes to the profile.
    await rm(tempDirectory, { force: true, recursive: true, maxRetries: 5, retryDelay: 100 });
  } catch (cleanupError) {
    if ("error" in outcome) {
      throw new AggregateError(
        [outcome.error, cleanupError],
        "Chromium layout measurement and temporary profile cleanup failed",
      );
    }
    throw cleanupError;
  }
  if ("error" in outcome) throw outcome.error;
  return outcome.measurements;
}

async function findChromeExecutable(): Promise<string | null> {
  const candidates = [
    process.env.LINK_INTEGRITY_CHROME_PATH,
    process.env.CHROME_PATH,
    process.platform === "win32"
      ? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"
      : undefined,
    process.platform === "win32"
      ? "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"
      : undefined,
    process.platform === "darwin"
      ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
      : undefined,
    process.platform === "darwin"
      ? "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"
      : undefined,
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ];
  for (const candidate of candidates) {
    if (candidate === undefined || candidate.length === 0) continue;
    try {
      await access(candidate, constants.X_OK);
      return candidate;
    } catch {
      // Try the next supported browser location.
    }
  }
  return null;
}

async function buildSidebarFocusProbe(): Promise<string> {
  const result = await build({
    alias: { obsidian: path.join(PROJECT_ROOT, "tests/mocks/layout-setting.ts") },
    bundle: true,
    format: "iife",
    logLevel: "silent",
    stdin: {
      contents: `
import { mountSidebar } from "./src/ui/sidebar/mount";
import { createSidebarViewModel } from "./src/ui/sidebar/view-model";
import { createTranslator } from "./src/shared/i18n";
import { createDefaultSettings } from "./src/shared/settings";
import { renderImperativeSettings } from "./src/ui/settings/render";
import { renderCustomSetting } from "./src/ui/settings/custom-sections";
import { addSettingsTabArrows } from "./src/ui/settings-tab-arrows";
const state = {
  activeTab: "broken-links", search: "", brokenView: "list", brokenGrouping: "target",
  brokenSort: "count", isolatedView: "list", isolatedSort: "path", isolatedMode: "isolated",
  showExpectedIsolated: false, selectedFormatFamilyIds: new Set(["markdown"]),
  brokenResultOffset: 0, isolatedResultOffset: 0, expandedBrokenFolderPaths: new Set(),
};
const translator = createTranslator("en", "en");
function measureFocus(document) {
  const container = document.createElement("div");
  document.body.append(container);
  let currentState = state;
  const options = (line) => {
    const snapshot = {
      status: { state: "ready", current: 1, total: 1, errorMessage: null },
      brokenLinksKnown: true, isolatedFilesKnown: true,
      isolatedFiles: [], noIncomingFiles: [],
      brokenLinks: [{
        id: "missing", sourcePath: "A.md", targetText: "Missing", resolvedTargetPath: null,
        rawText: "[[Missing]]", context: "[[Missing]]", reason: "missing-file",
        location: { line, column: 0, property: null, canvasNodeId: null },
      }],
    };
    return {
      model: createSidebarViewModel(snapshot, currentState), state: currentState, translator,
      navigation: { openBrokenLink() {}, openFile() {}, rebuildIndex() {} },
      fileTypeCategories: [{ id: "notes", label: "Notes", formats: [{ id: "markdown", label: "Markdown", extensions: ["md"] }] }], defaultFormatFamilyIds: new Set(["markdown"]),
      allowNoIncomingFilter: true, onStateChange(next) { currentState = next; mount.update(options(line)); },
    };
  };
  const mount = mountSidebar(container, options(0));
  const oldButton = container.querySelector(".link-integrity-result-main");
  oldButton.focus();
  const focusedBefore = document.activeElement === oldButton;
  const mainRealmElement = oldButton instanceof HTMLElement;
  const ownerRealmElement = oldButton instanceof document.defaultView.HTMLElement;
  mount.update(options(42));
  const newButton = container.querySelector(".link-integrity-result-main");
  const result = {
    focusedBefore, mainRealmElement, ownerRealmElement,
    focusedAfter: document.activeElement === newButton,
    toolbarFocus: [], filterFocus: [],
    replaced: newButton !== oldButton,
    updatedLocation: container.textContent.includes("L43"),
  };
  function interact(selector, value, focus = result.toolbarFocus) {
    const control = container.querySelector(selector);
    control.focus();
    if (value === undefined) control.click();
    else {
      control.value = value;
      control.dispatchEvent(new document.defaultView.Event("change", { bubbles: true }));
    }
    focus.push(document.activeElement === container.querySelector(selector));
  }
  interact(".link-integrity-grouping-control > button");
  interact(".link-integrity-grouping-choice select", "source");
  interact(".link-integrity-toolbar-compact-select select", "path");
  interact(".link-integrity-toolbar-view-toggle > button:last-child");
  container.querySelector('[data-sidebar-tab="isolated-files"]').click();
  interact(".link-integrity-toolbar-view-toggle > button:last-child");
  interact(".link-integrity-toolbar > select", "no-incoming");
  interact(".link-integrity-toolbar-view-toggle > button:first-child");
  interact(".link-integrity-advanced-toggle input", undefined, result.filterFocus);
  container.querySelector(".link-integrity-temporary-filter").open = true;
  const category = ".link-integrity-file-type-category";
  container.querySelector(category).open = true;
  interact(category + " .link-integrity-file-format input", undefined, result.filterFocus);
  result.categoryStaysOpen = container.querySelector(category).open;
  interact(category + " summary input", undefined, result.filterFocus);
  interact(".link-integrity-file-types-actions button:nth-child(2)", undefined, result.filterFocus);
  mount.dispose();
  container.remove();
  return result;
}
const main = measureFocus(document);
const iframe = document.createElement("iframe");
document.body.append(iframe);
const secondary = measureFocus(iframe.contentDocument);
// Use a real viewport just above the mobile media query and the actual portal,
// which is mounted in the document body outside the settings container.
iframe.style.border = "0";
iframe.width = "601";
iframe.height = "600";
const frameDoc = iframe.contentDocument;
frameDoc.documentElement.style.fontSize = "18px";
for (const style of document.querySelectorAll("head > style")) frameDoc.head.append(style.cloneNode(true));
const ruleHost = frameDoc.body.appendChild(frameDoc.createElement("div"));
const ruleTranslator = createTranslator("ru", "en");
let nextRuleId = 0;
const closeRules = renderCustomSetting(ruleHost, "expected-isolation-rules", {
  settings: createDefaultSettings(), translator: ruleTranslator, writeProtected: false,
  createId: () => String(++nextRuleId), onSettingsChange() {},
});
function clickRuleButton(root, key) {
  Array.from(root.querySelectorAll("button")).find(button => button.textContent === ruleTranslator.t(key)).click();
}
clickRuleButton(ruleHost, "settings.expected.addRule");
const rulePanel = frameDoc.querySelector('[role="dialog"]');
clickRuleButton(rulePanel, "settings.expected.namingPatterns");
const pattern = rulePanel.querySelector(".link-integrity-rule-pattern");
const kind = pattern.querySelector("select");
kind.value = "regex";
kind.dispatchEvent(new iframe.contentWindow.Event("change", { bubbles: true }));
window.ruleLayout = { clientWidth: pattern.clientWidth, scrollWidth: pattern.scrollWidth };
closeRules();
ruleHost.remove();
const dropdownCss = \`
  .setting-item-control select.dropdown { appearance:none; box-sizing:border-box;
    padding-inline:10px 32px; width:var(--dropdown-fitted-width, auto); }
  .setting-item-control select.is-measuring { position:absolute; visibility:hidden; width:max-content!important; max-width:none!important; }
\`;
for (const doc of [document, iframe.contentDocument]) {
  const style = doc.createElement("style"); style.textContent = dropdownCss; doc.head.append(style);
}
const surface = document.createElement("div"); document.body.append(surface);
const settings = createDefaultSettings();
settings.general.defaultSidebarTab = "isolated-files";
const context = { settings, translator: createTranslator("zh-CN", "zh-CN"),
  writeProtected: false, createId: kind => kind, onSettingsChange() {} };
function render(activeTab = "general") {
  return renderImperativeSettings(surface, context, { activeTab, onSelectTab() {} });
}
function widths() {
  return Array.from(surface.querySelectorAll("select.dropdown:not(.is-measuring)"), select => {
    const label = select.nextElementSibling;
    label.replaceChildren(select.selectedOptions[0].cloneNode(true));
    return {value:select.value, width:select.getBoundingClientRect().width, labelWidth:label.offsetWidth};
  });
}
let close = render();
window.dropdownLayout = { first: widths() };
surface.style.width = "260px";
const measuring = surface.querySelector("select.is-measuring");
measuring.style.fontSize = "27px";
measuring.replaceChildren(new Option("Связи, сгруппированные по целевому файлу"));
measuring.closest(".setting-item").style.cssText = "position:relative; padding:16px";
const controls = measuring.parentElement;
controls.style.cssText = "width:100%;display:flex;justify-content:flex-start";
const narrowPanel = surface.querySelector('[role="tabpanel"]');
window.measuredSelectOverflow = narrowPanel.scrollWidth - narrowPanel.clientWidth;
surface.style.removeProperty("width");
close();
render("broken-links")();
close = render();
window.dropdownLayout.redrawn = widths();
close();
surface.hidden = true;
close = render();
iframe.contentDocument.body.append(surface);
surface.hidden = false;
window.dropdownLayout.migrated = widths();
close();
surface.remove();
iframe.remove();
window.sidebarFocus = { main, secondary };
window.restoredTab = ["ltr", "rtl"].map((direction) => {
  const pane = document.createElement("section");
  pane.className = "link-integrity-settings";
  pane.dir = direction;
  pane.style.width = "379px";
  const tabs = document.createElement("div");
  tabs.className = "link-integrity-settings-tabs";
  const labels = [72, 197, 218].map((width, index) => {
    const button = document.createElement("button");
    button.className = "link-integrity-settings-tab";
    button.style.inlineSize = width + "px";
    button.setAttribute("role", "tab");
    button.setAttribute("aria-selected", String(index === 2));
    tabs.append(button);
    return button;
  });
  pane.append(tabs);
  document.body.append(pane);
  const cleanup = addSettingsTabArrows(tabs, direction, "Earlier", "More");
  function clip() {
    const viewport = tabs.getBoundingClientRect();
    const selected = labels[2].getBoundingClientRect();
    return Math.max(0, viewport.left - selected.left) + Math.max(0, selected.right - viewport.right);
  }
  const initialClip = clip();
  // Adding the contents drives the native pane's scrollbar and narrows the
  // strip before the scroll event from the initial reveal is delivered.
  pane.style.width = "364px";
  const narrowedClip = clip();
  tabs.dispatchEvent(new Event("scroll"));
  window.dispatchEvent(new Event("resize"));
  const settledClip = clip();
  tabs.dispatchEvent(new Event("scroll"));
  tabs.scrollLeft = 0;
  tabs.dispatchEvent(new Event("scroll"));
  pane.style.width = "351px";
  window.dispatchEvent(new Event("resize"));
  const manualClip = clip();
  cleanup();
  pane.remove();
  return { initialClip, narrowedClip, settledClip, manualClip };
});
`,
      resolveDir: PROJECT_ROOT,
      sourcefile: "sidebar-focus-probe.ts",
      loader: "ts",
    },
    write: false,
  });
  return result.outputFiles[0]!.text;
}

function createLayoutDocument(pluginCss: string, sidebarFocusProbe: string): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
:root {
  --background-modifier-border: #3d444d;
  --background-modifier-border-hover: #4b535d;
  --background-modifier-hover: #343b44;
  --background-primary: #171b21;
  --button-radius: 5px;
  --checkbox-border-color: #888;
  --checkbox-radius: 3px;
  --checkbox-size: 18px;
  --color-cyan: #53c9d8;
  --color-orange: #f0a54a;
  --font-monospace: monospace;
  --font-interface: sans-serif;
  --font-normal: 400;
  --font-ui-medium: 16px;
  --font-ui-small: 14px;
  --font-ui-smaller: 12px;
  --input-font-weight: 400;
  --input-height: 30px;
  --input-shadow: 0 1px 2px #0008;
  --input-shadow-hover: 0 1px 3px #000a;
  --interactive-accent: #6d8cff;
  --interactive-hover: #3a424d;
  --interactive-normal: #303741;
  --line-height-tight: 1.25;
  --radius-s: 4px;
  --size-2-1: 2px;
  --size-2-2: 4px;
  --size-2-3: 6px;
  --size-4-1: 4px;
  --size-4-2: 8px;
  --size-4-3: 12px;
  --size-4-4: 16px;
  --size-4-5: 20px;
  --size-4-6: 24px;
  --size-4-8: 32px;
  --text-faint: #7f8792;
  --text-error: #dc3545;
  --text-muted: #a5aeb9;
  --text-normal: #e6e9ed;
  --text-on-accent: white;
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--background-primary); color: var(--text-normal); }
button {
  display: inline-flex;
  height: var(--input-height);
  align-items: center;
  justify-content: center;
  padding: var(--size-4-1) var(--size-4-3);
  border: 0;
  border-radius: var(--button-radius);
  background: transparent;
  color: inherit;
  font: inherit;
  white-space: nowrap;
}
button:not(.clickable-icon) {
  background-color: var(--interactive-normal);
  box-shadow: var(--input-shadow);
}
input[type="checkbox"] {
  width: var(--checkbox-size);
  height: var(--checkbox-size);
  padding: 0;
  margin: 0 6px 0 0;
  border: 1px solid var(--checkbox-border-color);
  border-radius: var(--checkbox-radius);
  appearance: none;
}
select, input[type="text"], input[type="search"] { height: var(--input-height); }
.setting-item { display: flex; }
${pluginCss.replaceAll("</style", "<\\/style")}
/* Host selectors intentionally load after the plugin. The unresolved selectors
   retain the official specificity, including the extra hover pseudo-class. */
.markdown-rendered .internal-link.is-unresolved {
  text-decoration-line: underline;
  text-decoration-style: solid;
  text-decoration-color: var(--interactive-accent);
}
.markdown-rendered .internal-link.is-unresolved:hover {
  text-decoration-line: none;
  text-decoration-color: var(--interactive-accent);
}
</style>
</head>
<body>
<section class="link-integrity-settings" style="width:196px;font:20px sans-serif">
  <div class="link-integrity-settings-panel" id="large-settings">
    <div class="setting-item" style="flex-direction:column;align-items:flex-start">
      <div class="setting-item-info"><div class="setting-item-name" style="overflow:hidden">Standardgruppierung</div></div>
    </div>
    <div class="link-integrity-settings-custom-body" style="width:148px">
      <label class="link-integrity-rule-field"><span>Пользовательские расширения</span><textarea></textarea></label>
      <label class="link-integrity-file-format"><input type="checkbox"><span>Изображения</span></label>
    </div>
  </div>
</section>
<section class="markdown-rendered" id="body-hint-fixture">
  <a href="#" class="internal-link is-unresolved link-integrity-broken-body-hint">Missing file</a>
  <a href="#" class="internal-link link-integrity-broken-body-hint">Missing heading</a>
  <a href="#" class="internal-link link-integrity-broken-body-hint">Missing block</a>
  <a href="#" class="internal-link is-unresolved link-integrity-broken-body-hint is-probed-hover">Hovered missing file</a>
  <a href="#" class="internal-link is-unresolved" id="unmarked-native">Native unresolved</a>
  <a href="#" class="internal-link is-unresolved virtual-link-a" id="unmarked-virtual">Virtual unresolved</a>
</section>
<section class="link-integrity-sidebar" id="result-fixture" style="width: 250px">
  <ul class="link-integrity-result-list">
    <li class="link-integrity-result-row" id="result-row">
      <button class="link-integrity-result-main" id="result-main" type="button">
        <span class="link-integrity-result-path" id="result-path">Очень/длинный/путь/к/изолированному/файлу.md</span>
        <span class="link-integrity-confidence is-low" id="result-badge">Ожидаемо изолирован · содержит неработающих ссылок: 123</span>
      </button>
      <button class="link-integrity-more-button" type="button">…</button>
    </li>
  </ul>
</section>
<section class="link-integrity-sidebar" id="narrow-fixture" style="width: 220px">
  <div class="link-integrity-sidebar-root" style="container: none">
  <div class="link-integrity-tabs">
    <button class="link-integrity-tab" id="inactive-tab" type="button">Неработающие ссылки</button>
  </div>
  <div class="link-integrity-panel">
    <div class="link-integrity-status-row is-stale" id="scan-recovery" style="--font-ui-smaller: 20px">
      <div class="link-integrity-status-message">
        <div class="link-integrity-status" role="status">Результаты могут быть устаревшими</div>
        <details open><summary>Последняя ошибка</summary><div>Cannot read Projects/SyntheticFolderWithoutSpaces/Research-notes.md</div></details>
      </div>
      <button type="button" style="font-size: 20px">Проверить ещё раз</button>
    </div>
    <div class="link-integrity-toolbar">
      <div class="link-integrity-toolbar-view-toggle">
        <div class="link-integrity-grouping-control" id="group-segment">
          <button type="button">Группа · Назначение</button>
          <label class="link-integrity-grouping-choice"><span>▾</span><select><option>По цели</option></select></label>
        </div>
        <button id="list-segment" type="button">Список</button>
      </div>
    </div>
    <label class="link-integrity-advanced-toggle">
      <input id="square-checkbox" type="checkbox">
      <span id="expected-label">Show expected isolated files</span>
      <span class="link-integrity-count" id="expected-count">123 expected isolated files</span>
    </label>
    <div class="link-integrity-file-types-actions">
      <button type="button">Выбрать все</button>
      <button type="button">Очистить</button>
      <button type="button">Восстановить значения по умолчанию</button>
    </div>
    <details class="link-integrity-file-type-category">
      <summary id="category-summary">
        <label class="link-integrity-checkbox-target" id="category-checkbox-target">
          <input type="checkbox">
        </label>
        Изображения
      </summary>
    </details>
    <ul class="link-integrity-isolated-tree">
      <li><details><summary class="link-integrity-isolated-folder-summary"><span>FolderNameWithoutAnyPossibleNaturalBreak012345678901234567890123456789</span><button class="link-integrity-more-button" type="button">…</button></summary></details></li>
    </ul>
  </div>
  </div>
</section>
<section class="link-integrity-settings-custom-row" id="custom-setting-row" style="display:flex;flex-direction:column;block-size:600px;inline-size:600px">
  <div class="link-integrity-settings-custom-body" id="custom-setting-body">
    <div class="link-integrity-index-status">Results updated</div>
    <button type="button">Rebuild index</button>
  </div>
</section>
<section class="link-integrity-sidebar" dir="rtl" id="rtl-fixture" style="width: 250px">
  <div class="link-integrity-file-format-list" id="rtl-format-list">
    <label class="link-integrity-file-format"><input type="checkbox"><span>JPEG</span></label>
  </div>
</section>
<section class="link-integrity-settings" id="settings-fixture" style="width: 220px">
  <div class="setting-item link-integrity-settings-custom-row" id="hidden-save-row" hidden>
    <div class="link-integrity-settings-custom-body">Settings saved</div>
  </div>
  <div class="setting-item link-integrity-settings-custom-row">
    <div class="link-integrity-settings-custom-body"><button id="hidden-retry" hidden>Retry</button></div>
  </div>
  <div class="link-integrity-tab-frame">
    <div class="link-integrity-settings-tabs" id="settings-tabs">
      <button class="link-integrity-settings-tab" id="settings-tab" type="button">General preferences</button>
      <button class="link-integrity-settings-tab is-active" type="button">Broken links</button>
      <button class="link-integrity-settings-tab" type="button">Isolated files</button>
    </div>
  </div>
</section>
<section class="link-integrity-rule-modal-panel" style="max-block-size:260px;inline-size:400px" id="dialog-panel">
  <header><h3>Rule</h3></header>
  <div class="link-integrity-rule-modal-content" id="dialog-content">
    <div style="min-block-size:900px">Long advanced rule form</div>
    <footer class="link-integrity-rule-modal-actions" id="dialog-actions"><button>Save</button></footer>
  </div>
</section>
<pre id="layout-results"></pre>
<script>${sidebarFocusProbe}</script>
<script>
  // Force hover in this headless cascade contract. Replacing the pseudo-class
  // with a class preserves specificity and tests both actual stylesheet rules.
  for (const sheet of document.styleSheets) {
    for (const rule of sheet.cssRules) {
      if (rule.selectorText?.includes(":hover")) rule.selectorText = rule.selectorText.replaceAll(":hover", ".is-probed-hover");
    }
  }
  const decoration = (element) => {
    const style = getComputedStyle(element);
    return { line: style.textDecorationLine, style: style.textDecorationStyle, color: style.textDecorationColor };
  };
  const controlDecoration = (id) => {
    const { style, color } = decoration(document.getElementById(id));
    return { style, color };
  };
  const resultMain = document.getElementById("result-main");
  const resultRow = document.getElementById("result-row");
  const resultBadge = document.getElementById("result-badge");
  const resultPath = document.getElementById("result-path");
  const checkbox = document.getElementById("square-checkbox").getBoundingClientRect();
  const checkboxTarget = document.getElementById("category-checkbox-target").getBoundingClientRect();
  const narrow = document.getElementById("narrow-fixture");
  const rtlStyle = getComputedStyle(document.getElementById("rtl-format-list"));
  const resultStyle = getComputedStyle(resultMain);
  const tabStyle = getComputedStyle(document.getElementById("inactive-tab"));
  const groupSegment = document.getElementById("group-segment").getBoundingClientRect();
  const listSegment = document.getElementById("list-segment").getBoundingClientRect();
  const customSettingBody = document.getElementById("custom-setting-body").getBoundingClientRect();
  const folderAction = document.querySelector(".link-integrity-isolated-folder-summary > .link-integrity-more-button").getBoundingClientRect();
  const settingsTabs = document.getElementById("settings-tabs");
  const settingsTabStyle = getComputedStyle(document.getElementById("settings-tab"));
  const selectedTab = settingsTabs.querySelector(".is-active");
  const selectedBottom = selectedTab.getBoundingClientRect().bottom;
  const scrollportBottom = settingsTabs.getBoundingClientRect().top + settingsTabs.clientTop + settingsTabs.clientHeight;
  const underlineWidth = parseFloat(getComputedStyle(selectedTab).borderBlockEndWidth);
  const dialogContent = document.getElementById("dialog-content");
  dialogContent.scrollTop = dialogContent.scrollHeight;
  const dialogPanel = document.getElementById("dialog-panel").getBoundingClientRect();
  const dialogActions = document.getElementById("dialog-actions").getBoundingClientRect();
  const recovery = document.getElementById("scan-recovery").cloneNode(true);
  document.querySelector("#narrow-fixture .link-integrity-panel").append(recovery);
  const scanRecovery = [[260, "ltr"], [260, "rtl"], [600, "ltr"]].map(([width, dir]) => {
    recovery.style.width = width + "px";
    recovery.style.boxSizing = "border-box";
    recovery.dir = dir;
    const message = recovery.querySelector(".link-integrity-status-message").getBoundingClientRect();
    const retry = recovery.querySelector("button");
    return {
      messageWidth: message.width,
      wrapped: retry.getBoundingClientRect().top >= message.bottom,
      fits: recovery.scrollWidth <= recovery.clientWidth + 1 && retry.scrollWidth <= retry.clientWidth + 1,
    };
  });
  const canvas = document.createElement("canvas").getContext("2d");
  const luminance = (color) => {
    canvas.fillStyle = color;
    canvas.fillRect(0, 0, 1, 1);
    const [r, g, b] = Array.from(canvas.getImageData(0, 0, 1, 1).data, byte => {
      const channel = byte / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const statusContrast = [["#222222", "#ec7500", "#f6f6f6"], ["#dadada", "#e9973f", "#262626"]]
    .map(([normal, warning, background]) => {
      recovery.style.setProperty("--text-normal", normal);
      recovery.style.setProperty("--text-warning", warning);
      recovery.style.backgroundColor = background;
      const fg = luminance(getComputedStyle(recovery.querySelector(".link-integrity-status")).color);
      const bg = luminance(getComputedStyle(recovery).backgroundColor);
      return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
    });
  recovery.remove();
  const measurements = {
    dropdownLayout: window.dropdownLayout,
    restoredTab: window.restoredTab,
    measuredSelectOverflow: window.measuredSelectOverflow,
    largeTextOverflow: Array.from(document.querySelectorAll(
      "#large-settings, #large-settings .setting-item, #large-settings .setting-item-name, #large-settings .link-integrity-rule-field, #large-settings .link-integrity-file-format"
    ), element => element.scrollWidth - element.clientWidth),
    bodyHints: {
      marked: Array.from(document.querySelectorAll("#body-hint-fixture .link-integrity-broken-body-hint"), decoration),
      native: controlDecoration("unmarked-native"), virtual: controlDecoration("unmarked-virtual"),
    },
    sidebarFocus: window.sidebarFocus,
    dialog: {
      scrollable: dialogContent.clientHeight > 0 && dialogContent.scrollHeight > dialogContent.clientHeight,
      footerVisibleAfterScroll: dialogActions.top >= dialogPanel.top && dialogActions.bottom <= dialogPanel.bottom,
    },
    checkbox: {
      height: checkbox.height,
      targetHeight: checkboxTarget.height,
      targetWidth: checkboxTarget.width,
      width: checkbox.width,
    },
    customSetting: {
      bodyHeight: customSettingBody.height,
      hiddenRowHeight: document.getElementById("hidden-save-row").getBoundingClientRect().height,
      hiddenRetryHeight: document.getElementById("hidden-retry").getBoundingClientRect().height,
    },
    expectedToggle: {
      labelWidth: document.getElementById("expected-label").getBoundingClientRect().width,
      badgeOnNextLine: document.getElementById("expected-count").getBoundingClientRect().top >=
        document.getElementById("expected-label").getBoundingClientRect().bottom,
    },
    scanRecovery,
    statusContrast,
    folderAction: {
      height: folderAction.height,
      width: folderAction.width,
    },
    narrow: { clientWidth: narrow.clientWidth, scrollWidth: narrow.scrollWidth },
    result: {
      badgeWidth: resultBadge.getBoundingClientRect().width,
      clientHeight: resultMain.clientHeight,
      lineOverlap: resultPath.getBoundingClientRect().bottom > resultBadge.getBoundingClientRect().top,
      mainWidth: resultMain.getBoundingClientRect().width,
      rowClientWidth: resultRow.clientWidth,
      rowScrollWidth: resultRow.scrollWidth,
      scrollHeight: resultMain.scrollHeight,
    },
    rtl: {
      paddingInlineEnd: Number.parseFloat(rtlStyle.paddingInlineEnd),
      paddingInlineStart: Number.parseFloat(rtlStyle.paddingInlineStart),
    },
    rule: window.ruleLayout,
    settingsTabs: {
      background: settingsTabStyle.backgroundColor,
      borderRadius: settingsTabStyle.borderRadius,
      visibleUnderline: Math.min(selectedBottom, scrollportBottom) - (selectedBottom - underlineWidth),
      clientWidth: settingsTabs.clientWidth,
      minHeight: document.getElementById("settings-tab").getBoundingClientRect().height,
      scrollWidth: settingsTabs.scrollWidth,
      shadow: settingsTabStyle.boxShadow,
    },
    summaryDisplay: getComputedStyle(document.getElementById("category-summary")).display,
    surfaces: {
      resultBackground: resultStyle.backgroundColor,
      resultShadow: resultStyle.boxShadow,
      tabBackground: tabStyle.backgroundColor,
      tabShadow: tabStyle.boxShadow,
    },
    viewToggle: {
      groupWidth: groupSegment.width,
      listWidth: listSegment.width,
    },
  };
  document.getElementById("layout-results").textContent = JSON.stringify(measurements);
</script>
</body>
</html>`;
}
