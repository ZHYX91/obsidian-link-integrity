import { describe, expect, it, vi } from "vitest";

import {
  moveHorizontalTabIndex,
  revealHorizontalTab,
} from "../../src/ui/tab-navigation";

function tabKey(key: string) {
  return { key, defaultPrevented: false, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false };
}

describe("tab navigation", () => {
  it.each(["defaultPrevented", "altKey", "ctrlKey", "metaKey", "shiftKey"] as const)(
    "leaves %s keyboard navigation to the caller",
    (flag) => {
      for (const key of ["ArrowLeft", "ArrowRight", "Home", "End"]) {
        expect(moveHorizontalTabIndex(0, { ...tabKey(key), [flag]: true }, 3, "ltr")).toBeNull();
      }
    },
  );

  it("uses visual arrow direction in LTR and RTL", () => {
    expect(moveHorizontalTabIndex(0, tabKey("ArrowRight"), 3, "ltr")).toBe(1);
    expect(moveHorizontalTabIndex(0, tabKey("ArrowRight"), 3, "rtl")).toBe(2);
    expect(moveHorizontalTabIndex(1, tabKey("Home"), 3, "rtl")).toBe(0);
    expect(moveHorizontalTabIndex(1, tabKey("End"), 3, "ltr")).toBe(2);
  });

  it.each(["ltr", "rtl"] as const)(
    "delegates clipped-tab reveal to the browser in %s layouts",
    (direction) => {
      const tabList = document.createElement("div");
      const tab = document.createElement("button");
      tabList.dir = direction;
      tabList.scrollLeft = direction === "rtl" ? -120 : 120;
      tabList.append(tab);
      document.body.append(tabList);
      const scrollIntoView = vi.fn();
      Object.defineProperty(tab, "scrollIntoView", {
        configurable: true,
        value: scrollIntoView,
      });

      revealHorizontalTab(tab, true);

      expect(scrollIntoView).toHaveBeenCalledWith({
        block: "nearest",
        inline: "nearest",
      });
      expect(document.activeElement).toBe(tab);
      // The helper must not normalize Chromium's negative RTL scrollLeft model.
      expect(tabList.scrollLeft).toBe(direction === "rtl" ? -120 : 120);
      tabList.remove();
    },
  );

  it("falls back to native focus when scrollIntoView is unavailable", () => {
    const tab = document.createElement("button");
    document.body.append(tab);
    Object.defineProperty(tab, "scrollIntoView", {
      configurable: true,
      value: undefined,
    });

    revealHorizontalTab(tab, true);

    expect(document.activeElement).toBe(tab);
    tab.remove();
  });
});
