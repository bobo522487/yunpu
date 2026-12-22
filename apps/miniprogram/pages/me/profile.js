const {
  authedGet,
  authedMutate,
  clearGetCache,
  getStoredSession,
  saveSession,
} = require("../../lib/session");
const { applyPageTheme, subscribeThemeChange } = require("../../lib/theme");
const {
  ACCOUNT_PROFILE_SEX_OPTIONS: SEX_OPTIONS,
  ACCOUNT_PRIVACY_OPTIONS,
  normalizeProfileSex,
  normalizePrivacyLevel,
  validateAccountProfile,
  buildAccountProfilePayload,
} = require("../../lib/account-profile");
const {
  EDUCATION_LEVEL_OPTIONS: EDUCATION_OPTIONS,
} = require("../../lib/generated/genealogy-core/index.js");

const SEX_RANGE = SEX_OPTIONS.map((option) => option.label);

function sexIndexOf(sex) {
  const idx = SEX_OPTIONS.findIndex((option) => option.key === sex);
  return idx >= 0 ? idx : 0;
}

function sexLabelOf(sex) {
  const found = SEX_OPTIONS.find((option) => option.key === sex);
  return found ? found.label : "";
}

function buildFormFromAccount(account) {
  const p = (account && account.profile) || {};
  return {
    name: (account && account.name) || "",
    sex: normalizeProfileSex(p.sex),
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

function emptyErrors() {
  return { name: "", sex: "", birthDate: "" };
}

function firstErrorField(errors) {
  if (errors.name) return "#field-name";
  if (errors.sex) return "#field-sex";
  if (errors.birthDate) return "#field-birth-date";
  return "";
}

Page({
  data: {
    themeClass: "theme-default theme-light",
    loading: true,
    loadError: "",
    saving: false,
    formError: "",
    sexRange: SEX_RANGE,
    sexIndex: 0,
    sexLabel: "",
    privacyOptions: ACCOUNT_PRIVACY_OPTIONS,
    selectedPrivacy: "public",
    savedPrivacy: "public",
    birthDatePickerVisible: false,
    educationOptions: ["未填写", ...EDUCATION_OPTIONS],
    educationIndex: 0,
    errors: emptyErrors(),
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

  onShow() {
    applyPageTheme(this);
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
      const privacy = normalizePrivacyLevel(account && account.profilePrivacy);
      this.setData({
        loading: false,
        profile: form,
        sexIndex: sexIndexOf(form.sex),
        sexLabel: sexLabelOf(form.sex),
        educationIndex: eduIdx >= 0 ? eduIdx : 0,
        selectedPrivacy: privacy,
        savedPrivacy: privacy,
        errors: emptyErrors(),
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
    const patch = {
      [`profile.${field}`]: e.detail.value,
      formError: "",
    };
    if (this.data.errors[field]) {
      patch[`errors.${field}`] = "";
    }
    this.setData(patch);
  },

  onSexChange(e) {
    const idx = Number(e.detail.value);
    const option = SEX_OPTIONS[idx] || SEX_OPTIONS[0];
    this.setData({
      sexIndex: idx >= 0 && idx < SEX_OPTIONS.length ? idx : 0,
      sexLabel: option.label,
      "profile.sex": option.key,
      "errors.sex": "",
      formError: "",
    });
  },

  onOpenBirthDatePicker() {
    this.setData({ birthDatePickerVisible: true });
  },

  onBirthDateConfirm(e) {
    const value = (e && e.detail && e.detail.value) || "";
    this.setData({
      "profile.birthDate": value,
      "errors.birthDate": "",
      formError: "",
      birthDatePickerVisible: false,
    });
  },

  onBirthDateCancel() {
    this.setData({ birthDatePickerVisible: false });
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

  onSelectPrivacy(e) {
    if (this.data.saving) return;
    const value = e.currentTarget.dataset.value;
    if (value !== "public" && value !== "partial" && value !== "private") {
      return;
    }
    this.setData({ selectedPrivacy: value, formError: "" });
  },

  onOpenPrivacyPolicy() {
    if (typeof wx.openPrivacyContract === "function") {
      wx.openPrivacyContract({
        fail: () => {
          wx.showToast({ title: "打开失败", icon: "none" });
        },
      });
      return;
    }
    wx.showToast({ title: "打开失败", icon: "none" });
  },

  async onSave() {
    if (this.data.saving) return;
    const p = this.data.profile;

    const errors = validateAccountProfile(p);
    const errorField = firstErrorField(errors);
    if (errorField) {
      this.setData({ errors, formError: "" });
      wx.pageScrollTo({ selector: errorField, duration: 200 });
      return;
    }

    this.setData({ saving: true, formError: "", errors: emptyErrors() });
    try {
      const payload = buildAccountProfilePayload(p);
      const updated = await authedMutate("PATCH", "/api/v1/account", payload);

      // 隐私段落与资料共用底部「保存资料」按钮：可见范围有变化时再顺序提交隐私接口
      const privacyLevel = normalizePrivacyLevel(this.data.selectedPrivacy);
      let savedPrivacy = normalizePrivacyLevel(this.data.savedPrivacy);
      if (privacyLevel !== savedPrivacy) {
        await authedMutate("PATCH", "/api/v1/account/privacy", {
          profilePrivacy: privacyLevel,
        });
        savedPrivacy = privacyLevel;
      }

      const stored = getStoredSession();
      if (stored && stored.token && stored.user) {
        saveSession(stored.token, {
          ...stored.user,
          name: (updated && updated.name) || payload.name,
        });
      }
      clearGetCache();

      const form = buildFormFromAccount(updated);
      const eduIdx = form.education
        ? EDUCATION_OPTIONS.indexOf(form.education) + 1
        : 0;
      this.setData({
        profile: form,
        sexIndex: sexIndexOf(form.sex),
        sexLabel: sexLabelOf(form.sex),
        educationIndex: eduIdx >= 0 ? eduIdx : 0,
        selectedPrivacy: savedPrivacy,
        savedPrivacy,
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
