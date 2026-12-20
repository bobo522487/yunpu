const { createUnifiedFamilyInvite } = require("../../lib/invite-helper");

Component({
  options: {
    styleIsolation: "apply-shared",
  },

  properties: {
    visible: {
      type: Boolean,
      value: false,
    },
    projectId: {
      type: String,
      value: "",
    },
    projectName: {
      type: String,
      value: "",
    },
    unboundRelatives: {
      type: Array,
      value: [],
    },
  },

  data: {
    loading: false,
    error: "",
    inviteUrl: "",
  },

  observers: {
    "projectId, visible"(projectId, visible) {
      const nextProjectId = String(projectId || "");
      if (nextProjectId !== this._projectId) {
        this._projectId = nextProjectId;
        this._requestSeq = (this._requestSeq || 0) + 1;
        this.setData({ loading: false, error: "", inviteUrl: "" });
        this._setSharePath("");
      }
      if (visible) {
        this._ensureInvite();
      }
    },
  },

  lifetimes: {
    attached() {
      this._projectId = "";
      this._requestSeq = 0;
      this._sharePath = "";
    },
  },

  methods: {
    _setSharePath(sharePath) {
      const next = sharePath || "";
      if (this._sharePath === next) return;
      this._sharePath = next;
      this.triggerEvent("sharechange", { sharePath: next });
    },

    _ensureInvite() {
      const projectId = this._projectId;
      if (!projectId) return;
      if (this._loadedProjectId === projectId) return;
      const seq = (this._requestSeq || 0) + 1;
      this._requestSeq = seq;
      this._loadedProjectId = projectId;
      this.setData({ loading: true, error: "", inviteUrl: "" });
      createUnifiedFamilyInvite(projectId)
        .then((invite) => {
          if (seq !== this._requestSeq) return;
          this.setData({
            loading: false,
            inviteUrl: invite.inviteUrl,
          });
          this._setSharePath(invite.sharePath);
        })
        .catch((err) => {
          if (seq !== this._requestSeq) return;
          this._loadedProjectId = "";
          this.setData({
            loading: false,
            error: (err && err.message) || "生成邀请链接失败，请稍后重试",
          });
        });
    },

    onSelectRelative(e) {
      const targetName =
        (e &&
          e.currentTarget &&
          e.currentTarget.dataset &&
          e.currentTarget.dataset.name) ||
        "";
      this.triggerEvent("targetchange", { targetName });
    },

    onSelectGeneralShare() {
      this.triggerEvent("targetchange", { targetName: "" });
    },

    onClose() {
      this.triggerEvent("close");
    },

    onCopy() {
      if (!this.data.inviteUrl) return;
      wx.setClipboardData({
        data: this.data.inviteUrl,
        success: () => {
          wx.showToast({ title: "邀请链接已复制", icon: "success" });
          this.onClose();
        },
      });
    },

    noop() {},
  },
});
