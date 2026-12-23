const { api } = require("../../lib/api-client");
const { getActiveProjectId } = require("../../lib/session");
const { applyPageTheme, subscribeThemeChange } = require("../../lib/theme");
const {
  formatRoleLabel,
} = require("../../lib/generated/genealogy-core/index.js");

const ROLE_TABS = [
  { value: "all", label: "全部角色" },
  { value: "owner", label: "所有者" },
  { value: "admin", label: "管理者" },
  { value: "editor", label: "编辑者" },
  { value: "viewer", label: "查看者" },
];

const BIND_TABS = [
  { value: "all", label: "全部状态" },
  { value: "bound", label: "已绑定" },
  { value: "unbound", label: "未绑定" },
];

Page({
  data: {
    themeClass: "theme-default theme-light",
    projectId: "",
    loading: true,
    errorMsg: "",
    members: [],
    filteredMembers: [],
    totalCount: 0,
    boundCount: 0,
    unboundCount: 0,
    keyword: "",
    roleFilter: "all",
    bindFilter: "all",
    roleTabs: ROLE_TABS,
    bindTabs: BIND_TABS,
  },

  _unsubTheme: null,

  onLoad(options) {
    this._unsubTheme = subscribeThemeChange(() => applyPageTheme(this));
    applyPageTheme(this);
    const projectId =
      (options && options.projectId) || getActiveProjectId() || "";
    this.setData({ projectId });
    this.loadMembers();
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

  async loadMembers() {
    const projectId = this.data.projectId;
    if (!projectId) {
      this.setData({ loading: false, errorMsg: "未找到当前家族" });
      return;
    }
    this.setData({ loading: true, errorMsg: "" });
    try {
      const data = await api.listProjectMembers({ projectId });
      const rawList = Array.isArray(data && data.items) ? data.items : [];
      const members = rawList.map((m) => {
        const boundName = m.boundPerson && m.boundPerson.displayName;
        return {
          userId: m.userId,
          displayName: m.name || m.email || "未命名成员",
          email: m.email || "",
          role: m.role || "viewer",
          roleLabel: formatRoleLabel(m.role),
          boundPersonName: boundName || "",
          isBound: Boolean(boundName),
          boundLabel: boundName
            ? `已绑定族人：${boundName}`
            : "尚未绑定谱系人物",
        };
      });
      const boundCount = members.filter((m) => m.isBound).length;
      this.setData({
        loading: false,
        members,
        totalCount: members.length,
        boundCount,
        unboundCount: members.length - boundCount,
      });
      this._applyFilter();
    } catch (err) {
      this.setData({
        loading: false,
        errorMsg: (err && err.message) || "加载成员名录失败",
      });
    }
  },

  onKeywordInput(e) {
    this.setData({ keyword: String((e.detail && e.detail.value) || "") });
    this._applyFilter();
  },

  onSelectRole(e) {
    const role = e.currentTarget && e.currentTarget.dataset.role;
    if (!role) return;
    this.setData({ roleFilter: role });
    this._applyFilter();
  },

  onSelectBind(e) {
    const bind = e.currentTarget && e.currentTarget.dataset.bind;
    if (!bind) return;
    this.setData({ bindFilter: bind });
    this._applyFilter();
  },

  _applyFilter() {
    const q = (this.data.keyword || "").trim().toLowerCase();
    const roleFilter = this.data.roleFilter;
    const bindFilter = this.data.bindFilter;
    const filteredMembers = this.data.members.filter((m) => {
      if (roleFilter !== "all" && m.role !== roleFilter) return false;
      if (bindFilter === "bound" && !m.isBound) return false;
      if (bindFilter === "unbound" && m.isBound) return false;
      if (!q) return true;
      return (
        m.displayName.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.boundPersonName.toLowerCase().includes(q)
      );
    });
    this.setData({ filteredMembers });
  },
});
