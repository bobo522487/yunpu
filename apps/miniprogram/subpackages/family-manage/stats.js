const { api } = require("../../lib/api-client");
const { getActiveProjectId } = require("../../lib/session");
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
    generationCount: 0,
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

  onShow() {
    applyPageTheme(this);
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
      const stats = await api.getProjectStats({ projectId });
      const lineages = Array.isArray(stats && stats.lineageDistribution)
        ? stats.lineageDistribution
        : [];
      const maxLineage = Math.max(
        1,
        ...lineages.map((x) => Number(x.count) || 0),
      );
      const lineageBars = lineages.map((x) => ({
        lineageId: x.lineageId,
        name: x.name || "未命名世系",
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
      const memberCount = Number(stats && stats.memberCount) || 0;
      const boundMemberCount = Number(stats && stats.boundMemberCount) || 0;
      const comp = (stats && stats.completeness) || {};
      const completenessBars = [
        {
          key: "avatar",
          label: "已上传头像",
          count: Number(comp.withAvatar) || 0,
          total: totalPersons,
          percent: toPercent(Number(comp.withAvatar) || 0, totalPersons),
        },
        {
          key: "birthYear",
          label: "已填出生年份",
          count: Number(comp.withBirthYear) || 0,
          total: totalPersons,
          percent: toPercent(Number(comp.withBirthYear) || 0, totalPersons),
        },
        {
          key: "biography",
          label: "已写人物传记",
          count: Number(comp.withBiography) || 0,
          total: totalPersons,
          percent: toPercent(Number(comp.withBiography) || 0, totalPersons),
        },
        {
          key: "boundMembers",
          label: "已绑定族人账号",
          count: boundMemberCount,
          total: memberCount,
          percent: toPercent(boundMemberCount, memberCount),
        },
      ];

      this.setData({
        loading: false,
        stats,
        generationCount: gens.length,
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
