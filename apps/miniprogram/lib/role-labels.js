/**
 * 家族成员角色文案单一来源（family / me / tree 共用）。
 * 后端返回 owner / editor / viewer，未知角色统一降级为查看者。
 */
const ROLE_LABELS = Object.freeze({
  owner: "所有者",
  editor: "编辑者",
  viewer: "查看者",
});

const DEFAULT_ROLE_LABEL = ROLE_LABELS.viewer;

function formatRoleLabel(role) {
  return Object.prototype.hasOwnProperty.call(ROLE_LABELS, role)
    ? ROLE_LABELS[role]
    : DEFAULT_ROLE_LABEL;
}

module.exports = {
  ROLE_LABELS,
  DEFAULT_ROLE_LABEL,
  formatRoleLabel,
};
