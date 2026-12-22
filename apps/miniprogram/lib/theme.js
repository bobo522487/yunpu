/**
 * 云谱小程序主题模块（ADR-0082 / ADR-0023 / ADR-0151）：
 * 支持双维度外观偏好：
 * - 深浅模式（colorMode）：跟随系统（system）/ 浅色模式（light，默认）/ 深色模式（dark）
 * - 主题色（themePreset）：青灰（default，默认）/ 暖宣（solar-dusk）
 * 并负责同步微信原生导航栏、页面背景与 TabBar 色彩。
 */

const STORAGE_KEY = "yunpu_theme_preset";
const DEFAULT_PRESET = "default";

const COLOR_MODE_STORAGE_KEY = "yunpu_color_mode";
const DEFAULT_COLOR_MODE = "light";

const COLOR_MODES = [
  { id: "system", label: "跟随系统" },
  { id: "light", label: "浅色模式" },
  { id: "dark", label: "深色模式" },
];

const COLOR_MODE_SHORT_LABELS = {
  system: "跟随系统",
  light: "浅色",
  dark: "深色",
};

const { THEME_PRESETS, CHROME_PALETTES } = require("./theme-presets.generated");

/** @type {"light" | "dark" | null} */
let currentSystemColorScheme = null;
const listeners = new Set();

function normalizePreset(value) {
  return value === "solar-dusk" ? "solar-dusk" : DEFAULT_PRESET;
}

function normalizeColorScheme(value) {
  return value === "dark" ? "dark" : "light";
}

function normalizeColorMode(value) {
  return COLOR_MODES.some((item) => item.id === value)
    ? value
    : DEFAULT_COLOR_MODE;
}

function resolveEffectiveColorScheme(colorMode, systemScheme) {
  const mode = normalizeColorMode(colorMode);
  if (mode === "system") {
    return normalizeColorScheme(systemScheme);
  }
  return mode;
}

function formatAppearanceSummary(colorMode, preset) {
  const mode = normalizeColorMode(colorMode);
  const p = normalizePreset(preset);
  const modeLabel = COLOR_MODE_SHORT_LABELS[mode] || "浅色";
  const presetObj = THEME_PRESETS.find((item) => item.id === p);
  const presetLabel = presetObj?.label || "青灰";
  return `${modeLabel} · ${presetLabel}`;
}

function getThemeClass(preset, colorScheme) {
  const p = normalizePreset(preset);
  const c = normalizeColorScheme(colorScheme);
  return `theme-${p} theme-${c}`;
}

function getChromePalette(preset, colorScheme) {
  const key = `${normalizePreset(preset)}:${normalizeColorScheme(colorScheme)}`;
  return CHROME_PALETTES[key] || CHROME_PALETTES["default:light"];
}

/** TabBar 图标顺序与 app.json tabBar.list 一致（ADR-0151 主题色图标）。 */
const TAB_BAR_ICON_KEYS = ["family", "lineage", "book", "me"];

/**
 * 主题色 × 深浅模式对应的 TabBar 图标路径：
 * - 青灰（default）：`{key}-{light|dark}[-active].png`
 * - 暖宣（solar-dusk）：`{key}-solar-dusk-{light|dark}[-active].png`
 */
function getTabBarIconPaths(preset, colorScheme) {
  const p = normalizePreset(preset);
  const c = normalizeColorScheme(colorScheme);
  const variant = p === "default" ? c : `${p}-${c}`;
  return TAB_BAR_ICON_KEYS.map((key, index) => ({
    index,
    iconPath: `assets/icons/tab/${key}-${variant}.png`,
    selectedIconPath: `assets/icons/tab/${key}-${variant}-active.png`,
  }));
}

function readStoredPreference(key, normalize, fallback) {
  if (typeof wx === "undefined" || !wx.getStorageSync) {
    return fallback;
  }
  try {
    return normalize(wx.getStorageSync(key));
  } catch (_) {
    return fallback;
  }
}

function writeStoredPreference(key, value, normalize, getPrev) {
  const normalized = normalize(value);
  const prev = getPrev();
  if (typeof wx !== "undefined" && wx.setStorageSync) {
    try {
      wx.setStorageSync(key, normalized);
    } catch (_) {
      // ignore storage errors
    }
  }
  if (normalized !== prev) {
    notifyListeners();
  }
  return normalized;
}

function getStoredThemePreset() {
  return readStoredPreference(STORAGE_KEY, normalizePreset, DEFAULT_PRESET);
}

function getStoredColorMode() {
  return readStoredPreference(
    COLOR_MODE_STORAGE_KEY,
    normalizeColorMode,
    DEFAULT_COLOR_MODE,
  );
}

function notifyListeners() {
  const state = getThemeState();
  for (const fn of listeners) {
    try {
      fn(state);
    } catch (_) {
      // ignore subscriber errors
    }
  }
}

