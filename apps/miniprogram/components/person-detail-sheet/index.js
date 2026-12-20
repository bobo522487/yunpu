/**
 * 谱系页子组件（自 pages/lineage/tree.wxml 拆出）。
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

  methods: {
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
