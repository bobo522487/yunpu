const {
  authedGet,
  getActiveProjectId,
  setActiveLineageId,
} = require("../../lib/session");
const { applyPageTheme, subscribeThemeChange } = require("../../lib/theme");
const { reportAppError } = require("../../lib/diagnostics");

function formatDaysUntilBadge(daysUntil) {
  if (daysUntil === 0) return "今天";
  if (daysUntil === 1) return "明天";
  return `${daysUntil}天后`;
}

function formatShortSolar(iso) {
  if (!iso || typeof iso !== "string") return "";
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  return `${Number(parts[1])}月${Number(parts[2])}日`;
}

function formatActivityTime(iso) {
  if (!iso) return "";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "";
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 5) return "刚刚";
  if (diffMin < 60) return `${diffMin}分钟前`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}小时前`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay}天前`;
  const d = new Date(ts + 8 * 3600 * 1000);
  return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日`;
}

Page({
  data: {
    themePreset: "default",
    colorScheme: "light",
    themeClass: "theme-default theme-light",

    projectId: "",
    loading: true,
    errorMsg: "",
    scope: "festival_only",
    calendarEvents: [],
    activities: [],
  },

  _unsubTheme: null,

  onLoad(options) {
    const projectId =
      (options && options.projectId) || getActiveProjectId() || "";
    this.setData({ projectId });
    this._unsubTheme = subscribeThemeChange(() => {
      applyPageTheme(this);
    });
  },

  onShow() {
    applyPageTheme(this);
    this.loadReminders();
  },

  onUnload() {
    if (this._unsubTheme) {
      this._unsubTheme();
      this._unsubTheme = null;
    }
  },

  async loadReminders() {
    const projectId = this.data.projectId;
    if (!projectId) {
      this.setData({ loading: false, errorMsg: "缺少家族标识" });
      return;
    }
    this.setData({ loading: true, errorMsg: "" });
    try {
      const data = await authedGet(
        `/api/v1/projects/${projectId}/reminders?windowDays=15`,
      );
      const rawEvents = (data && data.calendarEvents) || [];
      const rawActivities = (data && data.activities) || [];

      const calendarEvents = rawEvents.map((ev) => ({
        ...ev,
        daysBadge: formatDaysUntilBadge(ev.daysUntil),
        shortSolar: formatShortSolar(ev.solarDate),
      }));

      const activities = rawActivities.map((act) => ({
        ...act,
        timeLabel: formatActivityTime(act.createdAt),
      }));

      this.setData({
        loading: false,
        scope: (data && data.scope) || "festival_only",
        calendarEvents,
        activities,
      });
    } catch (err) {
      reportAppError("family_calendar", err);
      this.setData({
        loading: false,
        errorMsg: (err && err.message) || "加载家族日历失败",
      });
    }
  },

  onTapCalendarEvent(e) {
    const lineageId =
      e && e.currentTarget && e.currentTarget.dataset
        ? e.currentTarget.dataset.lineageId
        : "";
    const personId =
      e && e.currentTarget && e.currentTarget.dataset
        ? e.currentTarget.dataset.personId
        : "";
    if (!personId) return;
    if (lineageId) {
      setActiveLineageId(lineageId);
    }
    wx.switchTab({ url: "/pages/lineage/tree" });
  },

  onTapActivity(e) {
    const type =
      e && e.currentTarget && e.currentTarget.dataset
        ? e.currentTarget.dataset.type
        : "";
    const lineageId =
      e && e.currentTarget && e.currentTarget.dataset
        ? e.currentTarget.dataset.lineageId
        : "";
    if (type === "book_published") {
      wx.switchTab({ url: "/pages/book/index" });
      return;
    }
    if (type === "newborn_added") {
      if (lineageId) {
        setActiveLineageId(lineageId);
      }
      wx.switchTab({ url: "/pages/lineage/tree" });
    }
  },
});
