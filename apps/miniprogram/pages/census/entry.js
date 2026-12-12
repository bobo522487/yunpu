const {
  USE_CLOUD_RELAY,
  CLOUD_FUNCTION_NAME,
  API_BASE_URL,
} = require("../../config");

const DIRECT_ROUTES = {
  "census.session": "/api/v1/census/mp/session",
  "census.inspect": "/api/v1/census/mp/inspect",
  "census.submit": "/api/v1/census/mp/submissions",
  "census.my.update": "/api/v1/census/mp/my-submissions/update",
  "census.avatar.upload": "/api/v1/census/mp/avatar-upload",
  "census.avatar.preview": "/api/v1/census/mp/avatar-preview",
};

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

function inferImageContentType(filePath) {
  const lower = String(filePath || "").toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  return "image/jpeg";
}

const RELATION_OPTIONS = [
  { value: "child", label: "子女 / 晚辈" },
  { value: "grandchild", label: "孙辈" },
  { value: "sibling", label: "同辈兄弟姊妹" },
  { value: "self", label: "本人" },
  { value: "parent", label: "父辈 / 长辈" },
  { value: "other", label: "其他亲属" },
];

const SEX_OPTIONS = [
  { value: "male", label: "男" },
  { value: "female", label: "女" },
  { value: "unknown", label: "未知" },
];

function createEmptyMember(defaultSex = "male") {
  return {
    displayName: "",
    sex: defaultSex,
    generationWord: "",
    courtesyName: "",
    artName: "",
    isLiving: true,
    birthDate: "",
    deathDate: "",
    education: "",
    occupation: "",
    currentResidence: "",
    biography: "",
    phone: "",
    idCard: "",
    avatarMediaId: null,
    avatarPreviewUrl: "",
    avatarUploading: false,
    showMore: false,
  };
}

function callCensusApi(action, body) {
  return new Promise((resolve, reject) => {
    if (USE_CLOUD_RELAY && wx.cloud) {
      wx.cloud.callFunction({
        name: CLOUD_FUNCTION_NAME,
        data: { action, body },
        success: (res) => {
          const result = res.result || {};
          resolve({
            statusCode: result.statusCode || 500,
            data: result.data || null,
          });
        },
        fail: (err) => reject(err),
      });
      return;
    }

    const base = API_BASE_URL.replace(/\/+$/, "");
    const route = DIRECT_ROUTES[action];
    wx.request({
      url: `${base}${route}`,
      method: "POST",
      header: { "content-type": "application/json" },
      data: body,
      success: (res) => resolve({ statusCode: res.statusCode, data: res.data }),
      fail: (err) => reject(err),
    });
  });
}

function draftStorageKey(code) {
  return `yunpu_census_draft_${code}`;
}

function sanitizeMemberForSubmit(member, collectIdCard) {
  const payload = {
    displayName: (member.displayName || "").trim(),
    sex: member.sex || "unknown",
    isLiving: member.isLiving !== false,
  };
  const optionalKeys = [
    "generationWord",
    "courtesyName",
    "artName",
    "birthDate",
    "deathDate",
    "education",
    "occupation",
    "currentResidence",
    "biography",
    "phone",
  ];
  for (const key of optionalKeys) {
    const val = (member[key] || "").trim();
    if (val) payload[key] = val;
  }
  if (collectIdCard) {
    const idCard = (member.idCard || "").trim();
    if (idCard) payload.idCard = idCard;
  }
  if (member.avatarMediaId) {
    payload.avatarMediaId = member.avatarMediaId;
  }
  return payload;
}

