const { createYunpuClient } = require("../../lib/yunpu-client");
const {
  ensureMiniProgramSession,
  getStoredSession,
  sendLoginSmsCode,
  loginWithSms,
  authedMutate,
  setActiveProjectId,
  setActiveLineageId,
} = require("../../lib/session");
const { applyPageTheme, subscribeThemeChange } = require("../../lib/theme");
const { createSmsCooldown } = require("../../lib/sms-cooldown");

const apiClient = createYunpuClient();

// ADR-0153：性别枚举保留 male/female/unknown，界面仅展示「男 / 女」
const SEX_OPTIONS = [
  { key: "male", label: "男" },
  { key: "female", label: "女" },
];
const SEX_RANGE = SEX_OPTIONS.map((option) => option.label);

function normalizeSex(sex) {
  return SEX_OPTIONS.some((option) => option.key === sex) ? sex : "";
}

function sexIndexOf(sex) {
  const idx = SEX_OPTIONS.findIndex((option) => option.key === sex);
  return idx >= 0 ? idx : 0;
}

function sexLabelOf(sex) {
  const found = SEX_OPTIONS.find((option) => option.key === sex);
  return found ? found.label : "";
}

function emptyErrors() {
  return { displayName: "", sex: "", birthDate: "" };
}

const {
  EDUCATION_LEVEL_OPTIONS: EDUCATION_OPTIONS,
} = require("../../lib/generated/genealogy-core/index.js");

function createEmptyProfile(user) {
  return {
    displayName: "",
    sex: "",
    birthDate: "",
    birthPlace: "",
    alias: "",
    education: "",
    occupation: "",
    phone: (user && user.phoneNumber) || "",
    email: "",
    currentResidence: "",
    biography: "",
  };
}

