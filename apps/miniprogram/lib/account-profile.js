/**
 * 账号个人资料表单规则（ADR-0140 / ADR-0147 / ADR-0153）：
 * - 性别枚举仍为 male / female / unknown 三值，界面仅展示「男 / 女」两项；
 *   历史 unknown 视作未选择（保存时须重选）。
 * - 隐私段落「资料可见范围」三档：公开 public / 部分 partial / 本人 private。
 */

const ACCOUNT_PROFILE_SEX_OPTIONS = [
  { key: "male", label: "男" },
  { key: "female", label: "女" },
];

const ACCOUNT_PRIVACY_OPTIONS = [
  { value: "public", label: "公开" },
  { value: "partial", label: "部分" },
  { value: "private", label: "本人" },
];

function normalizeProfileSex(sex) {
  return sex === "male" || sex === "female" ? sex : "";
}

function normalizePrivacyLevel(level) {
  return level === "partial" || level === "private" ? level : "public";
}

function validateAccountProfile(profile) {
  const errors = { name: "", sex: "", birthDate: "" };
  if (!String(profile.name || "").trim()) errors.name = "请输入姓名";
  if (!normalizeProfileSex(profile.sex)) errors.sex = "请选择性别";
  if (!String(profile.birthDate || "").trim())
    errors.birthDate = "请选择出生日期";
  return errors;
}

function trimOrNull(val) {
  const s = String(val || "").trim();
  return s.length > 0 ? s : null;
}

function buildAccountProfilePayload(profile) {
  return {
    name: String(profile.name || "").trim(),
    profile: {
      sex: normalizeProfileSex(profile.sex),
      birthDate: String(profile.birthDate || "").trim(),
      birthPlace: trimOrNull(profile.birthPlace),
      alias: trimOrNull(profile.alias),
      education: trimOrNull(profile.education),
      occupation: trimOrNull(profile.occupation),
      phone: trimOrNull(profile.phone),
      email: trimOrNull(profile.email),
      currentResidence: trimOrNull(profile.currentResidence),
      biography: trimOrNull(profile.biography),
    },
  };
}

module.exports = {
  ACCOUNT_PROFILE_SEX_OPTIONS,
  ACCOUNT_PRIVACY_OPTIONS,
  normalizeProfileSex,
  normalizePrivacyLevel,
  validateAccountProfile,
  buildAccountProfilePayload,
};
