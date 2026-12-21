const {
  authedGet,
  authedMutate,
  getActiveProjectId,
} = require("../../lib/session");
const { applyPageTheme, subscribeThemeChange } = require("../../lib/theme");
const { reportAppError } = require("../../lib/diagnostics");
const { requestWechatSubscribeAuth } = require("../../lib/wechat-subscribe");

function formatLifeHint(item) {
  if (!item) return "";
  if (item.birthYear && item.deathYear) {
    return `${item.birthYear}–${item.deathYear}`;
  }
  if (item.birthYear) {
    return item.isLiving ? `${item.birthYear}年生` : `${item.birthYear}年–`;
  }
  if (item.deathYear) {
    return `卒于${item.deathYear}年`;
  }
  return item.isLiving ? "在世" : "已故";
}

Page({
  data: {
    themePreset: "default",
    colorScheme: "light",
    themeClass: "theme-default theme-light",

    projectId: "",
    loading: true,
    errorMsg: "",
    items: [],
    wechatNeedsAuth: false,
    templates: { calendar: null, activity: null },
    authorizing: false,
    removingId: "",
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
    this.loadSubscriptions();
  },

  onUnload() {
    if (this._unsubTheme) {
      this._unsubTheme();
      this._unsubTheme = null;
    }
  },

  async loadSubscriptions() {
    const projectId = this.data.projectId;
    if (!projectId) {
      this.setData({ loading: false, errorMsg: "请先选择一个家族" });
      return;
    }
    this.setData({ loading: true, errorMsg: "" });
    try {
      const data = await authedGet(
        `/api/v1/projects/${projectId}/person-subscriptions`,
      );
      const rawItems = Array.isArray(data && data.items) ? data.items : [];
      const items = rawItems.map((it) => ({
        ...it,
        lifeHint: formatLifeHint(it),
      }));
      this.setData({
        loading: false,
        items,
        wechatNeedsAuth: Boolean(data && data.wechatNeedsAuth),
        templates: (data && data.templates) || {
          calendar: null,
          activity: null,
        },
      });
    } catch (err) {
      reportAppError("person_subscriptions_load", err);
      this.setData({
        loading: false,
        errorMsg: (err && err.message) || "加载已订阅人物失败",
      });
    }
  },

  async onEnableWechatNotify() {
    if (this.data.authorizing) return;
    this.setData({ authorizing: true });
    const result = await requestWechatSubscribeAuth(
      this.data.projectId,
      this.data.templates,
    );
    this.setData({ authorizing: false });
    if (result.acceptedCount > 0) {
      this.setData({ wechatNeedsAuth: false });
      wx.showToast({ title: "已开启微信提醒", icon: "success" });
    } else {
      wx.showToast({ title: "未开启微信提醒", icon: "none" });
    }
  },

  async onUnsubscribePerson(e) {
    const dataset = (e && e.currentTarget && e.currentTarget.dataset) || {};
    const personId = dataset.personId || "";
    const name = dataset.name || "该人物";
    if (!personId || this.data.removingId) return;

    this.setData({ removingId: personId });
    try {
      await authedMutate(
        "DELETE",
        `/api/v1/projects/${this.data.projectId}/person-subscriptions/${personId}`,
      );
      const nextItems = this.data.items.filter((i) => i.personId !== personId);
      this.setData({
        removingId: "",
        items: nextItems,
        wechatNeedsAuth:
          nextItems.length > 0 ? this.data.wechatNeedsAuth : false,
      });
      wx.showToast({ title: `已取消订阅 ${name}`, icon: "none" });
    } catch (err) {
      reportAppError("person_unsubscribe", err);
      this.setData({ removingId: "" });
      wx.showToast({ title: "取消订阅失败，请重试", icon: "none" });
    }
  },
});
