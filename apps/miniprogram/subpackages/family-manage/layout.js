const {
  resolveProjectCapabilities,
} = require("../../lib/generated/genealogy-core/index.js");
const { api } = require("../../lib/api-client");
const { getActiveProjectId } = require("../../lib/session");
const { applyPageTheme, subscribeThemeChange } = require("../../lib/theme");
const {
  COVER_PALETTES,
  normalizeCoverStyle,
} = require("../../lib/family-cover");

const COVER_OPTIONS = [
  {
    id: "cinnabar_gold",
    label: "朱红鎏金",
    swatch: COVER_PALETTES.cinnabar_gold.clothBg,
  },
  {
    id: "pine_gold",
    label: "墨绿松烟",
    swatch: COVER_PALETTES.pine_gold.clothBg,
  },
  {
    id: "indigo_gold",
    label: "靛蓝鎏金",
    swatch: COVER_PALETTES.indigo_gold.clothBg,
  },
  {
    id: "ochre_ivory",
    label: "秋香素雅",
    swatch: COVER_PALETTES.ochre_ivory.clothBg,
  },
];

const TITLE_OPTIONS = [
  { id: "cinnabar_gold", label: "朱红鎏金" },
  { id: "pine_gold", label: "古籍雅韵" },
  { id: "modern", label: "现代素雅" },
];

const PRESET_OPTIONS = [
  { id: "modern_horizontal", label: "现代横排" },
  { id: "euler_vertical", label: "欧式竖排" },
  { id: "euler_horizontal", label: "欧式横排" },
  { id: "su_vertical", label: "苏式竖排" },
  { id: "su_horizontal", label: "苏式横排" },
];

const BOOK_STYLE_PRESET_PATCHES = {
  modern_horizontal: {
    lineageStyle: "modern_double",
    bindingStyle: "hardcover",
    openDirection: "left",
    paperSize: "d16_210x285",
    borderStyle: "double",
    fontFamily: "song",
    density: "standard",
    fishtailStyle: "black",
    headerStyle: "style_1",
    tocStyle: "horizontal",
    articleDirection: "horizontal",
    indexTableStyle: "horizontal",
    lineageTreeStyle: "horizontal",
    lineageTreeVariant: "style_1",
    lineageTreeGenerations: 6,
    registerStyle: "flow",
    registerDirection: "horizontal",
    pageNumberStyle: "arabic",
    showHeaderName: true,
  },
  euler_vertical: {
    lineageStyle: "euler",
    bindingStyle: "thread",
    openDirection: "right",
    paperSize: "thread_185x290",
    borderStyle: "double",
    fontFamily: "kinghwa",
    density: "standard",
    fishtailStyle: "black",
    headerStyle: "style_1",
    tocStyle: "vertical",
    articleDirection: "vertical",
    indexTableStyle: "vertical",
    lineageTreeStyle: "vertical",
    lineageTreeVariant: "euler",
    lineageTreeGenerations: 5,
    registerStyle: "euler_grid",
    registerDirection: "vertical",
    pageNumberStyle: "chinese",
    showHeaderName: true,
  },
  euler_horizontal: {
    lineageStyle: "euler",
    bindingStyle: "hardcover",
    openDirection: "left",
    paperSize: "d16_210x285",
    borderStyle: "double",
    fontFamily: "kinghwa",
    density: "standard",
    fishtailStyle: "black",
    headerStyle: "style_1",
    tocStyle: "horizontal",
    articleDirection: "horizontal",
    indexTableStyle: "horizontal",
    lineageTreeStyle: "horizontal",
    lineageTreeVariant: "style_1",
    lineageTreeGenerations: 6,
    registerStyle: "euler_grid",
    registerDirection: "horizontal",
    pageNumberStyle: "arabic",
    showHeaderName: true,
  },
  su_vertical: {
    lineageStyle: "su",
    bindingStyle: "thread",
    openDirection: "right",
    paperSize: "thread_185x290",
    borderStyle: "double",
    fontFamily: "kinghwa",
    density: "standard",
    fishtailStyle: "black",
    headerStyle: "style_2",
    tocStyle: "vertical",
    articleDirection: "vertical",
    indexTableStyle: "vertical",
    lineageTreeStyle: "vertical",
    lineageTreeVariant: "style_2",
    lineageTreeGenerations: 5,
    registerStyle: "flow",
    registerDirection: "vertical",
    pageNumberStyle: "chinese",
    showHeaderName: true,
  },
  su_horizontal: {
    lineageStyle: "su",
    bindingStyle: "hardcover",
    openDirection: "left",
    paperSize: "d16_210x285",
    borderStyle: "double",
    fontFamily: "kinghwa",
    density: "standard",
    fishtailStyle: "black",
    headerStyle: "style_2",
    tocStyle: "horizontal",
    articleDirection: "horizontal",
    indexTableStyle: "horizontal",
    lineageTreeStyle: "horizontal",
    lineageTreeVariant: "style_2",
    lineageTreeGenerations: 6,
    registerStyle: "flow",
    registerDirection: "horizontal",
    pageNumberStyle: "arabic",
    showHeaderName: true,
  },
};