Page({
  data: {
    themeClass: "theme-default theme-light",
    token: "",
    loading: true,
    invalidReason: "",
    step: "profile", // login | profile | verify | already_member | done
    preview: null,

    // 登录态表单
    loginPhone: "",
    loginCode: "",
    loginSending: false,
    loginCooldown: 0,
    loginSubmitting: false,
    loginError: "",

    // 个人资料表单
    sexRange: SEX_RANGE,
    sexIndex: 0,
    sexLabel: "",
    educationOptions: EDUCATION_OPTIONS,
    educationIndex: 0,
    errors: emptyErrors(),
    profile: createEmptyProfile(null),
    submittingProfile: false,
    profileError: "",

    // 自助手机号验证
    verifyPhone: "",
    verifyCode: "",
    verifySending: false,
    verifyCooldown: 0,
    verifyMatched: false,
    verifyNotice: "",
    verifySubmitting: false,
    verifyError: "",

    verifiedResult: null,
  },

  _unsubTheme: null,
  _loginCooldown: null,
  _verifyCooldown: null,

  onLoad(options) {
    this._unsubTheme = subscribeThemeChange(() => {
      applyPageTheme(this);
    });
    applyPageTheme(this);

    const token = decodeURIComponent(
      String((options && options.token) || ""),
    ).trim();
    if (!token) {
      this.setData({
        loading: false,
        invalidReason: "缺少邀请参数，请重新点击微信邀请卡片打开。",
      });
      return;
    }

    this.setData({ token });
    this.bootstrap(token);
  },

  onShow() {
    applyPageTheme(this);
  },

  onUnload() {
    if (this._unsubTheme) {
      this._unsubTheme();
      this._unsubTheme = null;
    }
    if (this._loginCooldown) {
      this._loginCooldown.stop();
      this._loginCooldown = null;
    }
    if (this._verifyCooldown) {
      this._verifyCooldown.stop();
      this._verifyCooldown = null;
    }
  },

  async fetchInvitePreview(token, bearerToken) {
    const res = await apiClient.apiRequest({
      method: "GET",
      path: "/api/v1/invites/preview",
      query: { token },
      token: bearerToken || "",
    });
    if (
      res.statusCode >= 200 &&
      res.statusCode < 300 &&
      res.data &&
      res.data.ok
    ) {
      return res.data.data;
    }
    const msg =
      (res.data && res.data.error && res.data.error.message) ||
      "邀请链接无效或已失效";
    throw new Error(msg);
  },

  async bootstrap(token) {
    this.setData({ loading: true, invalidReason: "" });
    try {
      const session = await ensureMiniProgramSession().catch(() => ({
        authenticated: false,
        user: null,
      }));
      const stored = getStoredSession();
      const bearer =
        session && session.authenticated && stored ? stored.token : "";

      const preview = await this.fetchInvitePreview(token, bearer);
      if (preview.alreadyMember) {
        this.setData({
          loading: false,
          preview,
          step: "already_member",
        });
        return;
      }

      if (preview.status !== "pending") {
        this.setData({
          loading: false,
          preview,
          invalidReason: "该邀请链接已被撤销或已使用完毕。",
        });
        return;
      }
      if (preview.isExpired) {
        this.setData({
          loading: false,
          preview,
          invalidReason: "该邀请链接已过期，请联系家族管理员重新分享。",
        });
        return;
      }
      if (preview.isExhausted) {
        this.setData({
          loading: false,
          preview,
          invalidReason: "该邀请链接已达到使用人数上限。",
        });
        return;
      }

      if (!session || !session.authenticated) {
        this.setData({
          loading: false,
          preview,
          step: "login",
        });
        return;
      }

      const user = session.user || (stored && stored.user) || null;
      const baseProfile = createEmptyProfile(user);
      const saved = preview.applicantProfile || null;
      const mergedProfile = saved
        ? {
            ...baseProfile,
            name: saved.displayName || saved.name || baseProfile.name,
            sex: normalizeSex(saved.sex) || baseProfile.sex,
            birthDate: saved.birthDate || "",
            birthPlace: saved.birthPlace || "",
            alias: saved.alias || "",
            education: saved.education || "",
            occupation: saved.occupation || "",
            phone: saved.phone || baseProfile.phone,
            email: saved.email || baseProfile.email,
            currentResidence: saved.currentResidence || "",
            biography: saved.biography || "",
          }
        : baseProfile;
      const eduIdx = EDUCATION_OPTIONS.indexOf(mergedProfile.education || "");

      const hasPendingReq = preview.joinRequestStatus === "pending";
      this.setData({
        loading: false,
        preview,
        profile: mergedProfile,
        sexIndex: sexIndexOf(mergedProfile.sex),
        sexLabel: sexLabelOf(mergedProfile.sex),
        educationIndex: eduIdx >= 0 ? eduIdx : 0,
        errors: emptyErrors(),
        verifyPhone: mergedProfile.phone || "",
        step: hasPendingReq ? "verify" : "profile",
      });
    } catch (err) {
      this.setData({
        loading: false,
        invalidReason: (err && err.message) || "读取邀请信息失败，请稍后重试。",
      });
    }
  },

  // ---- 登录步骤 ----
  onLoginPhoneInput(e) {
    this.setData({ loginPhone: e.detail.value, loginError: "" });
  },

  onLoginCodeInput(e) {
    this.setData({ loginCode: e.detail.value, loginError: "" });
  },

  async onSendLoginSms() {
    const phone = String(this.data.loginPhone || "").trim();
    if (!/^1\d{10}$/.test(phone)) {
      this.setData({ loginError: "请输入有效的 11 位手机号" });
      return;
    }
    this.setData({ loginSending: true, loginError: "" });
    try {
      const res = await sendLoginSmsCode(phone);
      const cooldown = (res && res.cooldownSeconds) || 60;
      this._getCooldown("login").start(cooldown);
      wx.showToast({
        title:
          res && res.devCode ? `测试验证码: ${res.devCode}` : "验证码已发送",
        icon: "none",
      });
    } catch (err) {
      this.setData({ loginError: (err && err.message) || "发送验证码失败" });
    } finally {
      this.setData({ loginSending: false });
    }
  },

  async onSubmitLogin() {
    const phone = String(this.data.loginPhone || "").trim();
    const code = String(this.data.loginCode || "").trim();
    if (!/^1\d{10}$/.test(phone)) {
      this.setData({ loginError: "请输入有效的 11 位手机号" });
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      this.setData({ loginError: "请输入 6 位数字验证码" });
      return;
    }
    this.setData({ loginSubmitting: true, loginError: "" });
    try {
      await loginWithSms(phone, code);
      await this.bootstrap(this.data.token);
    } catch (err) {
      this.setData({
        loginError: (err && err.message) || "登录失败，请检查验证码",
      });
    } finally {
      this.setData({ loginSubmitting: false });
    }
  },

  // ---- 个人资料填写步骤 ----
  onProfileInput(e) {
    const field = e.currentTarget.dataset.field;
    if (!field) return;
    const patch = {
      [`profile.${field}`]: e.detail.value,
      profileError: "",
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
      profileError: "",
    });
  },

  onBirthDateChange(e) {
    this.setData({
      "profile.birthDate": e.detail.value || "",
      "errors.birthDate": "",
      profileError: "",
    });
  },

  onEducationChange(e) {
    const idx = Number(e.detail.value);
    const val = EDUCATION_OPTIONS[idx] || "";
    this.setData({
      educationIndex: idx >= 0 ? idx : 0,
      "profile.education": val,
      profileError: "",
    });
  },

  async onSubmitProfile() {
    const p = this.data.profile;
    const displayName = String(p.displayName || "").trim();
    const sex = normalizeSex(p.sex);
    const birthDate = String(p.birthDate || "").trim();

    const errors = emptyErrors();
    if (!displayName) errors.displayName = "请输入姓名";
    if (!sex) errors.sex = "请选择性别";
    if (!birthDate) errors.birthDate = "请选择出生日期";
    const errorField = errors.displayName
      ? "#field-displayName"
      : errors.sex
        ? "#field-sex"
        : errors.birthDate
          ? "#field-birthDate"
          : "";
    if (errorField) {
      this.setData({ errors, profileError: "" });
      wx.pageScrollTo({ selector: errorField, duration: 200 });
      return;
    }

    this.setData({
      submittingProfile: true,
      profileError: "",
      errors: emptyErrors(),
    });
    try {
      const result = await authedMutate(
        "POST",
        "/api/v1/invites/submit-profile",
        {
          token: this.data.token,
          profile: {
            displayName,
            sex,
            birthDate,
            birthPlace: String(p.birthPlace || "").trim() || null,
            alias: String(p.alias || "").trim() || null,
            education: String(p.education || "").trim() || null,
            occupation: String(p.occupation || "").trim() || null,
            phone: String(p.phone || "").trim() || null,
            email: String(p.email || "").trim() || null,
            currentResidence: String(p.currentResidence || "").trim() || null,
            biography: String(p.biography || "").trim() || null,
          },
        },
      );

      if (result && result.status === "already_member") {
        this.setData({ step: "already_member" });
        return;
      }

      this.setData({
        step: "verify",
        verifyPhone: String(p.phone || "").trim() || this.data.verifyPhone,
        verifyMatched: false,
        verifyNotice: "",
        verifyCode: "",
        verifyError: "",
      });
      wx.showToast({ title: "资料已提交", icon: "success" });
    } catch (err) {
      this.setData({
        profileError: (err && err.message) || "提交资料失败，请稍后重试",
      });
    } finally {
      this.setData({ submittingProfile: false });
    }
  },

  // ---- 自助手机号验证步骤 ----
  onVerifyPhoneInput(e) {
    this.setData({
      verifyPhone: e.detail.value,
      verifyError: "",
    });
  },

  onVerifyCodeInput(e) {
    this.setData({
      verifyCode: e.detail.value,
      verifyError: "",
    });
  },

  async onSendVerifySms() {
    const phone = String(this.data.verifyPhone || "").trim();
    if (!/^1\d{10}$/.test(phone)) {
      this.setData({
        verifyMatched: false,
        verifyNotice: "请输入有效的 11 位手机号后再查询",
      });
      return;
    }

    this.setData({ verifySending: true, verifyError: "", verifyNotice: "" });
    try {
      const res = await authedMutate(
        "POST",
        "/api/v1/invites/self-verify/sms/send",
        {
          token: this.data.token,
          phone,
        },
      );

      if (!res || !res.matched) {
        this.setData({
          verifyMatched: false,
          verifyNotice:
            (res && res.message) ||
            "谱系中未找到该手机号对应的族人，请等待家族管理员人工审核",
        });
        return;
      }

      const cooldown = res.resendAfterSeconds || 60;
      this._getCooldown("verify").start(cooldown);
      this.setData({
        verifyMatched: true,
        verifyNotice: res.devCode
          ? `${res.message}（测试验证码：${res.devCode}）`
          : res.message,
      });
    } catch (err) {
      this.setData({
        verifyMatched: false,
        verifyNotice: (err && err.message) || "查询失败，请稍后重试",
      });
    } finally {
      this.setData({ verifySending: false });
    }
  },

  async onConfirmVerify() {
    const phone = String(this.data.verifyPhone || "").trim();
    const code = String(this.data.verifyCode || "").trim();
    if (!/^\d{6}$/.test(code)) {
      this.setData({ verifyError: "请输入 6 位数字验证码" });
      return;
    }

    this.setData({ verifySubmitting: true, verifyError: "" });
    try {
      const res = await authedMutate(
        "POST",
        "/api/v1/invites/self-verify/sms/verify",
        {
          token: this.data.token,
          phone,
          code,
        },
      );
      if (res && res.projectId) {
        setActiveProjectId(res.projectId);
      }
      if (res && res.lineageId) {
        setActiveLineageId(res.lineageId);
      }
      this.setData({
        step: "done",
        verifiedResult: res,
      });
    } catch (err) {
      this.setData({
        verifyError: (err && err.message) || "验证码校验失败，请重试",
      });
    } finally {
      this.setData({ verifySubmitting: false });
    }
  },

  onEditProfile() {
    this.setData({ step: "profile", profileError: "", errors: emptyErrors() });
  },

  onEnterFamily() {
    const preview = this.data.preview;
    if (preview && preview.projectId) {
      setActiveProjectId(preview.projectId);
    }
    wx.switchTab({ url: "/pages/lineage/tree" });
  },

  onEnterVerifiedFamily() {
    wx.switchTab({ url: "/pages/lineage/tree" });
  },

  onGoHome() {
    wx.switchTab({ url: "/pages/family/index" });
  },

  _getCooldown(kind) {
    if (kind === "login") {
      if (!this._loginCooldown) {
        this._loginCooldown = createSmsCooldown({
          onTick: (value) => this.setData({ loginCooldown: value }),
        });
      }
      return this._loginCooldown;
    }
    if (!this._verifyCooldown) {
      this._verifyCooldown = createSmsCooldown({
        onTick: (value) => this.setData({ verifyCooldown: value }),
      });
    }
    return this._verifyCooldown;
  },
});
