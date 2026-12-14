import { createRequire } from "node:module";
import { afterEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const {
  THEME_PRESETS,
  DEFAULT_PRESET,
  STORAGE_KEY,
  normalizePreset,
  normalizeColorScheme,
  getThemeClass,
  getChromePalette,
  getStoredThemePreset,
  setStoredThemePreset,
  setSystemColorScheme,
  subscribeThemeChange,
  syncNativeChrome,
  applyPageTheme,
} = require("../../apps/miniprogram/lib/theme.js") as {
  THEME_PRESETS: Array<{ id: string; label: string; description: string }>;
  DEFAULT_PRESET: string;
  STORAGE_KEY: string;
  normalizePreset: (value: unknown) => string;
  normalizeColorScheme: (value: unknown) => string;
  getThemeClass: (preset?: unknown, colorScheme?: unknown) => string;
  getChromePalette: (
    preset?: unknown,
    colorScheme?: unknown,
  ) => {
    bg: string;
    navBg: string;
    navFg: string;
    tabBg: string;
    tabBorder: string;
    tabColor: string;
    tabSelectedColor: string;
  };
  getStoredThemePreset: () => string;
  setStoredThemePreset: (preset: string) => string;
  setSystemColorScheme: (theme: string) => string;
  subscribeThemeChange: (
    listener: (state: {
      themePreset: string;
      colorScheme: string;
      themeClass: string;
    }) => void,
  ) => () => void;
  syncNativeChrome: (
    preset: string,
    colorScheme: string,
    isTabPage?: boolean,
  ) => void;
  applyPageTheme: (
    page: { setData: (data: Record<string, unknown>) => void },
    options?: { isTabPage?: boolean; forceChromeSync?: boolean },
  ) => { themePreset: string; colorScheme: string; themeClass: string };
};

describe("miniprogram theme system (Web dual-preset parity)", () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).wx;
    delete (globalThis as Record<string, unknown>).getCurrentPages;
    setSystemColorScheme("light");
  });

  it("exposes default cool cyan-teal and solar-dusk presets with default fallback", () => {
    expect(DEFAULT_PRESET).toBe("default");
    expect(THEME_PRESETS.map((p) => p.id)).toEqual(["default", "solar-dusk"]);
    expect(normalizePreset("solar-dusk")).toBe("solar-dusk");
    expect(normalizePreset("default")).toBe("default");
    expect(normalizePreset("unknown")).toBe("default");
    expect(normalizePreset(undefined)).toBe("default");
  });

  it("normalizes color scheme and composes root theme classes", () => {
    expect(normalizeColorScheme("dark")).toBe("dark");
    expect(normalizeColorScheme("light")).toBe("light");
    expect(normalizeColorScheme(undefined)).toBe("light");

    expect(getThemeClass("default", "light")).toBe("theme-default theme-light");
    expect(getThemeClass("default", "dark")).toBe("theme-default theme-dark");
    expect(getThemeClass("solar-dusk", "light")).toBe(
      "theme-solar-dusk theme-light",
    );
    expect(getThemeClass("solar-dusk", "dark")).toBe(
      "theme-solar-dusk theme-dark",
    );
  });

  it("returns Web-aligned native navigation bar and tabBar chrome palettes for all 4 combinations", () => {
    const defLight = getChromePalette("default", "light");
    expect(defLight.navBg).toBe("#f7fbfc");
    expect(defLight.navFg).toBe("#000000");
    expect(defLight.tabSelectedColor).toBe("#007b9d");

    const defDark = getChromePalette("default", "dark");
    expect(defDark.navBg).toBe("#09141a");
    expect(defDark.navFg).toBe("#ffffff");
    expect(defDark.tabSelectedColor).toBe("#3bb9d8");

    const warmLight = getChromePalette("solar-dusk", "light");
    expect(warmLight.navBg).toBe("#fcf7ef");
    expect(warmLight.navFg).toBe("#000000");
    expect(warmLight.tabSelectedColor).toBe("#d45e00");

    const warmDark = getChromePalette("solar-dusk", "dark");
    expect(warmDark.navBg).toBe("#1d1007");
    expect(warmDark.navFg).toBe("#ffffff");
    expect(warmDark.tabSelectedColor).toBe("#f4a441");
  });

  it("persists preset via wx storage, deduplicates notifications, and syncs native chrome on active pages", () => {
    const store = new Map<string, string>();
    const setNavigationBarColor = vi.fn();
    const setBackgroundColor = vi.fn();
    const setTabBarStyle = vi.fn();

    (globalThis as Record<string, unknown>).wx = {
      getStorageSync: (k: string) => store.get(k),
      setStorageSync: (k: string, v: string) => store.set(k, v),
      setNavigationBarColor,
      setBackgroundColor,
      setTabBarStyle,
    };

    const listener = vi.fn();
    const unsub = subscribeThemeChange(listener);

    expect(getStoredThemePreset()).toBe("default");
    setStoredThemePreset("solar-dusk");
    expect(store.get(STORAGE_KEY)).toBe("solar-dusk");
    expect(listener).toHaveBeenCalledTimes(1);

    // Repeating same preset does not re-notify
    setStoredThemePreset("solar-dusk");
    expect(listener).toHaveBeenCalledTimes(1);

    // Switching system scheme to dark notifies once and deduplicates repeats
    setSystemColorScheme("dark");
    setSystemColorScheme("dark");
    expect(listener).toHaveBeenCalledTimes(2);
    unsub();

    // Active page updates data and syncs native chrome; background page skips chrome sync
    const activePage = { setData: vi.fn() };
    const bgPage = { setData: vi.fn() };
    (globalThis as Record<string, unknown>).getCurrentPages = () => [
      bgPage,
      activePage,
    ];

    applyPageTheme(bgPage, { isTabPage: true });
    expect(bgPage.setData).toHaveBeenCalledWith({
      themePreset: "solar-dusk",
      colorScheme: "dark",
      themeClass: "theme-solar-dusk theme-dark",
    });
    expect(setNavigationBarColor).not.toHaveBeenCalled();

    applyPageTheme(activePage, { isTabPage: true });
    expect(setNavigationBarColor).toHaveBeenCalledWith(
      expect.objectContaining({
        frontColor: "#ffffff",
        backgroundColor: "#1d1007",
      }),
    );
    expect(setBackgroundColor).toHaveBeenCalledWith(
      expect.objectContaining({ backgroundColor: "#1d1007" }),
    );
    expect(setTabBarStyle).toHaveBeenCalledWith(
      expect.objectContaining({ selectedColor: "#f4a441" }),
    );

    // Non-tab page skips setTabBarStyle
    setTabBarStyle.mockClear();
    syncNativeChrome("default", "light", false);
    expect(setTabBarStyle).not.toHaveBeenCalled();
  });
});