const PER_PRESET_KEYS = [
  "bindingStyle",
  "paperSize",
  "borderStyle",
  "generationTitleBorderStyle",
  "headerStyle",
  "pageNumberStyle",
  "lineageTreeVariant",
  "lineageTreeGenerations",
  "registerStyle",
  "eulerChartMode",
  "photoDisplayMode",
];

function extractPerPresetProfile(cfg) {
  const source = cfg || {};
  const profile = {};
  for (let i = 0; i < PER_PRESET_KEYS.length; i += 1) {
    const key = PER_PRESET_KEYS[i];
    if (source[key] !== undefined) {
      profile[key] = source[key];
    }
  }
  return profile;
}

function normalizeTitleStyle(raw) {
  const val = String(raw || "").trim();
  if (val === "cinnabar_gold") return "cinnabar_gold";
  if (val === "modern") return "modern";
  return "pine_gold";
}

function normalizePresetId(cfg) {
  const source = cfg || {};
  const style = String(source.lineageStyle || "").trim();
  if (style === "modern_double" || style === "modern") {
    return "modern_horizontal";
  }
  const regDir = String(source.registerDirection || "").trim();
  const treeDir = String(source.lineageTreeStyle || "").trim();
  const openDir = String(source.openDirection || "").trim();
  const isHorizontal =
    regDir === "horizontal"
      ? true
      : regDir === "vertical"
        ? false
        : treeDir === "horizontal"
          ? true
          : treeDir === "vertical"
            ? false
            : openDir === "left";
  if (style === "su") {
    return isHorizontal ? "su_horizontal" : "su_vertical";
  }
  return isHorizontal ? "euler_horizontal" : "euler_vertical";
}