function setStoredThemePreset(preset) {
  return writeStoredPreference(
    STORAGE_KEY,
    preset,
    normalizePreset,
    getStoredThemePreset,
  );
}

function setStoredColorMode(mode) {
  return writeStoredPreference(
    COLOR_MODE_STORAGE_KEY,
    mode,
    normalizeColorMode,
    getStoredColorMode,
  );
}

function getSystemColorScheme() {
  if (currentSystemColorScheme) {
    return currentSystemColorScheme;
  }
  if (typeof wx === "undefined") {
    return "light";
  }
  try {
    const info = wx.getAppBaseInfo?.() || wx.getSystemInfoSync?.();
    return normalizeColorScheme(info?.theme);
  } catch (_) {
    return "light";
  }
}

function setSystemColorScheme(theme) {
  const normalized = normalizeColorScheme(theme);
  if (currentSystemColorScheme === normalized) {
    return normalized;
  }
  currentSystemColorScheme = normalized;
  if (getStoredColorMode() === "system") {
    notifyListeners();
  }
  return currentSystemColorScheme;
}

function getThemeState() {
  const colorMode = getStoredColorMode();
  const themePreset = getStoredThemePreset();
  const colorScheme = resolveEffectiveColorScheme(
    colorMode,
    getSystemColorScheme(),
  );
  return {
    colorMode,
    themePreset,
    colorScheme,
    themeClass: getThemeClass(themePreset, colorScheme),
    chrome: getChromePalette(themePreset, colorScheme),
    appearanceSummary: formatAppearanceSummary(colorMode, themePreset),
  };
}

function subscribeThemeChange(listener) {
  if (typeof listener !== "function") return () => {};
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function isCurrentActivePage(page) {
  if (!page || typeof getCurrentPages !== "function") return true;
  try {
    const pages = getCurrentPages();
    if (!Array.isArray(pages) || pages.length === 0) return true;
    return pages[pages.length - 1] === page;
  } catch (_) {
    return true;
  }
}

function syncNativeChrome(preset, colorScheme, isTabPage) {
  if (typeof wx === "undefined") return;
  const palette = getChromePalette(preset, colorScheme);
  if (wx.setNavigationBarColor) {
    try {
      wx.setNavigationBarColor({
        frontColor: palette.navFg,
        backgroundColor: palette.navBg,
        animation: { duration: 150, timingFunc: "easeIn" },
        fail() {},
      });
    } catch (_) {
      // ignore
    }
  }
  if (wx.setBackgroundColor) {
    try {
      wx.setBackgroundColor({
        backgroundColor: palette.bg,
        backgroundColorTop: palette.bg,
        backgroundColorBottom: palette.bg,
        fail() {},
      });
    } catch (_) {
      // ignore
    }
  }
  if (isTabPage && wx.setTabBarStyle) {
    try {
      wx.setTabBarStyle({
        color: palette.tabColor,
        selectedColor: palette.tabSelectedColor,
        backgroundColor: palette.tabBg,
        borderStyle: palette.tabBorder,
        fail() {},
      });
    } catch (_) {
      // ignore
    }
  }
  // 主题色图标：wx.setTabBarStyle 不能改图标，需逐项用 wx.setTabBarItem 切换 PNG 路径
  if (isTabPage && wx.setTabBarItem) {
    for (const item of getTabBarIconPaths(preset, colorScheme)) {
      try {
        wx.setTabBarItem({
          index: item.index,
          iconPath: item.iconPath,
          selectedIconPath: item.selectedIconPath,
          fail() {},
        });
      } catch (_) {
        // ignore
      }
    }
  }
}

function applyPageTheme(page, options) {
  const opts = options || {};
  const state = getThemeState();
  if (page && typeof page.setData === "function") {
    page.setData({
      colorMode: state.colorMode,
      themePreset: state.themePreset,
      colorScheme: state.colorScheme,
      themeClass: state.themeClass,
      appearanceSummary: state.appearanceSummary,
    });
  }
  if (opts.forceChromeSync || isCurrentActivePage(page)) {
    syncNativeChrome(
      state.themePreset,
      state.colorScheme,
      Boolean(opts.isTabPage),
    );
  }
  return state;
}

module.exports = {
  STORAGE_KEY,
  DEFAULT_PRESET,
  THEME_PRESETS,
  COLOR_MODE_STORAGE_KEY,
  DEFAULT_COLOR_MODE,
  COLOR_MODES,
  normalizePreset,
  normalizeColorScheme,
  normalizeColorMode,
  resolveEffectiveColorScheme,
  formatAppearanceSummary,
  getThemeClass,
  getChromePalette,
  TAB_BAR_ICON_KEYS,
  getTabBarIconPaths,
  getStoredThemePreset,
  setStoredThemePreset,
  getStoredColorMode,
  setStoredColorMode,
  getSystemColorScheme,
  setSystemColorScheme,
  getThemeState,
  subscribeThemeChange,
  syncNativeChrome,
  applyPageTheme,
};
