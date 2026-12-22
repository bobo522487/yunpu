const { authedGet, authedMutate, clearGetCache } = require("../../lib/session");
const { applyPageTheme, subscribeThemeChange } = require("../../lib/theme");

const PRIVACY_OPTIONS = [
  {
    value: "public",
    title: "公开（本族可见完整资料）",
    description: "本族成员可查看完整资料，管理员编修与谱书整理不受影响。",
  },
  {
    value: "partial",
    title: "部分可见",
    description:
      "仅展示姓名、性别、代数、字辈、排行等基础信息，隐藏出生日期、地址、职业、联系方式与传记。",
  },
  {
    value: "private",
    title: "仅本人和管理员可见",
    description: "其他族员无法查看你的详细资料，不影响管理员编修与谱书整理。",
  },
];

function descriptionOf(level) {
  const found = PRIVACY_OPTIONS.find((item) => item.value === level);
  return found ? found.description : "";
}

Page({
  data: {
    themeClass: "theme-default theme-light",
    loading: true,
    loadError: "",
    saving: false,
    formError: "",
    savedLevel: "public",
    selectedLevel: "public",
    selectedDescription: descriptionOf("public"),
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

  onShow() {
    applyPageTheme(this);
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
      const raw = account?.profilePrivacy;
      const level = raw === "partial" || raw === "private" ? raw : "public";
      this.setData({
        loading: false,
        savedLevel: level,
        selectedLevel: level,
        selectedDescription: descriptionOf(level),
      });
    } catch (err) {
      this.setData({
        loading: false,
        loadError: err?.message || "加载隐私设置失败，请稍后重试",
      });
    }
  },

  onSelectOption(e) {
    if (this.data.saving) return;
    const value = e.currentTarget.dataset.value;
    if (value !== "public" && value !== "partial" && value !== "private") {
      return;
    }
    this.setData({
      selectedLevel: value,
      selectedDescription: descriptionOf(value),
      formError: "",
    });
  },

  async onSave() {
    if (this.data.saving) return;
    this.setData({ saving: true, formError: "" });
    try {
      const updated = await authedMutate("PATCH", "/api/v1/account/privacy", {
        profilePrivacy: this.data.selectedLevel,
      });
      clearGetCache();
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
        selectedDescription: descriptionOf(next),
      });
      wx.showToast({
        title: "隐私设置已保存",
        icon: "success",
      });
    } catch (err) {
      this.setData({
        saving: false,
        formError: err?.message || "保存失败，请稍后重试",
      });
    }
  },
});
