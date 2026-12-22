import { createRequire } from "node:module";
import { afterEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const {
  THEME_PRESETS,
  DEFAULT_PRESET,
  STORAGE_KEY,
  COLOR_MODES,
  DEFAULT_COLOR_MODE,
  COLOR_MODE_STORAGE_KEY,
  normalizePreset,
  normalizeColorScheme,
  normalizeColorMode,
  resolveEffectiveColorScheme,
  formatAppearanceSummary,
  getThemeClass,
  getChromePalette,
  getTabBarIconPaths,
  getStoredThemePreset,
  setStoredThemePreset,
  getStoredColorMode,
  setStoredColorMode,
  setSystemColorScheme,
  getThemeState,
  subscribeThemeChange,
  syncNativeChrome,
  applyPageTheme,
} = require("../../apps/miniprogram/lib/theme.js") as {
  THEME_PRESETS: Array<{ id: string; label: string; description: string }>;
  DEFAULT_PRESET: string;
  STORAGE_KEY: string;
  COLOR_MODES: Array<{ id: string; label: string }>;
  DEFAULT_COLOR_MODE: string;
  COLOR_MODE_STORAGE_KEY: string;
  normalizePreset: (value: unknown) => string;
  normalizeColorScheme: (value: unknown) => string;
  normalizeColorMode: (value: unknown) => string;
  resolveEffectiveColorScheme: (
    colorMode?: unknown,
    systemScheme?: unknown,
  ) => string;
  formatAppearanceSummary: (colorMode?: unknown, preset?: unknown) => string;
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
  getTabBarIconPaths: (
    preset?: unknown,
    colorScheme?: unknown,
  ) => Array<{
    index: number;
    iconPath: string;
    selectedIconPath: string;
  }>;
  getStoredThemePreset: () => string;
  setStoredThemePreset: (preset: string) => string;
  getStoredColorMode: () => string;
  setStoredColorMode: (mode: string) => string;
  setSystemColorScheme: (theme: string) => string;
  getThemeState: () => {
    colorMode: string;
    themePreset: string;
    colorScheme: string;
    themeClass: string;
    appearanceSummary: string;
  };
  subscribeThemeChange: (
    listener: (state: {
      colorMode: string;
      themePreset: string;
      colorScheme: string;
      themeClass: string;
      appearanceSummary: string;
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
  ) => {
    colorMode: string;
    themePreset: string;
    colorScheme: string;
    themeClass: string;
    appearanceSummary: string;
  };
};

describe("miniprogram theme system (ADR-0151 appearance & display)", () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).wx;
    delete (globalThis as Record<string, unknown>).getCurrentPages;
    setSystemColorScheme("light");
  });

  it("exposes 青灰 (default) and 暖宣 presets and 3 color modes defaulting to light", () => {
    expect(DEFAULT_PRESET).toBe("default");
    expect(THEME_PRESETS.map((p) => ({ id: p.id, label: p.label }))).toEqual([
      { id: "default", label: "青灰" },
      { id: "solar-dusk", label: "暖宣" },
    ]);
    expect(DEFAULT_COLOR_MODE).toBe("light");
    expect(COLOR_MODE_STORAGE_KEY).toBe("yunpu_color_mode");
    expect(COLOR_MODES).toEqual([
      { id: "system", label: "跟随系统" },
      { id: "light", label: "浅色模式" },
      { id: "dark", label: "深色模式" },
    ]);

    expect(normalizePreset("solar-dusk")).toBe("solar-dusk");
    expect(normalizePreset("unknown")).toBe("default");
    expect(normalizeColorMode("system")).toBe("system");
    expect(normalizeColorMode("dark")).toBe("dark");
    expect(normalizeColorMode("light")).toBe("light");
    expect(normalizeColorMode("invalid")).toBe("light");
  });

  it("resolves effective color scheme and formats appearance summary", () => {
    expect(normalizeColorScheme("dark")).toBe("dark");
    expect(normalizeColorScheme(undefined)).toBe("light");

    expect(resolveEffectiveColorScheme("light", "dark")).toBe("light");
    expect(resolveEffectiveColorScheme("dark", "light")).toBe("dark");
    expect(resolveEffectiveColorScheme("system", "dark")).toBe("dark");
    expect(resolveEffectiveColorScheme("system", "light")).toBe("light");

    expect(formatAppearanceSummary("light", "default")).toBe("浅色 · 青灰");
    expect(formatAppearanceSummary("dark", "solar-dusk")).toBe("深色 · 暖宣");
    expect(formatAppearanceSummary("system", "default")).toBe(
      "跟随系统 · 青灰",
    );

    expect(getThemeClass("default", "light")).toBe("theme-default theme-light");
    expect(getThemeClass("default", "dark")).toBe("theme-default theme-dark");
    expect(getThemeClass("solar-dusk", "light")).toBe(
      "theme-solar-dusk theme-light",
    );
    expect(getThemeClass("solar-dusk", "dark")).toBe(
      "theme-solar-dusk theme-dark",
    );
  });

  it("returns ADR-0151 native chrome palettes for all 4 combinations", () => {
    const defLight = getChromePalette("default", "light");
    expect(defLight.navBg).toBe("#f3f5f7");
    expect(defLight.navFg).toBe("#000000");
    expect(defLight.tabBg).toBe("#ffffff");
    expect(defLight.tabSelectedColor).toBe("#007b9d");

    const defDark = getChromePalette("default", "dark");
    expect(defDark.navBg).toBe("#111315");
    expect(defDark.navFg).toBe("#ffffff");
    expect(defDark.tabBg).toBe("#141619");
    expect(defDark.tabSelectedColor).toBe("#4fa3c7");

    const warmLight = getChromePalette("solar-dusk", "light");
    expect(warmLight.navBg).toBe("#f8f4ec");
    expect(warmLight.navFg).toBe("#000000");
    expect(warmLight.tabBg).toBe("#fffdf9");
    expect(warmLight.tabSelectedColor).toBe("#c45a00");

    const warmDark = getChromePalette("solar-dusk", "dark");
    expect(warmDark.navBg).toBe("#161311");
    expect(warmDark.navFg).toBe("#ffffff");
    expect(warmDark.tabBg).toBe("#1b1714");
    expect(warmDark.tabSelectedColor).toBe("#e09a48");
  });

  it("persists colorMode and preset, ignores system changes when locked, and syncs native chrome", () => {
    const store = new Map<string, string>();
    const setNavigationBarColor = vi.fn();
    const setBackgroundColor = vi.fn();
    const setTabBarStyle = vi.fn();
    const setTabBarItem = vi.fn();

    (globalThis as Record<string, unknown>).wx = {
      getStorageSync: (k: string) => store.get(k),
      setStorageSync: (k: string, v: string) => store.set(k, v),
      setNavigationBarColor,
      setBackgroundColor,
      setTabBarStyle,
      setTabBarItem,
    };

    const listener = vi.fn();
    const unsub = subscribeThemeChange(listener);

    // Defaults: light + default (青灰)
    expect(getStoredColorMode()).toBe("light");
    expect(getStoredThemePreset()).toBe("default");
    expect(getThemeState().colorScheme).toBe("light");

    // System switching to dark does NOT override locked light mode or trigger notification
    setSystemColorScheme("dark");
    expect(getThemeState().colorScheme).toBe("light");
    expect(listener).toHaveBeenCalledTimes(0);

    // Switching colorMode to system immediately reflects dark system scheme
    setStoredColorMode("system");
    expect(store.get(COLOR_MODE_STORAGE_KEY)).toBe("system");
    expect(getThemeState().colorScheme).toBe("dark");
    expect(listener).toHaveBeenCalledTimes(1);

    // System switching back to light now notifies because colorMode is system
    setSystemColorScheme("light");
    expect(getThemeState().colorScheme).toBe("light");
    expect(listener).toHaveBeenCalledTimes(2);

    // Explicit dark + solar-dusk
    setStoredColorMode("dark");
    setStoredThemePreset("solar-dusk");
    expect(store.get(STORAGE_KEY)).toBe("solar-dusk");
    expect(listener).toHaveBeenCalledTimes(4);

    // Deduplicates repeat writes
    setStoredColorMode("dark");
    setStoredThemePreset("solar-dusk");
    expect(listener).toHaveBeenCalledTimes(4);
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
      colorMode: "dark",
      themePreset: "solar-dusk",
      colorScheme: "dark",
      themeClass: "theme-solar-dusk theme-dark",
      appearanceSummary: "深色 · 暖宣",
    });
    expect(setNavigationBarColor).not.toHaveBeenCalled();

    applyPageTheme(activePage, { isTabPage: true });
    expect(setNavigationBarColor).toHaveBeenCalledWith(
      expect.objectContaining({
        frontColor: "#ffffff",
        backgroundColor: "#161311",
      }),
    );
    expect(setBackgroundColor).toHaveBeenCalledWith(
      expect.objectContaining({ backgroundColor: "#161311" }),
    );
    expect(setTabBarStyle).toHaveBeenCalledWith(
      expect.objectContaining({
        backgroundColor: "#1b1714",
        selectedColor: "#e09a48",
      }),
    );
    // 暖宣·深色：4 个 TabBar 图标切到 solar-dusk-dark 资产
    expect(setTabBarItem).toHaveBeenCalledTimes(4);
    expect(setTabBarItem).toHaveBeenCalledWith(
      expect.objectContaining({
        index: 0,
        iconPath: "assets/icons/tab/family-solar-dusk-dark.png",
        selectedIconPath: "assets/icons/tab/family-solar-dusk-dark-active.png",
      }),
    );
    expect(setTabBarItem).toHaveBeenCalledWith(
      expect.objectContaining({
        index: 3,
        iconPath: "assets/icons/tab/me-solar-dusk-dark.png",
        selectedIconPath: "assets/icons/tab/me-solar-dusk-dark-active.png",
      }),
    );

    // 切回青灰·浅色：图标回到默认资产
    setTabBarItem.mockClear();
    syncNativeChrome("default", "light", true);
    expect(setTabBarItem).toHaveBeenCalledTimes(4);
    expect(setTabBarItem).toHaveBeenCalledWith(
      expect.objectContaining({
        index: 0,
        iconPath: "assets/icons/tab/family-light.png",
        selectedIconPath: "assets/icons/tab/family-light-active.png",
      }),
    );

    // Non-tab page skips setTabBarStyle and TabBar icons
    setTabBarStyle.mockClear();
    setTabBarItem.mockClear();
    syncNativeChrome("default", "light", false);
    expect(setTabBarStyle).not.toHaveBeenCalled();
    expect(setTabBarItem).not.toHaveBeenCalled();
  });

  it("builds themed TabBar icon paths for 青灰/暖宣 × 浅/深", () => {
    expect(getTabBarIconPaths("default", "light")).toEqual([
      {
        index: 0,
        iconPath: "assets/icons/tab/family-light.png",
        selectedIconPath: "assets/icons/tab/family-light-active.png",
      },
      {
        index: 1,
        iconPath: "assets/icons/tab/lineage-light.png",
        selectedIconPath: "assets/icons/tab/lineage-light-active.png",
      },
      {
        index: 2,
        iconPath: "assets/icons/tab/book-light.png",
        selectedIconPath: "assets/icons/tab/book-light-active.png",
      },
      {
        index: 3,
        iconPath: "assets/icons/tab/me-light.png",
        selectedIconPath: "assets/icons/tab/me-light-active.png",
      },
    ]);
    expect(getTabBarIconPaths("solar-dusk", "dark")[0]).toEqual({
      index: 0,
      iconPath: "assets/icons/tab/family-solar-dusk-dark.png",
      selectedIconPath: "assets/icons/tab/family-solar-dusk-dark-active.png",
    });
  });
});
