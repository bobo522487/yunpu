/**
 * 云谱小程序主题模块（ADR-0082 / ADR-0023）：
 * 与 Web 端保持双配色预设（default 默认冷色 / solar-dusk 暖阳暮色）× 浅/深色模式一致，
 * 并负责同步微信原生导航栏、页面背景与 TabBar 色彩。
 */

const STORAGE_KEY = "yunpu_theme_preset";
const DEFAULT_PRESET = "default";

const THEME_PRESETS = [
  {
    id: "default",
    label: "默认冷色",
    description: "清冷青灰",
  },
  {
    id: "solar-dusk",
    label: "暖阳暮色",
    description: "温润宣纸",
  },
];

const CHROME_PALETTES = {
  "default:light": {
    bg: "#f7fbfc",
    navBg: "#f7fbfc",
    navFg: "#000000",
    tabBg: "#ffffff",
    tabBorder: "black",
    tabColor: "#556a73",
    tabSelectedColor: "#007a9c",
  },
  "default:dark": {
    bg: "#09141a",
    navBg: "#09141a",
    navFg: "#ffffff",
    tabBg: "#0e1c21",
    tabBorder: "white",
    tabColor: "#9daeb5",
    tabSelectedColor: "#3bb9d8",
  },
  "solar-dusk:light": {
    bg: "#faf4ea",
    navBg: "#faf4ea",
    navFg: "#000000",
    tabBg: "#fffdf9",
    tabBorder: "black",
    tabColor: "#6e5642",
    tabSelectedColor: "#c86d28",
  },
  "solar-dusk:dark": {
    bg: "#1c140e",
    navBg: "#1c140e",
    navFg: "#ffffff",
    tabBg: "#261b13",
    tabBorder: "white",
    tabColor: "#b8a28c",
    tabSelectedColor: "#e6a952",
  },
};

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
