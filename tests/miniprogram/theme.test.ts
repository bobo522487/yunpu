import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const {
  THEME_PRESETS,
  DEFAULT_PRESET,
  normalizePreset,
  normalizeColorScheme,
  getThemeClass,
  getChromePalette,
} = require("../../apps/miniprogram/lib/theme.js") as {
  THEME_PRESETS: Array<{ id: string; label: string; description: string }>;
  DEFAULT_PRESET: string;
  normalizePreset: (value: unknown) => string;
  normalizeColorScheme: (value: unknown) => string;
  getThemeClass: (preset?: unknown, colorScheme?: unknown) => string;
  getChromePalette: (
    preset?: unknown,
    colorScheme?: unknown,
  ) => {
    navBg: string;
    navFg: string;
    tabBg: string;
    tabBorder: string;
    tabColor: string;
    tabSelectedColor: string;
  };
};

describe("miniprogram theme system (Web dual-preset parity)", () => {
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
    expect(defLight.tabSelectedColor).toBe("#007a9c");

    const defDark = getChromePalette("default", "dark");
    expect(defDark.navBg).toBe("#09141a");
    expect(defDark.navFg).toBe("#ffffff");
    expect(defDark.tabSelectedColor).toBe("#3bb9d8");

    const warmLight = getChromePalette("solar-dusk", "light");
    expect(warmLight.navBg).toBe("#faf4ea");
    expect(warmLight.navFg).toBe("#000000");
    expect(warmLight.tabSelectedColor).toBe("#c86d28");

    const warmDark = getChromePalette("solar-dusk", "dark");
    expect(warmDark.navBg).toBe("#1c140e");
    expect(warmDark.navFg).toBe("#ffffff");
    expect(warmDark.tabSelectedColor).toBe("#e6a952");
  });
});
