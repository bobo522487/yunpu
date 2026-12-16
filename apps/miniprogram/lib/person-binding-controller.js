/**
 * 云谱小程序人物绑定深模块（Candidate 05 / ADR-0094）：
 * 收回原 self-bind-wizard.js 纯辅助函数，并将本人绑定、短信核验倒计时与跨谱系三步找己向导
 * 状态机收拢为单一窄接口深模块，可脱离完整谱系图独立单测。
 */

const {
  canEditPerson,
  canLocateSelfInLineage: coreCanLocateSelfInLineage,
} = require("./generated/genealogy-core/index.js");

function canLocateSelfInLineage(boundPerson, activeLineage) {
  return coreCanLocateSelfInLineage(
    boundPerson,
    activeLineage ? activeLineage.id : null,
  );
}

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

function buildAdminContactCopyText(candidate) {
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

function createInitialBindingState() {
  return {
    boundPerson: null,
    canLocateSelf: false,
    canBindAsMe: false,
    bindingSubmitting: false,

    bindSmsMode: false,
    bindSmsCode: "",
    bindSmsSending: false,
    bindSmsCooldown: 0,

    // ADR-0094: 跨谱系三步找己与本人绑定向导
    accountPhone: "",
    accountPhoneMasked: "",
    suggestedBindPerson: null,
    showUnboundFindBanner: false,
    selfBindWizardVisible: false,
    selfBindWizardStep: "profile", // profile | candidates | confirm
    selfBindWizardSexOptions: WIZARD_SEX_OPTIONS,
    selfBindDraft: emptySelfBindDraft(),
    selfBindSearching: false,
    selfBindSearchError: "",
    selfBindCandidates: [],
    selfBindTotalMatched: 0,
    selfBindLineageFacets: [],
    selfBindActiveLineageId: "",
    selfBindSearchMode: "self", // self | father
    selfBindExpandedMap: {},
    selfBindSelected: null,
    selfBindCanDirectBind: false,
    selfBindPhone: "",
    selfBindSmsCode: "",
    selfBindSmsSending: false,
    selfBindSmsSent: false,
    selfBindSubmitting: false,
    selfBindError: "",
    selfBindPhoneMismatch: false,
  };
}

function createPersonBindingController(deps) {
  const state = deps.state;
  const patchState = deps.patchState;
  const transport = deps.transport;
  const storage = deps.storage;
  const clock = deps.clock || {
    now: () => Date.now(),
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
    setInterval: (fn, ms) => setInterval(fn, ms),
    clearInterval: (id) => clearInterval(id),
  };
  const onToast = deps.onToast || (() => {});
  const onLoadSubtree = deps.onLoadSubtree || (async () => {});
  const onApplyLayout = deps.onApplyLayout || (() => {});

  let bindSmsTimer = null;
  let bindSmsExpiresAt = 0;
  let candidateSearchSeq = 0;
  const autoOpenedProjects = new Set();

  const readStorageKey =
    storage && typeof storage.readKey === "function"
      ? (k) => storage.readKey(k)
      : null;
  const writeStorageKey =
    storage && typeof storage.writeKey === "function"
      ? (k, v) => storage.writeKey(k, v)
      : null;

  function clearTimers() {
    if (bindSmsTimer !== null) {
      clock.clearInterval(bindSmsTimer);
      bindSmsTimer = null;
    }
  }

  function handleProjectContextLoaded({
    projectId,
    lineagesCount = 0,
    boundPerson,
    suggestedBindPerson,
    canDirectBind,
  }) {
    const pendingOpen = consumePendingOpenSelfBindWizard(
      readStorageKey,
      writeStorageKey,
      projectId,
    );
    const skipped = hasSkippedSelfBindWizard(readStorageKey, projectId);
    const shouldAutoOpen =
      !boundPerson &&
      lineagesCount > 0 &&
      (pendingOpen || (!skipped && !autoOpenedProjects.has(projectId)));

    patchState({
      suggestedBindPerson,
      selfBindCanDirectBind: canDirectBind,
      showUnboundFindBanner: !boundPerson && lineagesCount > 0 && !shouldAutoOpen,
      ...(boundPerson ? { selfBindWizardVisible: false } : {}),
    });

    if (shouldAutoOpen) {
      autoOpenedProjects.add(projectId);
      openSelfBindWizard({ preferSuggested: true });
    }
  }

  function closeBindSmsModal() {
    patchState({ bindSmsMode: false, bindSmsCode: "" });
  }

  function syncSmsCooldown() {
    if (bindSmsTimer !== null) {
      clock.clearInterval(bindSmsTimer);
      bindSmsTimer = null;
    }
    const remaining = Math.ceil((bindSmsExpiresAt - clock.now()) / 1000);
    if (remaining <= 0) {
      bindSmsExpiresAt = 0;
      if (state.bindSmsCooldown !== 0) {
        patchState({ bindSmsCooldown: 0 });
      }
      return;
    }
    patchState({ bindSmsCooldown: remaining });
    bindSmsTimer = clock.setInterval(() => {
      const left = Math.ceil((bindSmsExpiresAt - clock.now()) / 1000);
      if (left <= 0) {
        clock.clearInterval(bindSmsTimer);
        bindSmsTimer = null;
        bindSmsExpiresAt = 0;
        patchState({ bindSmsCooldown: 0 });
      } else {
        patchState({ bindSmsCooldown: left });
      }
    }, 1000);
  }

  async function finishBinding(person, boundPerson) {
    const resolved = boundPerson || {
      personId: person.id,
      lineageId: person.lineageId,
      displayName: person.displayName,
    };
    const canLocate = canLocateSelfInLineage(resolved, state.activeLineage);
    const isSameDetail = Boolean(state.detailPerson && state.detailPerson.id === person.id);
    const editable = canEditPerson(state.myRole, resolved, person.id);
    patchState({
      boundPerson: resolved,
      canLocateSelf: canLocate,
      canBindAsMe: false,
      ...(isSameDetail
        ? {
            canEditDetail: editable,
            isEditingSelfOnly: state.myRole === "viewer" && editable,
            detailKinship: "本人",
            detailIsSelf: true,
          }
        : {}),
      bindingSubmitting: false,
      bindSmsMode: false,
      bindSmsCode: "",
    });
    onToast({ title: "已绑定为本人", icon: "success" });
    if (state.activeProject && state.activeLineage && canLocate) {
      await onLoadSubtree(
        state.activeProject.id,
        state.activeLineage,
        resolved.personId,
        "wufu",
      );
    } else {
      onApplyLayout(
        state.focusPersonId || person.id,
        state.hasMoreAncestors,
        state.hasMoreDescendants,
      );
    }
  }

  async function bindAsMe() {
    const person = state.detailPerson;
    const project = state.activeProject;
    if (!person || !project || state.bindingSubmitting) return;

    if (project.myRole === "viewer") {
      patchState({ bindSmsMode: true });
      return;
    }

    patchState({ bindingSubmitting: true });
    try {
      const res = await transport.mutate(
        "PUT",
        `/api/v1/projects/${project.id}/person-binding`,
        { personId: person.id },
      );
      await finishBinding(person, res && res.boundPerson);
    } catch (err) {
      patchState({ bindingSubmitting: false });
      onToast({
        title: (err && err.message) || "绑定失败，请重试",
        icon: "none",
      });
    }
  }

  function inputBindSmsCode(raw) {
    const code = String(raw || "")
      .replace(/\D/g, "")
      .slice(0, 6);
    patchState({ bindSmsCode: code });
  }

  async function sendBindSms() {
    const person = state.detailPerson;
    const project = state.activeProject;
    if (
      !person ||
      !project ||
      state.bindSmsSending ||
      state.bindSmsCooldown > 0
    ) {
      return;
    }
    patchState({ bindSmsSending: true });
    try {
      await transport.mutate(
        "POST",
        `/api/v1/projects/${project.id}/person-binding/sms/send`,
        { personId: person.id },
      );
      onToast({ title: "验证码已发送至预留手机", icon: "none" });
      bindSmsExpiresAt = clock.now() + 60 * 1000;
      syncSmsCooldown();
    } catch (err) {
      onToast({
        title: (err && err.message) || "发送失败，请确认谱中已预留手机号",
        icon: "none",
      });
    } finally {
      patchState({ bindSmsSending: false });
    }
  }

  async function verifyBindSms() {
    const person = state.detailPerson;
    const project = state.activeProject;
    if (!person || !project || state.bindingSubmitting) return;
    if (!/^\d{6}$/.test(state.bindSmsCode)) {
      onToast({ title: "请输入 6 位短信验证码", icon: "none" });
      return;
    }
    patchState({ bindingSubmitting: true });
    try {
      const res = await transport.mutate(
        "POST",
        `/api/v1/projects/${project.id}/person-binding/sms/verify`,
        { personId: person.id, code: state.bindSmsCode },
      );
      await finishBinding(person, res && res.boundPerson);
    } catch (err) {
      patchState({ bindingSubmitting: false });
      onToast({
        title: (err && err.message) || "验证失败，请重试",
        icon: "none",
      });
    }
  }

  // ---- ADR-0094: Multi-Lineage Self-Discovery & Binding Wizard ----

  function buildSuggestedCandidateView(suggested) {
    if (!suggested || !suggested.personId) return null;
    const matchedLineage = (state.lineages || []).find(
      (l) => l && l.id === suggested.lineageId,
    );
    return decorateCandidateForView({
      personId: suggested.personId,
      lineageId: suggested.lineageId || "",
      lineageName: (matchedLineage && matchedLineage.name) || "已匹配谱系",
      displayName: suggested.displayName || "未命名",
      secondaryNames: [],
      sex: "unknown",
      isLiving: true,
      birthYear: null,
      deathYear: null,
      generationWord: null,
      generation: null,
      fatherName: null,
      motherName: null,
      spouseNames: [],
      childrenCount: 0,
      isBound: false,
      score: 200,
      matchReasons: ["预留手机号唯一命中"],
    });
  }

  function openSelfBindWizard(options) {
    const opts = options || {};
    const draft = loadSelfBindDraft(readStorageKey);
    const suggested =
      opts.preferSuggested !== false ? buildSuggestedCandidateView(state.suggestedBindPerson) : null;
    const canDirectBind =
      state.myRole === "owner" ||
      state.myRole === "admin" ||
      state.myRole === "editor";

    patchState({
      selfBindWizardVisible: true,
      showUnboundFindBanner: false,
      selfBindCanDirectBind: canDirectBind,
      selfBindWizardStep: suggested ? "confirm" : "profile",
      selfBindDraft: draft,
      selfBindSelected: suggested,
      selfBindSearchError: "",
      selfBindError: "",
      selfBindPhoneMismatch: false,
      selfBindPhone: state.accountPhone || "",
      selfBindSmsCode: "",
      selfBindSmsSent: false,
    });
  }

  function closeSelfBindWizard() {
    const project = state.activeProject;
    if (project && project.id && !state.boundPerson) {
      markSkippedSelfBindWizard(writeStorageKey, project.id);
    }
    patchState({
      selfBindWizardVisible: false,
      showUnboundFindBanner:
        !state.boundPerson &&
        Array.isArray(state.lineages) &&
        state.lineages.length > 0,
      selfBindError: "",
    });
  }

  function skipSelfBindWizard() {
    closeSelfBindWizard();
  }

  function updateSelfBindDraft(field, value) {
    const allowed = ["name", "sex", "birthYear", "fatherName"];
    if (!allowed.includes(field)) return;
    const nextVal =
      field === "birthYear"
        ? String(value || "").replace(/\D/g, "").slice(0, 4)
        : String(value || "");
    const nextDraft = {
      ...state.selfBindDraft,
      [field]: nextVal,
    };
    saveSelfBindDraft(writeStorageKey, nextDraft);
    patchState({
      selfBindDraft: nextDraft,
      selfBindSearchError: "",
    });
  }

  async function searchSelfBindCandidates(options) {
    const opts = options || {};
    const project = state.activeProject;
    if (!project || !project.id) return;

    const mode = opts.mode === "father" ? "father" : "self";
    const draft = state.selfBindDraft || emptySelfBindDraft();
    const q = mode === "father" ? draft.fatherName.trim() : draft.name.trim();
    if (!q) {
      patchState({
        selfBindSearchError:
          mode === "father" ? "请先填写父亲姓名" : "请输入您的姓名",
      });
      return;
    }

    const birthYear =
      mode === "self" ? parseOptionalBirthYear(draft.birthYear) : null;
    if (mode === "self" && draft.birthYear.trim() && birthYear === null) {
      patchState({
        selfBindSearchError: "出生年份请填写 4 位有效年份（如 1990）",
      });
      return;
    }

    const lineageId =
      typeof opts.lineageId === "string" ? opts.lineageId : "";

    saveSelfBindDraft(writeStorageKey, draft);
    const seq = ++candidateSearchSeq;
    patchState({
      selfBindWizardStep: "candidates",
      selfBindSearching: true,
      selfBindSearchError: "",
      selfBindSearchMode: mode,
      selfBindActiveLineageId: lineageId,
      selfBindExpandedMap: {},
    });

    try {
      const qs = buildCandidatesQueryString({
        q,
        sex: mode === "self" ? draft.sex : "",
        birthYear,
        fatherName: mode === "self" ? draft.fatherName.trim() : "",
        lineageId,
        limit: 20,
      });
      const res = await transport.get(
        `/api/v1/projects/${project.id}/person-binding/candidates${qs}`,
      );
      if (seq !== candidateSearchSeq) return;
      const rawCandidates = Array.isArray(res && res.candidates)
        ? res.candidates
        : [];
      const items = rawCandidates.map(decorateCandidateForView);
      const facets = Array.isArray(res && res.lineages) ? res.lineages : [];
      const totalMatched =
        facets.reduce((sum, f) => sum + Number((f && f.count) || 0), 0) ||
        items.length;
      patchState({
        selfBindSearching: false,
        selfBindCandidates: items,
        ...(lineageId
          ? {}
          : {
              selfBindTotalMatched: totalMatched,
              selfBindLineageFacets: facets,
            }),
      });
    } catch (err) {
      if (seq !== candidateSearchSeq) return;
      patchState({
        selfBindSearching: false,
        selfBindCandidates: [],
        selfBindSearchError: (err && err.message) || "检索族人失败，请稍后重试",
      });
    }
  }

  async function filterSelfBindLineage(lineageId) {
    await searchSelfBindCandidates({
      mode: state.selfBindSearchMode,
      lineageId: lineageId || "",
    });
  }

  async function toggleSelfBindChildren(personId) {
    const project = state.activeProject;
    if (!project || !project.id || !personId) return;
    const prevMap = state.selfBindExpandedMap || {};
    const existing = prevMap[personId];
    if (existing && existing.open) {
      patchState({
        selfBindExpandedMap: {
          ...prevMap,
          [personId]: { ...existing, open: false },
        },
      });
      return;
    }
    if (existing && Array.isArray(existing.children) && existing.children.length > 0) {
      patchState({
        selfBindExpandedMap: {
          ...prevMap,
          [personId]: { ...existing, open: true },
        },
      });
      return;
    }

    const reqSeq = candidateSearchSeq;
    const reqProjectId = project.id;
    patchState({
      selfBindExpandedMap: {
        ...prevMap,
        [personId]: { loading: true, open: true, error: "", children: [] },
      },
    });
    try {
      const qs = buildCandidatesQueryString({ parentId: personId, limit: 20 });
      const res = await transport.get(
        `/api/v1/projects/${reqProjectId}/person-binding/candidates${qs}`,
      );
      const currentEntry = (state.selfBindExpandedMap || {})[personId];
      if (
        reqSeq !== candidateSearchSeq ||
        !state.selfBindWizardVisible ||
        !state.activeProject ||
        state.activeProject.id !== reqProjectId ||
        !currentEntry ||
        !currentEntry.open
      ) {
        return;
      }
      const children = Array.isArray(res && res.candidates)
        ? res.candidates.map(decorateCandidateForView)
        : [];
      patchState({
        selfBindExpandedMap: {
          ...(state.selfBindExpandedMap || {}),
          [personId]: { loading: false, open: true, error: "", children },
        },
      });
    } catch (err) {
      const currentEntry = (state.selfBindExpandedMap || {})[personId];
      if (
        reqSeq !== candidateSearchSeq ||
        !state.selfBindWizardVisible ||
        !state.activeProject ||
        state.activeProject.id !== reqProjectId ||
        !currentEntry ||
        !currentEntry.open
      ) {
        return;
      }
      patchState({
        selfBindExpandedMap: {
          ...(state.selfBindExpandedMap || {}),
          [personId]: {
            loading: false,
            open: true,
            error: (err && err.message) || "加载子女失败",
            children: [],
          },
        },
      });
    }
  }

  function findCandidateById(personId) {
    const list = state.selfBindCandidates || [];
    const direct = list.find((c) => c && c.personId === personId);
    if (direct) return direct;
    const exp = state.selfBindExpandedMap || {};
    const keys = Object.keys(exp);
    for (let i = 0; i < keys.length; i += 1) {
      const entry = exp[keys[i]];
      if (entry && Array.isArray(entry.children)) {
        const hit = entry.children.find((c) => c && c.personId === personId);
        if (hit) return hit;
      }
    }
    return null;
  }

  function selectSelfBindCandidate(personId) {
    const cand = findCandidateById(personId);
    if (!cand) return;
    if (cand.isLiving === false) {
      onToast({ title: "已故族人不可绑定为本人", icon: "none" });
      return;
    }
    if (cand.isBound) {
      onToast({ title: "该族人已被其他账号绑定", icon: "none" });
      return;
    }
    patchState({
      selfBindSelected: cand,
      selfBindWizardStep: "confirm",
      selfBindError: "",
      selfBindPhoneMismatch: false,
      selfBindSmsCode: "",
      selfBindSmsSent: false,
    });
  }

  function backSelfBindStep() {
    if (state.selfBindWizardStep === "confirm") {
      if (state.selfBindCandidates && state.selfBindCandidates.length > 0) {
        patchState({
          selfBindWizardStep: "candidates",
          selfBindError: "",
          selfBindPhoneMismatch: false,
        });
      } else {
        patchState({
          selfBindWizardStep: "profile",
          selfBindError: "",
          selfBindPhoneMismatch: false,
        });
      }
      return;
    }
    if (state.selfBindWizardStep === "candidates") {
      patchState({
        selfBindWizardStep: "profile",
        selfBindSearchError: "",
      });
    }
  }

  function inputSelfBindPhone(raw) {
    const phone = String(raw || "")
      .replace(/\D/g, "")
      .slice(0, 11);
    patchState({ selfBindPhone: phone, selfBindError: "", selfBindPhoneMismatch: false });
  }

  function inputSelfBindSmsCode(raw) {
    const code = String(raw || "")
      .replace(/\D/g, "")
      .slice(0, 6);
    patchState({ selfBindSmsCode: code, selfBindError: "" });
  }

  async function sendSelfBindSms() {
    const project = state.activeProject;
    const selected = state.selfBindSelected;
    if (
      !project ||
      !selected ||
      state.selfBindSmsSending ||
      state.bindSmsCooldown > 0
    ) {
      return;
    }
    patchState({
      selfBindSmsSending: true,
      selfBindError: "",
      selfBindPhoneMismatch: false,
    });
    try {
      const phone = String(state.selfBindPhone || "").trim();
      await transport.mutate(
        "POST",
        `/api/v1/projects/${project.id}/person-binding/sms/send`,
        phone ? { personId: selected.personId, phone } : { personId: selected.personId },
      );
      patchState({ selfBindSmsSent: true });
      onToast({ title: "验证码已发送至预留手机", icon: "none" });
      bindSmsExpiresAt = clock.now() + 60 * 1000;
      syncSmsCooldown();
    } catch (err) {
      const msg = (err && err.message) || "发送验证码失败，请确认谱中已预留手机号";
      const code = (err && err.code) || "";
      const isMismatch =
        code === "VALIDATION" ||
        code === "BAD_REQUEST" ||
        code === "CONFLICT";
      patchState({
        selfBindError: msg,
        selfBindPhoneMismatch: isMismatch,
      });
    } finally {
      patchState({ selfBindSmsSending: false });
    }
  }

  async function submitSelfBind() {
    const project = state.activeProject;
    const selected = state.selfBindSelected;
    if (!project || !selected || state.selfBindSubmitting) return;

    if (!state.selfBindCanDirectBind && !/^\d{6}$/.test(state.selfBindSmsCode)) {
      patchState({ selfBindError: "请输入 6 位短信验证码" });
      return;
    }

    patchState({ selfBindSubmitting: true, selfBindError: "" });
    try {
      const res = state.selfBindCanDirectBind
        ? await transport.mutate(
            "PUT",
            `/api/v1/projects/${project.id}/person-binding`,
            { personId: selected.personId },
          )
        : await transport.mutate(
            "POST",
            `/api/v1/projects/${project.id}/person-binding/sms/verify`,
            String(state.selfBindPhone || "").trim()
              ? {
                  personId: selected.personId,
                  code: state.selfBindSmsCode,
                  phone: String(state.selfBindPhone || "").trim(),
                }
              : { personId: selected.personId, code: state.selfBindSmsCode },
          );

      const resolved = (res && res.boundPerson) || {
        personId: selected.personId,
        lineageId: selected.lineageId,
        displayName: selected.displayName,
      };
      const targetIdx = (state.lineages || []).findIndex(
        (l) => l && l.id === resolved.lineageId,
      );
      const targetLineage =
        targetIdx >= 0 ? state.lineages[targetIdx] : state.activeLineage;
      if (targetLineage && targetLineage.id) {
        if (storage && typeof storage.setActiveLineageId === "function") storage.setActiveLineageId(targetLineage.id);
      }

      patchState({
        boundPerson: resolved,
        suggestedBindPerson: null,
        selfBindWizardVisible: false,
        showUnboundFindBanner: false,
        selfBindSubmitting: false,
        selfBindError: "",
        selfBindPhoneMismatch: false,
        selfBindSmsCode: "",
        ...(targetIdx >= 0
          ? { lineageIndex: targetIdx, activeLineage: targetLineage }
          : {}),
        canLocateSelf: canLocateSelfInLineage(resolved, targetLineage),
      });

      onToast({
        title: `已绑定「${resolved.displayName}」`,
        icon: "success",
      });

      if (targetLineage && targetLineage.id) {
        await onLoadSubtree(
          project.id,
          targetLineage,
          resolved.personId,
          "wufu",
        );
      }
    } catch (err) {
      patchState({
        selfBindSubmitting: false,
        selfBindError: (err && err.message) || "绑定失败，请稍后重试",
      });
    }
  }

  async function locateSelfBindCandidate(lineageId, personId) {
    const project = state.activeProject;
    if (!project || !project.id || !personId) return;
    const targetIdx = (state.lineages || []).findIndex(
      (l) => l && l.id === lineageId,
    );
    const targetLineage =
      targetIdx >= 0 ? state.lineages[targetIdx] : state.activeLineage;
    if (!targetLineage) return;

    if (storage && typeof storage.setActiveLineageId === "function") storage.setActiveLineageId(targetLineage.id);
    patchState({
      selfBindWizardVisible: false,
      showUnboundFindBanner: !state.boundPerson,
      ...(targetIdx >= 0
        ? { lineageIndex: targetIdx, activeLineage: targetLineage }
        : {}),
    });
    await onLoadSubtree(project.id, targetLineage, personId, "window");
    onToast({ title: "已定位到该族人位置", icon: "none" });
  }

  function getSelfBindAdminCopyText() {
    return buildAdminContactCopyText(state.selfBindSelected);
  }

  function getSelfBindUnlistedCopyText() {
    return buildUnlistedProfileCopyText(state.selfBindDraft);
  }



  return {
    clearTimers,
    handleProjectContextLoaded,
    closeBindSmsModal,
    bindAsMe,
    inputBindSmsCode,
    sendBindSms,
    verifyBindSms,
    syncSmsCooldown,
    openSelfBindWizard,
    closeSelfBindWizard,
    skipSelfBindWizard,
    updateSelfBindDraft,
    searchSelfBindCandidates,
    filterSelfBindLineage,
    toggleSelfBindChildren,
    selectSelfBindCandidate,
    backSelfBindStep,
    inputSelfBindPhone,
    inputSelfBindSmsCode,
    sendSelfBindSms,
    submitSelfBind,
    locateSelfBindCandidate,
    getSelfBindAdminCopyText,
    getSelfBindUnlistedCopyText,
  };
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
  canLocateSelfInLineage,
  createInitialBindingState,
  createPersonBindingController,
};
