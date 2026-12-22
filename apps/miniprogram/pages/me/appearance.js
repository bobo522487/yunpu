const {
  COLOR_MODES,
  THEME_PRESETS,
  applyPageTheme,
  setStoredColorMode,
  setStoredThemePreset,
  subscribeThemeChange,
} = require("../../lib/theme");

Page({
  data: {
    colorMode: "light",
    themePreset: "default",
    colorScheme: "light",
    themeClass: "theme-default theme-light",
    appearanceSummary: "浅色 · 青灰",
    colorModes: COLOR_MODES,
    themePresets: THEME_PRESETS,
  },

  _unsubTheme: null,

  onLoad() {
    this._unsubTheme = subscribeThemeChange(() => {
      applyPageTheme(this);
    });
  },

  onShow() {
    applyPageTheme(this);
  },

  onUnload() {
    if (this._unsubTheme) {
      this._unsubTheme();
      this._unsubTheme = null;
    }
  },

  onSelectColorMode(e) {
    const mode = e.currentTarget?.dataset.mode;
    if (!mode || mode === this.data.colorMode) return;
    setStoredColorMode(mode);
  },

  onSelectThemePreset(e) {
    const preset = e.currentTarget?.dataset.preset;
    if (!preset || preset === this.data.themePreset) return;
    setStoredThemePreset(preset);
  },
});
