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
    inlineEditorVisible: {
      type: Boolean,
      value: false,
    },
    inlineEditorTitle: {
      type: String,
      value: "",
    },
    inlineEditorMode: {
      type: String,
      value: "",
    },
    inlineEditorForm: {
      type: Object,
      value: {},
    },
    inlineEditorCanDelete: {
      type: Boolean,
      value: false,
    },
    inlineEditorSubmitting: {
      type: Boolean,
      value: false,
    },
    inlineBasicInfoCategories: {
      type: Array,
      value: [],
    },
    inlineEventTypeOptions: {
      type: Array,
      value: [],
    },
    inlineEventTypeGroups: {
      type: Array,
      value: [],
    },
    educationLevelOptions: {
      type: Array,
      value: [],
    },
    isEditingSelfOnly: {
      type: Boolean,
      value: false,
    },
    sexOptions: {
      type: Array,
      value: [],
    },
  },

  methods: {
    onCloseInlineEditor(e) {
      forwardAction.call(this, "onCloseInlineEditor", e);
    },
    onInlineEditorInput(e) {
      forwardAction.call(this, "onInlineEditorInput", e);
    },
    onInlineEditorSex(e) {
      forwardAction.call(this, "onInlineEditorSex", e);
    },
    onInlineEditorLiving(e) {
      forwardAction.call(this, "onInlineEditorLiving", e);
    },
    onInlineEditorPick(e) {
      forwardAction.call(this, "onInlineEditorPick", e);
    },
    onInlineEditorEventType(e) {
      forwardAction.call(this, "onInlineEditorEventType", e);
    },
    onDeleteInlineEditor(e) {
      forwardAction.call(this, "onDeleteInlineEditor", e);
    },
    onSubmitInlineEditor(e) {
      forwardAction.call(this, "onSubmitInlineEditor", e);
    },

    noop() {},
  },
});