Page({
  data: {
    themeClass: "theme-default theme-light",
    projectId: "",
    loading: true,
    errorMsg: "",
    saving: false,
    canEdit: false,
    version: 1,
    coverStyle: "pine_gold",
    titleStyle: "pine_gold",
    lineageStyle: "euler_vertical",
    coverOptions: COVER_OPTIONS,
    titleOptions: TITLE_OPTIONS,
    presetOptions: PRESET_OPTIONS,
  },

  _layoutConfig: null,
  _unsubTheme: null,

  onLoad(options) {
    this._unsubTheme = subscribeThemeChange(() => applyPageTheme(this));
    applyPageTheme(this);
    const projectId =
      (options && options.projectId) || getActiveProjectId() || "";
    this.setData({ projectId });
    this.loadLayout();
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

  async loadLayout() {
    const projectId = this.data.projectId;
    if (!projectId) {
      this.setData({ loading: false, errorMsg: "未找到当前家族" });
      return;
    }
    this.setData({ loading: true, errorMsg: "" });
    try {
      const [projectRes, layoutRes] = await Promise.all([
        api.getProject({ projectId }),
        api.getProjectLayoutConfig({ projectId }),
      ]);
      const project = (projectRes && projectRes.project) || {};
      const caps = resolveProjectCapabilities(project.myRole);
      const canEdit = caps.canEditFamilyLayout;
      const cfg = (layoutRes && layoutRes.layoutConfig) || {};
      const templates = cfg.pageTemplates || {};
      this._layoutConfig = cfg;
      this.setData({
        loading: false,
        canEdit,
        version: Number(layoutRes && layoutRes.version) || 1,
        coverStyle: normalizeCoverStyle(templates.cover),
        titleStyle: normalizeTitleStyle(templates.title),
        lineageStyle: normalizePresetId(cfg),
      });
    } catch (err) {
      this.setData({
        loading: false,
        errorMsg: (err && err.message) || "加载封面与版式设置失败",
      });
    }
  },

  async _persistLayout(nextConfig, uiPatch) {
    if (!this.data.canEdit) {
      wx.showToast({ title: "仅所有者或管理者可修改", icon: "none" });
      return;
    }
    if (this.data.saving) return;

    const prevState = {
      coverStyle: this.data.coverStyle,
      titleStyle: this.data.titleStyle,
      lineageStyle: this.data.lineageStyle,
    };
    this.setData({ ...uiPatch, saving: true });

    try {
      const res = await api.updateProjectLayoutConfig(
        { projectId: this.data.projectId },
        {
          version: this.data.version,
          layoutConfig: nextConfig,
        },
      );
      const updatedCfg = (res && res.layoutConfig) || nextConfig;
      const updatedTemplates = updatedCfg.pageTemplates || {};
      this._layoutConfig = updatedCfg;
      this.setData({
        saving: false,
        version: Number(res && res.version) || this.data.version + 1,
        coverStyle: normalizeCoverStyle(updatedTemplates.cover),
        titleStyle: normalizeTitleStyle(updatedTemplates.title),
        lineageStyle: normalizePresetId(updatedCfg),
      });
      wx.showToast({ title: "已更新", icon: "success" });
    } catch (err) {
      this.setData({ ...prevState, saving: false });
      const status = Number(err && err.statusCode) || 0;
      if (status === 409) {
        wx.showToast({ title: "配置已更新，请重新选择", icon: "none" });
        this.loadLayout();
        return;
      }
      wx.showToast({
        title: (err && err.message) || "保存失败，请稍后重试",
        icon: "none",
      });
    }
  },

  onSelectCoverStyle(e) {
    const style = e.currentTarget && e.currentTarget.dataset.style;
    if (!style || style === this.data.coverStyle) return;
    const base = this._layoutConfig || {};
    const nextConfig = {
      ...base,
      pageTemplates: {
        ...(base.pageTemplates || {}),
        cover: style,
        title: this.data.titleStyle,
      },
    };
    this._persistLayout(nextConfig, { coverStyle: style });
  },

  onSelectTitleStyle(e) {
    const style = e.currentTarget && e.currentTarget.dataset.style;
    if (!style || style === this.data.titleStyle) return;
    const base = this._layoutConfig || {};
    const nextConfig = {
      ...base,
      pageTemplates: {
        ...(base.pageTemplates || {}),
        cover: this.data.coverStyle,
        title: style,
      },
    };
    this._persistLayout(nextConfig, { titleStyle: style });
  },

  onSelectPreset(e) {
    const presetId = e.currentTarget && e.currentTarget.dataset.preset;
    const patch = presetId && BOOK_STYLE_PRESET_PATCHES[presetId];
    if (!patch || presetId === this.data.lineageStyle) return;
    const base = this._layoutConfig || {};
    const prevPresetId = normalizePresetId(base);
    const nextProfiles = {
      ...(base.presetProfiles || {}),
    };
    if (prevPresetId !== presetId) {
      nextProfiles[prevPresetId] = extractPerPresetProfile(base);
    }
    const savedProfile = nextProfiles[presetId] || {};
    const mergedFlat = {
      ...base,
      ...patch,
      ...savedProfile,
      ...(base.fontFamily ? { fontFamily: base.fontFamily } : {}),
      pageTemplates: {
        ...(base.pageTemplates || {}),
        cover: this.data.coverStyle,
        title: this.data.titleStyle,
      },
    };
    nextProfiles[presetId] = extractPerPresetProfile(mergedFlat);
    const nextConfig = {
      ...mergedFlat,
      presetProfiles: nextProfiles,
    };
    this._persistLayout(nextConfig, { lineageStyle: presetId });
  },
});