Page({
  data: {
    code: "",
    phase: "loading", // loading | unavailable | passcode | form | done
    unavailableTitle: "采丁任务不可用",
    unavailableDesc: "",
    errorMsg: "",
    mpToken: "",
    task: null,
    passcodeInput: "",
    verifiedPasscode: "",
    verifyingPasscode: false,
    submitting: false,
    receipt: null,
    draftRestored: false,
    editSubmissionId: "",
    editRejectReason: "",

    relationOptions: RELATION_OPTIONS,
    relationLabels: RELATION_OPTIONS.map((o) => o.label),
    relationIndex: 0,
    relationNote: "",
    sexOptions: SEX_OPTIONS,

    mainPerson: createEmptyMember("male"),
    hasSpouse: false,
    spouse: createEmptyMember("female"),
    children: [],
    submitterPhone: "",
  },

  onLoad(options) {
    let rawScene = options && (options.scene || options.code);
    if (!rawScene && options && options.q) {
      try {
        const decodedUrl = decodeURIComponent(options.q);
        const match = /[?&](?:code|scene)=([^&#]+)/i.exec(decodedUrl);
        if (match && match[1]) {
          rawScene = match[1];
        }
      } catch (_) {
        // ignore malformed q parameter
      }
    }
    const code = rawScene ? decodeURIComponent(rawScene).trim() : "";
    const editSubmissionId =
      options && options.editId ? decodeURIComponent(options.editId).trim() : "";
    if (!code) {
      this.setData({
        phase: "unavailable",
        unavailableTitle: "缺少采丁任务码",
        unavailableDesc: "请通过家族修谱人分享的采丁海报小程序码扫码进入。",
      });
      return;
    }

    this.setData({ code, editSubmissionId });
    this.bootstrap(code);
  },

  bootstrap(code) {
    this.setData({ phase: "loading", errorMsg: "" });
    Promise.all([this.ensureMpSession(), callCensusApi("census.inspect", { code })])
      .then(([, inspectRes]) => {
        this.applyInspectResult(inspectRes, code);
      })
      .catch(() => {
        this.setData({
          phase: "unavailable",
          unavailableTitle: "暂时无法连接云谱服务",
          unavailableDesc: USE_CLOUD_RELAY
            ? "云函数中继调用失败，请确认已部署最新版 yunpu-auth-relay 并配置 YUNPU_API_BASE_URL。"
            : "网络连接失败，请检查小程序服务器域名配置后重试。",
        });
      });
  },

  ensureMpSession() {
    if (this.data.mpToken) {
      return Promise.resolve(this.data.mpToken);
    }
    return new Promise((resolve, reject) => {
      wx.login({
        success: (loginRes) => {
          if (!loginRes.code) {
            reject(new Error("missing_js_code"));
            return;
          }
          callCensusApi("census.session", { jsCode: loginRes.code })
            .then((res) => {
              const payload = res.data && res.data.data;
              if (res.statusCode === 200 && payload && payload.mpToken) {
                this.setData({ mpToken: payload.mpToken });
                resolve(payload.mpToken);
                return;
              }
              reject(new Error("session_exchange_failed"));
            })
            .catch(reject);
        },
        fail: reject,
      });
    });
  },

  applyInspectResult(res, code) {
    const task = res.data && res.data.data && res.data.data.task;
    if (res.statusCode !== 200 || !task) {
      this.setData({
        phase: "unavailable",
        unavailableTitle: "采丁任务不存在或已失效",
        unavailableDesc:
          (res.data && res.data.message) || "请向修谱人确认最新的采丁海报。",
      });
      return;
    }

    if (!task.accepting) {
      const reasonMap = {
        paused: "该采丁任务当前已暂停收集，请稍后再试或联系修谱人。",
        closed: "该采丁任务已关闭，不再接受新的信息登记。",
        expired: "该采丁任务已过截止日期，请联系修谱人延期或获取新海报。",
      };
      this.setData({
        task,
        phase: "unavailable",
        unavailableTitle: task.title || "采丁任务已暂停",
        unavailableDesc:
          reasonMap[task.unavailableReason] || "当前任务暂不可填报。",
      });
      return;
    }

    if (task.requiresPasscode && !task.passcodeVerified) {
      this.setData({ task, phase: "passcode", errorMsg: "" });
      return;
    }

    this.setData({ task, phase: "form", errorMsg: "" });
    if (this.data.editSubmissionId) {
      this.restoreEditPayload(this.data.editSubmissionId);
    } else {
      this.restoreDraft(code);
    }
  },

  onPasscodeInput(e) {
    this.setData({
      passcodeInput: (e.detail && e.detail.value) || "",
      errorMsg: "",
    });
  },

  onVerifyPasscode() {
    const passcode = (this.data.passcodeInput || "").trim();
    if (!passcode) {
      this.setData({ errorMsg: "请输入修谱人提供的填报口令" });
      return;
    }
    this.setData({ verifyingPasscode: true, errorMsg: "" });
    callCensusApi("census.inspect", { code: this.data.code, passcode })
      .then((res) => {
        if (res.statusCode === 200 && res.data && res.data.data && res.data.data.task) {
          this.setData({
            verifiedPasscode: passcode,
            verifyingPasscode: false,
          });
          this.applyInspectResult(res, this.data.code);
          return;
        }
        this.setData({
          verifyingPasscode: false,
          errorMsg:
            (res.data && res.data.message) || "口令不正确，请向修谱人核实",
        });
      })
      .catch(() => {
        this.setData({
          verifyingPasscode: false,
          errorMsg: "校验口令失败，请检查网络后重试",
        });
      });
  },

  persistDraft() {
    if (!this.data.code || this.data.phase !== "form") return;
    try {
      wx.setStorageSync(draftStorageKey(this.data.code), {
        relationIndex: this.data.relationIndex,
        relationNote: this.data.relationNote,
        mainPerson: this.data.mainPerson,
        hasSpouse: this.data.hasSpouse,
        spouse: this.data.spouse,
        children: this.data.children,
        submitterPhone: this.data.submitterPhone,
      });
    } catch {
      // ignore storage quota errors
    }
  },

  restoreDraft(code) {
    try {
      const saved = wx.getStorageSync(draftStorageKey(code));
      if (!saved || typeof saved !== "object") return;
      this.setData({
        relationIndex:
          typeof saved.relationIndex === "number" ? saved.relationIndex : 0,
        relationNote: saved.relationNote || "",
        mainPerson: Object.assign(
          createEmptyMember("male"),
          saved.mainPerson || {},
        ),
        hasSpouse: Boolean(saved.hasSpouse),
        spouse: Object.assign(createEmptyMember("female"), saved.spouse || {}),
        children: Array.isArray(saved.children)
          ? saved.children.map((c) => Object.assign(createEmptyMember("male"), c))
          : [],
        submitterPhone: saved.submitterPhone || "",
        draftRestored: true,
      }, () => this.hydrateAvatarPreviews());
    } catch {
      // ignore storage errors
    }
  },

  clearDraft() {
    if (!this.data.code) return;
    try {
      wx.removeStorageSync(draftStorageKey(this.data.code));
    } catch {
      // ignore
    }
  },

  onRelationChange(e) {
    this.setData(
      { relationIndex: Number(e.detail.value) || 0 },
      () => this.persistDraft(),
    );
  },

  onRelationNoteInput(e) {
    this.setData(
      { relationNote: (e.detail && e.detail.value) || "" },
      () => this.persistDraft(),
    );
  },

  onSubmitterPhoneInput(e) {
    this.setData(
      { submitterPhone: (e.detail && e.detail.value) || "" },
      () => this.persistDraft(),
    );
  },

  onMemberFieldInput(e) {
    const { role, field, index } = e.currentTarget.dataset;
    const value = e.detail && e.detail.value !== undefined ? e.detail.value : "";
    if (role === "main") {
      this.setData({ [`mainPerson.${field}`]: value }, () => this.persistDraft());
    } else if (role === "spouse") {
      this.setData({ [`spouse.${field}`]: value }, () => this.persistDraft());
    } else if (role === "child") {
      this.setData(
        { [`children[${index}].${field}`]: value },
        () => this.persistDraft(),
      );
    }
  },

  onMemberSexTap(e) {
    const { role, value, index } = e.currentTarget.dataset;
    if (role === "main") {
      this.setData({ "mainPerson.sex": value }, () => this.persistDraft());
    } else if (role === "spouse") {
      this.setData({ "spouse.sex": value }, () => this.persistDraft());
    } else if (role === "child") {
      this.setData(
        { [`children[${index}].sex`]: value },
        () => this.persistDraft(),
      );
    }
  },

  onMemberLivingSwitch(e) {
    const { role, index } = e.currentTarget.dataset;
    const checked = Boolean(e.detail && e.detail.value);
    if (role === "main") {
      this.setData({ "mainPerson.isLiving": checked }, () => this.persistDraft());
    } else if (role === "spouse") {
      this.setData({ "spouse.isLiving": checked }, () => this.persistDraft());
    } else if (role === "child") {
      this.setData(
        { [`children[${index}].isLiving`]: checked },
        () => this.persistDraft(),
      );
    }
  },

  onToggleMore(e) {
    const { role, index } = e.currentTarget.dataset;
    if (role === "main") {
      this.setData({ "mainPerson.showMore": !this.data.mainPerson.showMore });
    } else if (role === "spouse") {
      this.setData({ "spouse.showMore": !this.data.spouse.showMore });
    } else if (role === "child") {
      const current = this.data.children[index];
      if (!current) return;
      this.setData({ [`children[${index}].showMore`]: !current.showMore });
    }
  },

  onToggleSpouse(e) {
    this.setData(
      { hasSpouse: Boolean(e.detail && e.detail.value) },
      () => this.persistDraft(),
    );
  },

  onAddChild() {
    if (this.data.children.length >= 20) {
      wx.showToast({ title: "单次最多填写 20 位子女", icon: "none" });
      return;
    }
    const next = this.data.children.concat([createEmptyMember("male")]);
    this.setData({ children: next }, () => this.persistDraft());
  },

  onRemoveChild(e) {
    const index = Number(e.currentTarget.dataset.index);
    const next = this.data.children.filter((_, i) => i !== index);
    this.setData({ children: next }, () => this.persistDraft());
  },

  setMemberAvatarFields(role, index, patch, persist) {
    const prefix =
      role === "main"
        ? "mainPerson"
        : role === "spouse"
          ? "spouse"
          : `children[${index}]`;
    const updates = {};
    Object.keys(patch).forEach((k) => {
      updates[`${prefix}.${k}`] = patch[k];
    });
    this.setData(updates, () => {
      if (persist) this.persistDraft();
    });
  },

  hydrateAvatarPreviews() {
    const targets = [];
    if (this.data.mainPerson && this.data.mainPerson.avatarMediaId && !this.data.mainPerson.avatarPreviewUrl) {
      targets.push({ role: "main", index: 0, assetId: this.data.mainPerson.avatarMediaId });
    }
    if (this.data.hasSpouse && this.data.spouse && this.data.spouse.avatarMediaId && !this.data.spouse.avatarPreviewUrl) {
      targets.push({ role: "spouse", index: 0, assetId: this.data.spouse.avatarMediaId });
    }
    (this.data.children || []).forEach((child, idx) => {
      if (child && child.avatarMediaId && !child.avatarPreviewUrl) {
        targets.push({ role: "child", index: idx, assetId: child.avatarMediaId });
      }
    });
    if (targets.length === 0 || !this.data.code) return;

    this.ensureMpSession()
      .then((mpToken) => {
        targets.forEach((t) => {
          callCensusApi("census.avatar.preview", {
            mpToken,
            code: this.data.code,
            passcode: this.data.verifiedPasscode || undefined,
            assetId: t.assetId,
          })
            .then((res) => {
              const avatar = res.data && res.data.data && res.data.data.avatar;
              if (res.statusCode === 200 && avatar && avatar.dataUrl) {
                this.setMemberAvatarFields(
                  t.role,
                  t.index,
                  { avatarPreviewUrl: avatar.dataUrl },
                  false,
                );
              }
            })
            .catch(() => {});
        });
      })
      .catch(() => {});
  },

  onChooseAvatar(e) {
    const { role, index } = e.currentTarget.dataset;
    const childIdx = Number(index) || 0;
    wx.chooseMedia({
      count: 1,
      mediaType: ["image"],
      sizeType: ["compressed"],
      sourceType: ["album", "camera"],
      success: (chooseRes) => {
        const file =
          chooseRes && chooseRes.tempFiles && chooseRes.tempFiles[0];
        if (!file || !file.tempFilePath) return;
        if (typeof file.size === "number" && file.size > MAX_AVATAR_BYTES) {
          wx.showToast({ title: "头像图片不能超过 2 MB", icon: "none" });
          return;
        }
        this.setMemberAvatarFields(
          role,
          childIdx,
          { avatarUploading: true },
          false,
        );
        const fs = wx.getFileSystemManager();
        fs.readFile({
          filePath: file.tempFilePath,
          encoding: "base64",
          success: (readRes) => {
            const contentType = inferImageContentType(file.tempFilePath);
            this.ensureMpSession()
              .then((mpToken) =>
                callCensusApi("census.avatar.upload", {
                  mpToken,
                  code: this.data.code,
                  passcode: this.data.verifiedPasscode || undefined,
                  contentType,
                  dataBase64: readRes.data,
                }),
              )
              .then((res) => {
                const avatar =
                  res.data && res.data.data && res.data.data.avatar;
                if (
                  (res.statusCode === 201 || res.statusCode === 200) &&
                  avatar &&
                  avatar.assetId
                ) {
                  this.setMemberAvatarFields(
                    role,
                    childIdx,
                    {
                      avatarMediaId: avatar.assetId,
                      avatarPreviewUrl: file.tempFilePath,
                      avatarUploading: false,
                    },
                    true,
                  );
                  wx.showToast({ title: "头像已上传", icon: "success" });
                  return;
                }
                this.setMemberAvatarFields(
                  role,
                  childIdx,
                  { avatarUploading: false },
                  false,
                );
                wx.showToast({
                  title: (res.data && res.data.message) || "头像上传失败",
                  icon: "none",
                });
              })
              .catch(() => {
                this.setMemberAvatarFields(
                  role,
                  childIdx,
                  { avatarUploading: false },
                  false,
                );
                wx.showToast({ title: "网络异常，头像上传失败", icon: "none" });
              });
          },
          fail: () => {
            this.setMemberAvatarFields(
              role,
              childIdx,
              { avatarUploading: false },
              false,
            );
            wx.showToast({ title: "读取图片失败，请重试", icon: "none" });
          },
        });
      },
    });
  },

  onClearAvatar(e) {
    const { role, index } = e.currentTarget.dataset;
    const childIdx = Number(index) || 0;
    this.setMemberAvatarFields(
      role,
      childIdx,
      { avatarMediaId: null, avatarPreviewUrl: "" },
      true,
    );
  },

  restoreEditPayload(editId) {
    try {
      const saved = wx.getStorageSync("yunpu_census_edit_payload");
      if (!saved || saved.id !== editId || !saved.household) return;
      const h = saved.household;
      const relIdx = Math.max(
        0,
        RELATION_OPTIONS.findIndex((o) => o.value === h.relationToAnchor),
      );
      const hydrate = (m, defaultSex) => ({
        ...createEmptyMember(defaultSex),
        ...(m || {}),
        showMore: false,
      });
      this.setData({
        editRejectReason: saved.rejectReason || "",
        relationIndex: relIdx,
        relationNote: h.relationNote || "",
        submitterPhone: saved.submitterPhone || "",
        mainPerson: hydrate(h.mainPerson, "male"),
        hasSpouse: Boolean(h.spouse),
        spouse: hydrate(h.spouse, "female"),
        children: Array.isArray(h.children)
          ? h.children.map((c) => hydrate(c, "male"))
          : [],
      }, () => this.hydrateAvatarPreviews());
    } catch (_) {
      // ignore storage errors
    }
  },

  onOpenMySubmissions() {
    const code = encodeURIComponent(this.data.code || "");
    wx.navigateTo({
      url: `/pages/census/my-submissions?code=${code}`,
    });
  },

  onSubmit() {
    if (this.data.submitting) return;

    const mainName = (this.data.mainPerson.displayName || "").trim();
    if (!mainName) {
      wx.showToast({ title: "请填写主人物姓名", icon: "none" });
      return;
    }

    if (this.data.hasSpouse && !(this.data.spouse.displayName || "").trim()) {
      wx.showToast({ title: "已开启配偶信息，请填写配偶姓名", icon: "none" });
      return;
    }

    for (let i = 0; i < this.data.children.length; i += 1) {
      if (!(this.data.children[i].displayName || "").trim()) {
        wx.showToast({
          title: `请填写第 ${i + 1} 位子女姓名或删除空项`,
          icon: "none",
        });
        return;
      }
    }

    const collectIdCard = Boolean(
      this.data.task &&
        this.data.task.fieldConfig &&
        this.data.task.fieldConfig.collectIdCard,
    );
    const relation =
      RELATION_OPTIONS[this.data.relationIndex] || RELATION_OPTIONS[0];

    const household = {
      relationToAnchor: relation.value,
      relationNote: (this.data.relationNote || "").trim() || null,
      mainPerson: sanitizeMemberForSubmit(this.data.mainPerson, collectIdCard),
      spouse: this.data.hasSpouse
        ? sanitizeMemberForSubmit(this.data.spouse, collectIdCard)
        : null,
      children: this.data.children.map((child) =>
        sanitizeMemberForSubmit(child, collectIdCard),
      ),
    };

    this.setData({ submitting: true, errorMsg: "" });

    const isEditing = Boolean(this.data.editSubmissionId);
    this.ensureMpSession()
      .then((mpToken) =>
        isEditing
          ? callCensusApi("census.my.update", {
              mpToken,
              submissionId: this.data.editSubmissionId,
              passcode: this.data.verifiedPasscode || undefined,
              submitterPhone: (this.data.submitterPhone || "").trim() || null,
              household,
            })
          : callCensusApi("census.submit", {
              mpToken,
              code: this.data.code,
              passcode: this.data.verifiedPasscode || undefined,
              submitterPhone: (this.data.submitterPhone || "").trim() || null,
              household,
            }),
      )
      .then((res) => {
        const submission =
          res.data && res.data.data && res.data.data.submission;
        if ((res.statusCode === 201 || res.statusCode === 200) && submission) {
          this.clearDraft();
          try {
            wx.removeStorageSync("yunpu_census_edit_payload");
          } catch (_) {}
          this.setData({
            phase: "done",
            receipt: submission,
            editSubmissionId: "",
            editRejectReason: "",
            submitting: false,
          });
          return;
        }
        this.setData({
          submitting: false,
          errorMsg:
            (res.data && res.data.message) || "提交失败，请检查填写内容后重试",
        });
      })
      .catch(() => {
        this.setData({
          submitting: false,
          errorMsg: "网络异常，您的填写已自动保存在本地草稿，请稍后重试",
        });
      });
  },

  onSubmitAnother() {
    this.setData({
      phase: "form",
      receipt: null,
      draftRestored: false,
      relationIndex: 0,
      relationNote: "",
      mainPerson: createEmptyMember("male"),
      hasSpouse: false,
      spouse: createEmptyMember("female"),
      children: [],
    });
  },
});
