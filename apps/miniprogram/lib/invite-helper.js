const {
  canMemberInvite,
} = require("./generated/genealogy-core/index.js");
const { api } = require("./api-client");

function extractInviteTokenFromUrl(inviteUrl) {
  const raw = String(inviteUrl || "").trim();
  if (!raw) return "";
  const cleaned = raw.split("?")[0].split("#")[0].replace(/\/+$/, "");
  const parts = cleaned.split("/");
  return parts[parts.length - 1] || "";
}

/**
 * 统一创建家族邀请链接（ADR-0104）：
 * 不区分一对一或一对多，统一生成 viewer / 需审批 / 7 天有效的家族邀请链接，
 * 供微信原生分享卡片（/pages/invite/accept?token=...）与复制链接使用。
 */
async function createUnifiedFamilyInvite(projectId) {
  if (!projectId) {
    throw new Error("未找到当前家族");
  }
  const result = await api.createInvite(
    { projectId },
    {
      kind: "link",
      role: "viewer",
      requireApproval: true,
      maxUses: null,
      expiresInHours: 168,
    },
  );
  const inviteUrl = (result && result.inviteUrl) || "";
  const token = extractInviteTokenFromUrl(inviteUrl);
  if (!token) {
    throw new Error("生成邀请链接失败，请稍后重试");
  }
  return {
    token,
    inviteUrl,
    sharePath: `/pages/invite/accept?token=${encodeURIComponent(token)}`,
  };
}

function buildInviteShareTitle(projectName, inviterName, targetPersonName) {
  const safeProject = projectName || "我的家族";
  if (inviterName && targetPersonName) {
    return `${inviterName}邀请你认领「${safeProject}」中的个人档案`;
  }
  if (inviterName) {
    return `${inviterName}邀请您加入「${safeProject}」`;
  }
  return `邀请您加入「${safeProject}」`;
}

module.exports = {
  extractInviteTokenFromUrl,
  createUnifiedFamilyInvite,
  canMemberInvite,
  buildInviteShareTitle,
};
