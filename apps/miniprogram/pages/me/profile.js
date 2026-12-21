const {
  authedGet,
  authedMutate,
  clearGetCache,
  getStoredSession,
  saveSession,
} = require("../../lib/session");
const { applyPageTheme, subscribeThemeChange } = require("../../lib/theme");
const {
  EDUCATION_LEVEL_OPTIONS: EDUCATION_OPTIONS,
} = require("../../lib/generated/genealogy-core/index.js");

const SEX_OPTIONS = [
  { key: "male", label: "男" },
  { key: "female", label: "女" },
  { key: "other", label: "其他" },
  { key: "unknown", label: "未知" },
];

function trimOrNull(val) {
  const s = String(val || "").trim();
  return s.length > 0 ? s : null;
}

function buildFormFromAccount(account) {
  const p = (account && account.profile) || {};
  return {
    name: (account && account.name) || "",
    sex: p.sex || "",
    birthDate: p.birthDate || "",
    birthPlace: p.birthPlace || "",
    alias: p.alias || "",
    education: p.education || "",
    occupation: p.occupation || "",
    phone: p.phone || (account && account.phoneNumber) || "",
    email: p.email || (account && account.email) || "",
    currentResidence: p.currentResidence || "",
    biography: p.biography || "",
  };
}

Page({
  data: {
    themeClass: "theme-default theme-light",
    loading: true,
    loadError: "",
    saving: false,
    formError: "",
    sexOptions: SEX_OPTIONS,
    educationOptions: ["未填写", ...EDUCATION_OPTIONS],
    educationIndex: 0,
    profile: buildFormFromAccount(null),
  },

  _unsubTheme: null,

  onLoad() {
    this._unsubTheme = subscribeThemeChange(() => {
      applyPageTheme(this);
    });
    applyPageTheme(this);
    this.loadProfile();
  },

  onUnload() {
    if (this._unsubTheme) {
      this._unsubTheme();
      this._unsubTheme = null;
    }
  },

  async loadProfile() {
    this.setData({ loading: true, loadError: "" });
    try {
      const account = await authedGet("/api/v1/account");
      const form = buildFormFromAccount(account);
      const eduIdx = form.education
        ? EDUCATION_OPTIONS.indexOf(form.education) + 1
        : 0;
      this.setData({
        loading: false,
        profile: form,
        educationIndex: eduIdx >= 0 ? eduIdx : 0,
      });
    } catch (err) {
      this.setData({
        loading: false,
        loadError: (err && err.message) || "加载个人资料失败，请稍后重试",
      });
    }
  },

  onFieldInput(e) {
    const field = e.currentTarget.dataset.field;
    if (!field) return;
    this.setData({
      [`profile.${field}`]: e.detail.value,
      formError: "",
    });
  },

  onSelectSex(e) {
    const sex = e.currentTarget.dataset.sex;
    if (!sex) return;
    this.setData({
      "profile.sex": sex,
      formError: "",
    });
  },

  onBirthDateChange(e) {
    this.setData({
      "profile.birthDate": e.detail.value || "",
      formError: "",
    });
  },

  onEducationChange(e) {
    const idx = Number(e.detail.value);
    const val = idx > 0 ? EDUCATION_OPTIONS[idx - 1] || "" : "";
    this.setData({
      educationIndex: idx >= 0 ? idx : 0,
      "profile.education": val,
      formError: "",
    });
  },

  async onSave() {
    if (this.data.saving) return;
    const p = this.data.profile;
    const name = String(p.name || "").trim();
    const sex = String(p.sex || "").trim();
    const birthDate = String(p.birthDate || "").trim();

    if (!name) {
      this.setData({ formError: "请输入姓名" });
      return;
    }
    if (!sex) {
      this.setData({ formError: "请选择性别" });
      return;
    }
    if (!birthDate) {
      this.setData({ formError: "请选择出生日期" });
      return;
    }

    this.setData({ saving: true, formError: "" });
    try {
      const updated = await authedMutate("PATCH", "/api/v1/account", {
        name,
        profile: {
          sex,
          birthDate,
          birthPlace: trimOrNull(p.birthPlace),
          alias: trimOrNull(p.alias),
          education: trimOrNull(p.education),
          occupation: trimOrNull(p.occupation),
          phone: trimOrNull(p.phone),
          email: trimOrNull(p.email),
          currentResidence: trimOrNull(p.currentResidence),
          biography: trimOrNull(p.biography),
        },
      });

      const stored = getStoredSession();
      if (stored && stored.token && stored.user) {
        saveSession(stored.token, {
          ...stored.user,
          name: (updated && updated.name) || name,
        });
      }
      clearGetCache();

      const form = buildFormFromAccount(updated);
      const eduIdx = form.education
        ? EDUCATION_OPTIONS.indexOf(form.education) + 1
        : 0;
      this.setData({
        profile: form,
        educationIndex: eduIdx >= 0 ? eduIdx : 0,
      });

      wx.showToast({ title: "已保存个人资料", icon: "success" });
    } catch (err) {
      this.setData({
        formError: (err && err.message) || "保存失败，请稍后重试",
      });
    } finally {
      this.setData({ saving: false });
    }
  },
});
