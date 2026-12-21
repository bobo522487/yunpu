const { authedGet, getActiveProjectId } = require("../../lib/session");
const { applyPageTheme, subscribeThemeChange } = require("../../lib/theme");

function toPercent(count, total) {
  if (!total || total <= 0) return 0;
  return Math.min(100, Math.round((count / total) * 100));
}

Page({
  data: {
    themeClass: "theme-default theme-light",
    projectId: "",
    loading: true,
    errorMsg: "",
    stats: null,
    lineageBars: [],
    generationBars: [],
    completenessBars: [],
  },

  _unsubTheme: null,

  onLoad(options) {
    this._unsubTheme = subscribeThemeChange(() => applyPageTheme(this));
    applyPageTheme(this);
    const projectId =
      (options && options.projectId) || getActiveProjectId() || "";
    this.setData({ projectId });
    this.loadStats();
  },

  onUnload() {
    if (this._unsubTheme) {
      this._unsubTheme();
      this._unsubTheme = null;
    }
  },

  async loadStats() {
    const projectId = this.data.projectId;
    if (!projectId) {
      this.setData({ loading: false, errorMsg: "未找到当前家族" });
      return;
    }
    this.setData({ loading: true, errorMsg: "" });
    try {
      const stats = await authedGet(`/api/v1/projects/${projectId}/stats`);
      const lineages = Array.isArray(stats && stats.lineageDistribution)
        ? stats.lineageDistribution
        : [];
      const maxLineage = Math.max(1, ...lineages.map((x) => Number(x.count) || 0));
      const lineageBars = lineages.map((x) => ({
        lineageId: x.lineageId,
        lineageName: x.lineageName || "未命名谱系",
        count: Number(x.count) || 0,
        percent: toPercent(Number(x.count) || 0, maxLineage),
      }));

      const gens = Array.isArray(stats && stats.generationDistribution)
        ? stats.generationDistribution
        : [];
      const maxGen = Math.max(1, ...gens.map((x) => Number(x.count) || 0));
      const generationBars = gens.map((x) => ({
        generation: x.generation,
        count: Number(x.count) || 0,
        percent: toPercent(Number(x.count) || 0, maxGen),
      }));

      const totalPersons = Number(stats && stats.totalPersons) || 0;
      const comp = (stats && stats.completeness) || {};
      const completenessBars = [
        {
          key: "avatar",
          label: "已上传头像",
          count: Number(comp.withAvatar) || 0,
          percent: toPercent(Number(comp.withAvatar) || 0, totalPersons),
        },
        {
          key: "birthDate",
          label: "已填出生日期",
          count: Number(comp.withBirthDate) || 0,
          percent: toPercent(Number(comp.withBirthDate) || 0, totalPersons),
        },
        {
          key: "biography",
          label: "已写人物传记",
          count: Number(comp.withBiography) || 0,
          percent: toPercent(Number(comp.withBiography) || 0, totalPersons),
        },
        {
          key: "linkedAccount",
          label: "已关联成员账号",
          count: Number(comp.withLinkedAccount) || 0,
          percent: toPercent(Number(comp.withLinkedAccount) || 0, totalPersons),
        },
      ];

      this.setData({
        loading: false,
        stats,
        lineageBars,
        generationBars,
        completenessBars,
      });
    } catch (err) {
      this.setData({
        loading: false,
        errorMsg: (err && err.message) || "加载数据统计失败",
      });
    }
  },
});
