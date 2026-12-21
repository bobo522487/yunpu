const {
  authedGet,
  authedMutate,
  clearGetCache,
} = require("../../lib/session");
const { applyPageTheme, subscribeThemeChange } = require("../../lib/theme");

const PRIVACY_OPTIONS = [
  {
    value: "public",
    title: "公开（本族可见完整资料）",
    description:
      "适合：希望家族成员完整了解自己，用于后续谱书整理与文化传承。",
    icon: "eye",
  },
  {
    value: "partial",
    title: "部分可见",
    description:
      "展示：姓名、性别、代数、字辈、字/号/功名、排行等基础信息；出生日期、地址、职业、联系方式、传记等敏感信息对其他人隐藏。",
    icon: "users",
  },
  {
    value: "private",
    title: "仅本人和管理员可见",
    description:
      "其他人打开你的资料时，将提示「该用户已设置隐私，隐藏了个人信息」，所有详细资料均不可见。",
    icon: "lock",
  },
];

Page({
  data: {
    themeClass: "theme-default theme-light",
    loading: true,
    loadError: "",
    saving: false,
    formError: "",
    savedLevel: "public",
    selectedLevel: "public",
    options: PRIVACY_OPTIONS,
  },

  _unsubTheme: null,

  onLoad() {
    this._unsubTheme = subscribeThemeChange(() => {
      applyPageTheme(this);
    });
    applyPageTheme(this);
    this.loadPrivacy();
  },

  onUnload() {
    if (this._unsubTheme) {
      this._unsubTheme();
      this._unsubTheme = null;
    }
  },

  async loadPrivacy() {
    this.setData({ loading: true, loadError: "", formError: "" });
    try {
      const account = await authedGet("/api/v1/account");
      const raw = account && account.profilePrivacy;
      const level =
        raw === "partial" || raw === "private" ? raw : "public";
      this.setData({
        loading: false,
        savedLevel: level,
        selectedLevel: level,
      });
    } catch (err) {
      this.setData({
        loading: false,
        loadError: (err && err.message) || "加载隐私设置失败，请稍后重试",
      });
    }
  },

  onSelectOption(e) {
    if (this.data.saving) return;
    const value = e.currentTarget.dataset.value;
    if (value !== "public" && value !== "partial" && value !== "private") {
      return;
    }
    this.setData({ selectedLevel: value, formError: "" });
  },

  async onSave() {
    if (this.data.saving) return;
    this.setData({ saving: true, formError: "" });
    try {
      const updated = await authedMutate("PATCH", "/api/v1/account/privacy", {
        profilePrivacy: this.data.selectedLevel,
      });
      clearGetCache("/api/v1/account");
      const next =
        updated &&
        (updated.profilePrivacy === "partial" ||
          updated.profilePrivacy === "private")
          ? updated.profilePrivacy
          : "public";
      this.setData({
        saving: false,
        savedLevel: next,
        selectedLevel: next,
      });
      wx.showToast({
        title: "隐私设置已保存",
        icon: "success",
      });
    } catch (err) {
      this.setData({
        saving: false,
        formError: (err && err.message) || "保存失败，请稍后重试",
      });
    }
  },
});
