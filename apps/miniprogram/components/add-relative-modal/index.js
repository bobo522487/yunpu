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
    addModalVisible: {
      type: Boolean,
      value: false,
    },
    addModalMode: {
      type: String,
      value: "",
    },
    addRelativeRole: {
      type: String,
      value: "",
    },
    addForm: {
      type: Object,
      value: {},
    },
    addSubmitting: {
      type: Boolean,
      value: false,
    },
    relativeRoles: {
      type: Array,
      value: [],
    },
    sexOptions: {
      type: Array,
      value: [],
    },
    detailPerson: {
      type: Object,
      value: {},
    },
  },

  methods: {
    onCloseAddModal(e) {
      forwardAction.call(this, "onCloseAddModal", e);
    },
    onSelectRelativeRole(e) {
      forwardAction.call(this, "onSelectRelativeRole", e);
    },
    onAddFieldInput(e) {
      forwardAction.call(this, "onAddFieldInput", e);
    },
    onAddSexSelect(e) {
      forwardAction.call(this, "onAddSexSelect", e);
    },
    onAddLivingChange(e) {
      forwardAction.call(this, "onAddLivingChange", e);
    },
    onSubmitAddPerson(e) {
      forwardAction.call(this, "onSubmitAddPerson", e);
    },

    noop() {},
  },
});
