const { api } = require("../../lib/api-client");
const { reportAppError } = require("../../lib/diagnostics");
const {
  resolveProjectCapabilities,
} = require("../../lib/generated/genealogy-core/index.js");
const { requestWechatSubscribeAuth } = require("../../lib/wechat-subscribe");

/**
 * 世系页子组件（自 pages/lineage/tree.wxml 拆出）。
 * 仅负责模板渲染与把交互事件以 { name, event } 形式上抛给页面，
 * 会话状态与业务动作仍由 pages/lineage/tree.js 持有。
 */
function forwardAction(name, e) {
  const current = (e && e.currentTarget) || {};
  const target = (e && e.target) || current;
  this.triggerEvent("action", {
    name,
    event: {
      type: e && e.type,
      timeStamp: e && e.timeStamp,
      detail: (e && e.detail) || {},
      currentTarget: { id: current.id || "", dataset: current.dataset || {} },
      target: { id: target.id || "", dataset: target.dataset || {} },
    },
  });
}

Component({
  options: {
    styleIsolation: "apply-shared",
  },

  properties: {
    projectId: {
      type: String,
      value: "",
    },
    detailVisible: {
      type: Boolean,
      value: false,
    },
    detailTone: {
      type: String,
      value: "",
    },
    detailAvatarUrl: {
      type: String,
      value: "",
    },
    avatarErrors: {
      type: Object,
      value: {},
    },
    detailPerson: {
      type: Object,
      value: {},
    },
    detailSealChar: {
      type: String,
      value: "",
    },
    canEditDetail: {
      type: Boolean,
      value: false,
    },
    canEditFullDetail: {
      type: Boolean,
      value: false,
    },
    canAddDetailRelative: {
      type: Boolean,
      value: false,
    },
    detailDisplayName: {
      type: String,
      value: "",
    },
    detailGeneration: {
      type: String,
      value: "",
    },
    detailRankBadge: {
      type: String,
      value: "",
    },
    detailIsSelf: {
      type: Boolean,
      value: false,
    },
    detailKinship: {
      type: String,
      value: "",
    },
    detailLifespan: {
      type: String,
      value: "",
    },
    detailVitals: {
      type: Object,
      value: {},
    },
    detailSexLabel: {
      type: String,
      value: "",
    },
    detailExtrasStatus: {
      type: String,
      value: "",
    },
    detailExtrasError: {
      type: String,
      value: "",
    },
    detailBasicInfo: {
      type: Array,
      value: [],
    },
    detailBasicInfoExpanded: {
      type: Boolean,
      value: false,
    },
    hasDetailBasicInfo: {
      type: Boolean,
      value: false,
    },
    detailFacts: {
      type: Array,
      value: [],
    },
    detailEventsExpanded: {
      type: Boolean,
      value: false,
    },
    hasDetailFacts: {
      type: Boolean,
      value: false,
    },
    detailFamily: {
      type: Object,
      value: {},
    },
    detailFamilyCount: {
      type: Number,
      value: 0,
    },
    detailFamilyExpanded: {
      type: Boolean,
      value: false,
    },
    hasDetailFamily: {
      type: Boolean,
      value: false,
    },
    detailBiography: {
      type: String,
      value: "",
    },
    detailPhotos: {
      type: Array,
      value: [],
    },
    hasDetailPhotos: {
      type: Boolean,
      value: false,
    },
    myRole: {
      type: String,
      value: "",
    },
    canInvite: {
      type: Boolean,
      value: false,
    },
  },

  data: {
    personSubscribed: false,
    personSubscribing: false,
    bindStatus: "", // "" | "self" | "request" | "pending"
    pendingBindRequestId: "",
    bindBusy: false,
  },

  observers: {
    "detailVisible, projectId, detailPerson, myRole"(
      visible,
      projectId,
      detailPerson,
      myRole,
    ) {
      const personId = detailPerson && detailPerson.id;
      if (!visible || !projectId || !personId) return;
      this._syncSubscriptionState(projectId, personId);
      this._syncBindingActionState(projectId, detailPerson, myRole);
    },
  },

  methods: {
    async _syncBindingActionState(projectId, detailPerson, myRole) {
      const personId = detailPerson && detailPerson.id;
      if (!personId || !detailPerson.isLiving || detailPerson.mergedIntoId) {
        this.setData({ bindStatus: "", pendingBindRequestId: "" });
        return;
      }
      try {
        const res = await api.getPersonBinding({ projectId });
        if (
          !this.properties.detailPerson ||
          this.properties.detailPerson.id !== personId
        ) {
          return;
        }
        if (res && res.boundPerson) {
          this.setData({ bindStatus: "", pendingBindRequestId: "" });
          return;
        }
        const taken =
          (res && Array.isArray(res.boundPersonIds)
            ? res.boundPersonIds
            : []) || [];
        if (taken.indexOf(personId) !== -1) {
          this.setData({ bindStatus: "", pendingBindRequestId: "" });
          return;
        }
        const pending = res && res.pendingRequest;
        if (pending && pending.personId === personId) {
          this.setData({
            bindStatus: "pending",
            pendingBindRequestId: pending.id || "",
          });
          return;
        }
        const caps = resolveProjectCapabilities(myRole);
        this.setData({
          bindStatus: caps.canWrite ? "self" : "request",
          pendingBindRequestId: "",
        });
      } catch (_err) {
        this.setData({ bindStatus: "", pendingBindRequestId: "" });
      }
    },

    async onBindAction() {
      const projectId = this.properties.projectId;
      const detailPerson = this.properties.detailPerson;
      const personId = detailPerson && detailPerson.id;
      const status = this.data.bindStatus;
      if (!projectId || !personId || !status || this.data.bindBusy) return;
      this.setData({ bindBusy: true });
      try {
        if (status === "self") {
          await api.selfBindPerson({ projectId }, { personId });
          this.setData({ bindStatus: "", pendingBindRequestId: "" });
          wx.showToast({ title: "已绑定", icon: "success" });
          this.triggerEvent("bindingchange");
        } else if (status === "request") {
          const res = await api.createPersonBindingRequest(
            { projectId },
            { personId },
          );
          if (res && res.autoApproved) {
            this.setData({ bindStatus: "", pendingBindRequestId: "" });
            wx.showToast({ title: "已自动绑定", icon: "success" });
            this.triggerEvent("bindingchange");
          } else {
            const req = res && res.request;
            this.setData({
              bindStatus: "pending",
              pendingBindRequestId: (req && req.id) || "",
            });
            wx.showToast({ title: "已申请", icon: "success" });
          }
        } else if (status === "pending" && this.data.pendingBindRequestId) {
          await api.withdrawPersonBindingRequest({
            projectId,
            requestId: this.data.pendingBindRequestId,
          });
          this.setData({ bindStatus: "request", pendingBindRequestId: "" });
          wx.showToast({ title: "已撤回", icon: "none" });
        }
      } catch (err) {
        wx.showToast({
          title: (err && err.message) || "操作失败",
          icon: "none",
        });
      } finally {
        this.setData({ bindBusy: false });
      }
    },
    async _syncSubscriptionState(projectId, personId) {
      try {
        const res = await api.listPersonSubscriptions({ projectId });
        const items = Array.isArray(res && res.items) ? res.items : [];
        this._subTemplates = (res && res.templates) || null;
        const subscribed = items.some((it) => it.personId === personId);
        if (
          this.properties.detailPerson &&
          this.properties.detailPerson.id === personId
        ) {
          this.setData({ personSubscribed: subscribed });
        }
      } catch (err) {
        reportAppError("person_detail_sub_sync", err);
      }
    },

    async onTogglePersonSubscribe() {
      const projectId = this.properties.projectId;
      const detailPerson = this.properties.detailPerson;
      const personId = detailPerson && detailPerson.id;
      if (!projectId || !personId || this.data.personSubscribing) return;

      const currentlySubscribed = this.data.personSubscribed;
      this.setData({ personSubscribing: true });
      try {
        if (currentlySubscribed) {
          await api.unsubscribePerson({ projectId, personId });
          this.setData({ personSubscribed: false, personSubscribing: false });
          wx.showToast({ title: "已取消订阅", icon: "none" });
        } else {
          await api.subscribePerson({ projectId, personId });
          this.setData({ personSubscribed: true, personSubscribing: false });
          wx.showToast({ title: "已订阅提醒", icon: "success" });
          if (this._subTemplates) {
            void requestWechatSubscribeAuth(projectId, this._subTemplates);
          }
        }
      } catch (err) {
        reportAppError("person_detail_sub_toggle", err);
        this.setData({ personSubscribing: false });
        wx.showToast({ title: "操作失败，请重试", icon: "none" });
      }
    },

    onCloseDetail(e) {
      forwardAction.call(this, "onCloseDetail", e);
    },
    onAvatarError(e) {
      forwardAction.call(this, "onAvatarError", e);
    },
    onOpenInlineEditor(e) {
      forwardAction.call(this, "onOpenInlineEditor", e);
    },
    onRetryDetailExtras(e) {
      forwardAction.call(this, "onRetryDetailExtras", e);
    },
    onToggleDetailBasicInfo(e) {
      forwardAction.call(this, "onToggleDetailBasicInfo", e);
    },
    onToggleDetailEvents(e) {
      forwardAction.call(this, "onToggleDetailEvents", e);
    },
    onToggleDetailFamily(e) {
      forwardAction.call(this, "onToggleDetailFamily", e);
    },
    onOpenAddRelativeModal(e) {
      forwardAction.call(this, "onOpenAddRelativeModal", e);
    },
    onTapFamilyMember(e) {
      forwardAction.call(this, "onTapFamilyMember", e);
    },
    onPreviewDetailPhoto(e) {
      forwardAction.call(this, "onPreviewDetailPhoto", e);
    },
    onOpenPersonInviteSheet(e) {
      forwardAction.call(this, "onOpenPersonInviteSheet", e);
    },

    noop() {},
  },
});
