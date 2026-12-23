const { api } = require("../../lib/api-client");
const { getActiveProjectId, setActiveLineageId } = require("../../lib/session");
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
    feedItems: [],
  },

  _unsubTheme: null,

  onLoad(options) {
    const projectId =
      (options && options.projectId) || getActiveProjectId() || "";
    this.setData({ projectId });
    applyPageTheme(this);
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
      const data = await api.listReminders({ projectId }, { windowDays: 15 });
      const rawEvents = (data && data.calendarEvents) || [];
      const rawUpdates = (data && data.latestUpdates) || [];

      const calendarEvents = rawEvents.map((ev) => ({
        ...ev,
        daysBadge: formatDaysUntilBadge(ev.daysUntil),
        shortSolar: formatShortSolar(ev.solarDate),
      }));

      // 底部「最新动态」只展示非日历项（公告/新增/更新），避免与上方 15 天日程重复
      const feedItems = rawUpdates
        .filter(
          (item) =>
            item.tag === "announcement" ||
            item.tag === "added" ||
            item.tag === "updated",
        )
        .map((item) => ({
          ...item,
          timeLabel: formatActivityTime(item.occurredAt),
        }));

      this.setData({
        loading: false,
        scope: (data && data.scope) || "festival_only",
        calendarEvents,
        feedItems,
      });
    } catch (err) {
      reportAppError("my_calendar", err);
      this.setData({
        loading: false,
        errorMsg: (err && err.message) || "加载我的日历失败",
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

  onTapFeedItem(e) {
    const idx = Number(
      e && e.currentTarget && e.currentTarget.dataset
        ? e.currentTarget.dataset.index
        : -1,
    );
    const item = this.data.feedItems[idx];
    if (!item) return;

    if (item.targetKind === "announcement") {
      wx.showModal({
        title: item.title || "家族公告",
        content: item.announcementContent || item.summary || "",
        showCancel: false,
        confirmText: "知道了",
      });
      return;
    }

    if (item.targetKind === "book" || item.targetKind === "article") {
      wx.switchTab({ url: "/pages/book/index" });
      return;
    }

    if (item.targetKind === "person" || item.lineageId) {
      if (item.lineageId) {
        setActiveLineageId(item.lineageId);
      }
      wx.switchTab({ url: "/pages/lineage/tree" });
    }
  },
});
