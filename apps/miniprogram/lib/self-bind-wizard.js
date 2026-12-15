/**
 * 云谱小程序跨谱系三步找己绑定向导纯逻辑辅助模块（ADR-0094）。
 *
 * 零 wx 全局硬依赖：所有持久化方法通过注入的 readStorage / writeStorage 执行，
 * 以便 Node/Vitest 单元测试与 lineage-session.js 复用。
 */

const SELF_BIND_DRAFT_KEY = "yunpu_mp_self_bind_draft_v1";
const SELF_BIND_SKIP_PREFIX = "yunpu_mp_self_bind_skip_v1_";
const SELF_BIND_PENDING_OPEN_KEY = "yunpu_mp_self_bind_pending_open_v1";

const WIZARD_SEX_OPTIONS = [
  { value: "", label: "不限" },
  { value: "male", label: "男" },
  { value: "female", label: "女" },
];

const SEX_LABELS = {
  male: "男",
  female: "女",
  unknown: "",
};

function emptySelfBindDraft() {
  return {
    name: "",
    sex: "",
    birthYear: "",
    fatherName: "",
  };
}

function normalizeDraft(raw) {
  if (!raw || typeof raw !== "object") return emptySelfBindDraft();
  const sex =
    raw.sex === "male" || raw.sex === "female" ? raw.sex : "";
  return {
    name: typeof raw.name === "string" ? raw.name : "",
    sex,
    birthYear: typeof raw.birthYear === "string" ? raw.birthYear : "",
    fatherName: typeof raw.fatherName === "string" ? raw.fatherName : "",
  };
}

function loadSelfBindDraft(readStorage) {
  if (typeof readStorage !== "function") return emptySelfBindDraft();
  try {
    const raw = readStorage(SELF_BIND_DRAFT_KEY);
    if (!raw) return emptySelfBindDraft();
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    return normalizeDraft(parsed);
  } catch (_) {
    return emptySelfBindDraft();
  }
}

function saveSelfBindDraft(writeStorage, draft) {
  if (typeof writeStorage !== "function") return;
  try {
    writeStorage(SELF_BIND_DRAFT_KEY, JSON.stringify(normalizeDraft(draft)));
  } catch (_) {
    // ignore storage errors
  }
}

function hasSkippedSelfBindWizard(readStorage, projectId) {
  if (!projectId || typeof readStorage !== "function") return false;
  try {
    return readStorage(`${SELF_BIND_SKIP_PREFIX}${projectId}`) === "1";
  } catch (_) {
    return false;
  }
}

function markSkippedSelfBindWizard(writeStorage, projectId) {
  if (!projectId || typeof writeStorage !== "function") return;
  try {
    writeStorage(`${SELF_BIND_SKIP_PREFIX}${projectId}`, "1");
  } catch (_) {
    // ignore storage errors
  }
}

function requestOpenSelfBindWizard(writeStorage, projectId) {
  if (!projectId || typeof writeStorage !== "function") return;
  try {
    writeStorage(SELF_BIND_PENDING_OPEN_KEY, projectId);
  } catch (_) {
    // ignore storage errors
  }
}

function consumePendingOpenSelfBindWizard(readStorage, writeStorage, projectId) {
  if (!projectId || typeof readStorage !== "function") return false;
  try {
    const pending = readStorage(SELF_BIND_PENDING_OPEN_KEY);
    if (pending === projectId) {
      if (typeof writeStorage === "function") {
        writeStorage(SELF_BIND_PENDING_OPEN_KEY, "");
      }
      return true;
    }
    return false;
  } catch (_) {
    return false;
  }
}

function parseOptionalBirthYear(raw) {
  const trimmed = String(raw || "").trim();
  if (!/^\d{4}$/.test(trimmed)) return null;
  const year = Number(trimmed);
  if (!Number.isInteger(year) || year < 1850 || year > 2100) return null;
  return year;
}

