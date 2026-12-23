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
  { id: "euler", label: "欧式" },
  { id: "su", label: "苏式" },
  { id: "modern", label: "现代横排" },
];

const BOOK_STYLE_PRESET_PATCHES = {
  euler: {
    lineageStyle: "euler",
    bindingStyle: "thread",
    openDirection: "right",
    paperSize: "thread_185x290",
    borderStyle: "double",
    fontFamily: "song",
    density: "standard",
    fishtailStyle: "black",
    headerStyle: "style_1",
    tocStyle: "vertical",
    pageNumberStyle: "chinese",
    showHeaderName: true,
    showHallName: true,
  },
  su: {
    lineageStyle: "su",
    bindingStyle: "thread",
    openDirection: "right",
    paperSize: "thread_185x290",
    borderStyle: "double",
    fontFamily: "song",
    density: "standard",
    fishtailStyle: "black",
    headerStyle: "style_1",
    tocStyle: "vertical",
    pageNumberStyle: "chinese",
    showHeaderName: true,
    showHallName: true,
  },
  modern: {
    lineageStyle: "modern",
    bindingStyle: "hardcover",
    openDirection: "left",
    paperSize: "16k_185x260",
    borderStyle: "none",
    fontFamily: "song",
    density: "standard",
    fishtailStyle: "none",
    headerStyle: "style_4",
    tocStyle: "horizontal",
    pageNumberStyle: "arabic",
    showHeaderName: true,
    showHallName: true,
  },
};

function normalizeTitleStyle(raw) {
  const val = String(raw || "").trim();
  if (val === "cinnabar_gold") return "cinnabar_gold";
  if (val === "modern") return "modern";
  return "pine_gold";
}

function normalizeLineageStyle(raw) {
  const val = String(raw || "").trim();
  if (val === "su") return "su";
  if (val === "modern") return "modern";
  return "euler";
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
    lineageStyle: "euler",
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
        lineageStyle: normalizeLineageStyle(cfg.lineageStyle),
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
        lineageStyle: normalizeLineageStyle(updatedCfg.lineageStyle),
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
    const nextConfig = {
      ...base,
      ...patch,
      pageTemplates: {
        ...(base.pageTemplates || {}),
        cover: this.data.coverStyle,
        title: this.data.titleStyle,
      },
    };
    this._persistLayout(nextConfig, { lineageStyle: presetId });
  },
});
