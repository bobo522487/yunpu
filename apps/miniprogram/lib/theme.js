/**
 * 云谱小程序主题模块（ADR-0082 / ADR-0023）：
 * 与 Web 端保持双配色预设（default 默认冷色 / solar-dusk 暖阳暮色）× 浅/深色模式一致，
 * 并负责同步微信原生导航栏、页面背景与 TabBar 色彩。
 */

const STORAGE_KEY = "yunpu_theme_preset";
const DEFAULT_PRESET = "default";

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

function getThemeClass(preset, colorScheme) {
  const p = normalizePreset(preset);
  const c = normalizeColorScheme(colorScheme);
  return `theme-${p} theme-${c}`;
}

function getChromePalette(preset, colorScheme) {
  const key = `${normalizePreset(preset)}:${normalizeColorScheme(colorScheme)}`;
  return CHROME_PALETTES[key] || CHROME_PALETTES["default:light"];
}

function getStoredThemePreset() {
  if (typeof wx === "undefined" || !wx.getStorageSync) {
    return DEFAULT_PRESET;
  }
  try {
    return normalizePreset(wx.getStorageSync(STORAGE_KEY));
  } catch (_) {
    return DEFAULT_PRESET;
  }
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
  const normalized = normalizePreset(preset);
  const prev = getStoredThemePreset();
  if (typeof wx !== "undefined" && wx.setStorageSync) {
    try {
      wx.setStorageSync(STORAGE_KEY, normalized);
    } catch (_) {
      // ignore storage errors
    }
  }
  if (normalized !== prev) {
    notifyListeners();
  }
  return normalized;
}

function getSystemColorScheme() {
  if (currentSystemColorScheme) {
    return currentSystemColorScheme;
  }
  if (typeof wx === "undefined") {
    return "light";
  }
  try {
    const info =
      (wx.getAppBaseInfo && wx.getAppBaseInfo()) ||
      (wx.getSystemInfoSync && wx.getSystemInfoSync());
    return normalizeColorScheme(info && info.theme);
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
  notifyListeners();
  return currentSystemColorScheme;
}

function getThemeState() {
  const themePreset = getStoredThemePreset();
  const colorScheme = getSystemColorScheme();
  return {
    themePreset,
    colorScheme,
    themeClass: getThemeClass(themePreset, colorScheme),
    chrome: getChromePalette(themePreset, colorScheme),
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
}

function applyPageTheme(page, options) {
  const opts = options || {};
  const state = getThemeState();
  if (page && typeof page.setData === "function") {
    page.setData({
      themePreset: state.themePreset,
      colorScheme: state.colorScheme,
      themeClass: state.themeClass,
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
  normalizePreset,
  normalizeColorScheme,
  getThemeClass,
  getChromePalette,
  getStoredThemePreset,
  setStoredThemePreset,
  getSystemColorScheme,
  setSystemColorScheme,
  getThemeState,
  subscribeThemeChange,
  syncNativeChrome,
  applyPageTheme,
};
