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

// ADR-0147: account profile sex converges to the person-editor three values.
const SEX_OPTIONS = [
  { key: "male", label: "男性" },
  { key: "female", label: "女性" },
  { key: "unknown", label: "未知" },
];
const SEX_RANGE = SEX_OPTIONS.map((option) => option.label);

function sexIndexOf(sex) {
  const idx = SEX_OPTIONS.findIndex((option) => option.key === sex);
  return idx >= 0 ? idx : 0;
}

function sexLabelOf(sex) {
  const found = SEX_OPTIONS.find((option) => option.key === sex);
  return found ? found.label : "";
}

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

function emptyErrors() {
  return { name: "", sex: "", birthDate: "" };
}

function validateProfile(profile) {
  const errors = emptyErrors();
  if (!String(profile.name || "").trim()) errors.name = "请输入姓名";
  if (!String(profile.sex || "").trim()) errors.sex = "请选择性别";
  if (!String(profile.birthDate || "").trim())
    errors.birthDate = "请选择出生日期";
  return errors;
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
      this.setData({
        loading: false,
        profile: form,
        sexIndex: sexIndexOf(form.sex),
        sexLabel: sexLabelOf(form.sex),
        educationIndex: eduIdx >= 0 ? eduIdx : 0,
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

  onBirthDateChange(e) {
    this.setData({
      "profile.birthDate": e.detail.value || "",
      "errors.birthDate": "",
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

    const errors = validateProfile(p);
    const errorField = firstErrorField(errors);
    if (errorField) {
      this.setData({ errors, formError: "" });
      wx.pageScrollTo({ selector: errorField, duration: 200 });
      return;
    }

    this.setData({ saving: true, formError: "", errors: emptyErrors() });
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
        sexIndex: sexIndexOf(form.sex),
        sexLabel: sexLabelOf(form.sex),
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