function buildCandidatesQueryString(params) {
  const parts = [];
  if (!params || typeof params !== "object") return "";
  const append = (key, val) => {
    if (val === undefined || val === null || val === "") return;
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(val))}`);
  };
  if (params.q && String(params.q).trim()) append("q", String(params.q).trim());
  if (params.sex === "male" || params.sex === "female") append("sex", params.sex);
  if (typeof params.birthYear === "number" && Number.isInteger(params.birthYear)) {
    append("birthYear", params.birthYear);
  }
  if (params.fatherName && String(params.fatherName).trim()) {
    append("fatherName", String(params.fatherName).trim());
  }
  if (params.lineageId && String(params.lineageId).trim()) {
    append("lineageId", String(params.lineageId).trim());
  }
  if (params.parentId && String(params.parentId).trim()) {
    append("parentId", String(params.parentId).trim());
  }
  if (typeof params.limit === "number" && params.limit > 0) {
    append("limit", params.limit);
  }
  return parts.length > 0 ? `?${parts.join("&")}` : "";
}

function formatCandidateRelationsLine(candidate) {
  if (!candidate) return "";
  const parts = [];
  if (candidate.fatherName) parts.push(`父：${candidate.fatherName}`);
  if (candidate.motherName) parts.push(`母：${candidate.motherName}`);
  if (Array.isArray(candidate.spouseNames) && candidate.spouseNames.length > 0) {
    parts.push(`配偶：${candidate.spouseNames.slice(0, 2).join("、")}`);
  }
  return parts.join(" · ");
}

function formatCandidateMetaLine(candidate) {
  if (!candidate) return "";
  const parts = [];
  const sexLabel = SEX_LABELS[candidate.sex] || "";
  if (sexLabel) parts.push(sexLabel);
  if (candidate.birthYear != null) parts.push(`${candidate.birthYear}年生`);
  parts.push(candidate.isLiving !== false ? "健在" : "已故");
  if (candidate.generation != null) parts.push(`第 ${candidate.generation} 世`);
  if (candidate.generationWord) {
    const gw = String(candidate.generationWord).trim();
    if (gw) parts.push(gw.endsWith("字辈") ? gw : `${gw}字辈`);
  }
  return parts.join(" · ");
}

function decorateCandidateForView(candidate) {
  if (!candidate) return null;
  const secondaryNames = Array.isArray(candidate.secondaryNames)
    ? candidate.secondaryNames.filter(Boolean)
    : [];
  const matchReasons = Array.isArray(candidate.matchReasons)
    ? candidate.matchReasons.filter(Boolean)
    : [];
  return {
    ...candidate,
    lineageName: candidate.lineageName || "所属谱系",
    secondaryNamesText:
      secondaryNames.length > 0 ? `又名：${secondaryNames.slice(0, 2).join("、")}` : "",
    metaLine: formatCandidateMetaLine(candidate),
    relationsLine: formatCandidateRelationsLine(candidate),
    matchReasons,
    canExpandChildren: Number(candidate.childrenCount || 0) > 0,
    statusBadge:
      candidate.isLiving === false
        ? "已故"
        : candidate.isBound
          ? "已被绑定"
          : "",
  };
}

function maskPhone(phone) {
  const s = String(phone || "").trim();
  if (s.length < 7) return s;
  return `${s.slice(0, 3)}****${s.slice(-4)}`;
}

function buildAdminContactCopyText(candidate, accountPhone) {
  if (!candidate) return "";
  const lines = [
    "您好，我在云谱家谱中找到了自己的族谱位置，请求协助核对或补录手机号以便绑定本人：",
    `· 谱中姓名：${candidate.displayName}`,
    `· 所属谱系：${candidate.lineageName || "所属谱系"}`,
  ];
  if (candidate.generation != null) {
    lines.push(`· 世代：第 ${candidate.generation} 世`);
  }
  const rel = formatCandidateRelationsLine(candidate);
  if (rel) lines.push(`· 亲属关系：${rel}`);
  if (accountPhone) {
    lines.push(`· 我的登录手机号：${accountPhone}`);
  }
  return lines.join("\n");
}

function buildUnlistedProfileCopyText(draft) {
  const d = normalizeDraft(draft);
  const lines = [
    "您好，我在云谱家谱中暂未检索到自己，麻烦帮忙核对是否尚未入谱：",
    `· 姓名：${d.name.trim() || "（未填）"}`,
  ];
  if (d.sex === "male" || d.sex === "female") {
    lines.push(`· 性别：${d.sex === "male" ? "男" : "女"}`);
  }
  if (d.birthYear.trim()) {
    lines.push(`· 出生年份：${d.birthYear.trim()}`);
  }
  if (d.fatherName.trim()) {
    lines.push(`· 父亲姓名：${d.fatherName.trim()}`);
  }
  return lines.join("\n");
}

module.exports = {
  SELF_BIND_DRAFT_KEY,
  SELF_BIND_SKIP_PREFIX,
  SELF_BIND_PENDING_OPEN_KEY,
  WIZARD_SEX_OPTIONS,
  emptySelfBindDraft,
  loadSelfBindDraft,
  saveSelfBindDraft,
  hasSkippedSelfBindWizard,
  markSkippedSelfBindWizard,
  requestOpenSelfBindWizard,
  consumePendingOpenSelfBindWizard,
  parseOptionalBirthYear,
  buildCandidatesQueryString,
  formatCandidateRelationsLine,
  formatCandidateMetaLine,
  decorateCandidateForView,
  maskPhone,
  buildAdminContactCopyText,
  buildUnlistedProfileCopyText,
};
