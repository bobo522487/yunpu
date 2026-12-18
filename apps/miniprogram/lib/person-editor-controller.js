/**
 * 云谱小程序人物详情与编辑深模块（Candidate 05）：
 * 统一封装人物六段式详情视图构建、按需档案加载、内联编辑、人物编辑弹窗与新增亲属/始祖表单，
 * 通过窄接口消费谱系图只读快照与持久化端口，写命令委托 @yunpu/genealogy-core。
 */

const {
  formatPersonBiography,
  resolveMediaUrl,
  resolvePersonAvatarUrl,
} = require("./tree-layout");
const {
  buildPersonFamilyGroups,
  buildPersonTimelineFacts,
  buildPersonDetailAttributes,
  canAddRelative,
  canEditPerson,
  computeKinshipTitle,
  formatGenerationLabel,
  formatLifespan,
  isAttachedSpouseNode,
  resolveCardName,
  resolvePersonTone,
  resolveSealChar,
  buildCreateProgenitorCommand,
  buildCreateRelativeCommand,
  buildEditPersonAggregateCommand,
  buildInlinePersonAggregateCommand,
} = require("./generated/genealogy-core/index.js");

const SEX_LABELS = {
  male: "男",
  female: "女",
  unknown: "未知",
};

const SECONDARY_NAME_LABELS = {
  common: "常用名",
  aka: "别名",
  zi: "字",
  hao: "号",
  courtesy: "字",
  art: "号",
  former: "曾用名",
  milk: "乳名",
  genealogy: "谱名",
  posthumous: "谥号",
  other: "其他",
};

const INLINE_BASIC_INFO_CATEGORIES = [
  {
    key: "name:common",
    label: "常用名（身份证名）",
    group: "name",
    code: "common",
  },
  {
    key: "name:aka",
    label: "别名（乳名、学名等）",
    group: "name",
    code: "aka",
  },
  { key: "name:courtesy", label: "字", group: "name", code: "courtesy" },
  { key: "name:art", label: "号", group: "name", code: "art" },
  { key: "name:posthumous", label: "谥号", group: "name", code: "posthumous" },
  { key: "name:other", label: "其他", group: "name", code: "other" },
  {
    key: "attr:occupation",
    label: "职业",
    group: "attribute",
    code: "occupation",
  },
  {
    key: "attr:education_level",
    label: "学历",
    group: "attribute",
    code: "education_level",
  },
  { key: "attr:address", label: "现居地", group: "attribute", code: "address" },
  { key: "attr:phone", label: "电话", group: "attribute", code: "phone" },
  { key: "attr:wechat", label: "微信", group: "attribute", code: "wechat" },
  { key: "attr:email", label: "邮箱", group: "attribute", code: "email" },
  {
    key: "attr:custom",
    label: "自定义资料",
    group: "attribute",
    code: "custom",
  },
];

const INLINE_EVENT_TYPE_OPTIONS = [
  { code: "education", label: "求学" },
  { code: "degree", label: "学位" },
  { code: "graduation", label: "毕业" },
  { code: "career", label: "任职/事业" },
  { code: "military_service", label: "从军" },
  { code: "retirement", label: "退休" },
  { code: "residence", label: "迁居" },
  { code: "emigration", label: "迁出" },
  { code: "immigration", label: "迁入" },
  { code: "other", label: "其他大事" },
];

const COUPLE_EVENT_TYPE_SET = new Set([
  "engagement",
  "marriage",
  "divorce",
  "annulment",
]);

function extractDateText(ev) {
  if (!ev) return "";
  const sd = ev.structuredDate;
  if (sd && typeof sd === "object") {
    if (sd.originalText && String(sd.originalText).trim()) {
      return String(sd.originalText).trim();
    }
    const parts = sd.parts && typeof sd.parts === "object" ? sd.parts : sd;
    if (parts.year !== undefined && parts.year !== null) {
      const m = parts.month ? `-${String(parts.month).padStart(2, "0")}` : "";
      const d = parts.day ? `-${String(parts.day).padStart(2, "0")}` : "";
      return `${parts.year}${m}${d}`;
    }
  }
  if (ev.sortDate) return String(ev.sortDate).trim();
  return "";
}

function extractPlaceText(ev) {
  if (!ev) return "";
  const sp = ev.structuredPlace;
  if (sp && typeof sp === "object") {
    if (sp.originalText && String(sp.originalText).trim()) {
      return String(sp.originalText).trim();
    }
    const parts = [sp.province, sp.city, sp.district].filter(Boolean);
    if (parts.length > 0) return parts.join("");
  }
  return "";
}

function emptyDetailVitals() {
  const emptySlot = {
    hasValue: false,
    dateText: "",
    placeText: "",
    descText: "",
    eventId: "",
    rawDate: "",
    rawPlace: "",
    rawDesc: "",
  };
  return {
    displayName: "",
    generationWordText: "",
    sexLabel: "未知",
    isLiving: true,
    birth: { ...emptySlot },
    death: { ...emptySlot },
    burial: { ...emptySlot },
  };
}

function buildDetailVitals(person, fullPerson) {
  const base = fullPerson || person || {};
  const events = Array.isArray(base.events) ? base.events : [];
  const findVital = (type) => events.find((e) => e && e.type === type) || null;

  const formatVitalSlot = (ev, fallbackYear) => {
    const dateText =
      extractDateText(ev) || (fallbackYear ? `${fallbackYear}年` : "");
    const placeText = extractPlaceText(ev);
    const descText = String((ev && ev.description) || "").trim();
    return {
      hasValue: Boolean(dateText || placeText || descText),
      dateText,
      placeText,
      descText,
      eventId: (ev && ev.id) || "",
      rawDate:
        extractDateText(ev) || (fallbackYear ? String(fallbackYear) : ""),
      rawPlace: placeText,
      rawDesc: descText,
    };
  };

  const gw = String(base.generationWord || "").trim();
  const generationWordText = gw ? (gw.endsWith("字辈") ? gw : `${gw}字辈`) : "";
  const isLiving = base.isLiving !== false;
  const birthEv = findVital("birth");
  const deathEv = findVital("death");
  const burialEv = findVital("burial");

  return {
    displayName:
      String(base.displayName || (person && person.displayName) || "").trim() ||
      "未命名",
    generationWordText,
    sexLabel: SEX_LABELS[base.sex] || "未知",
    isLiving,
    birth: formatVitalSlot(birthEv, base.birthYear),
    death: formatVitalSlot(deathEv, isLiving ? null : base.deathYear),
    burial: formatVitalSlot(burialEv, null),
  };
}

function buildUnifiedBasicInfoRows(fullPerson, attributeRows) {
  const rows = [];
  const names = Array.isArray(fullPerson && fullPerson.names)
    ? fullPerson.names
    : [];
  names.forEach((item, idx) => {
    if (!item || item.isPrimary) return;
    const val = String(item.value || "").trim();
    if (!val) return;
    const nameKind = item.kind || item.type || "other";
    const label = SECONDARY_NAME_LABELS[nameKind] || "称谓";
    rows.push({
      id: `name:${item.id || idx}`,
      rawId: item.id || "",
      rawKind: nameKind,
      rawLabel: item.label || "",
      label,
      value: val,
      kind: "name",
    });
  });
  const rawAttrs = Array.isArray(fullPerson && fullPerson.attributes)
    ? fullPerson.attributes
    : [];
  const rawAttrById = new Map(
    rawAttrs.filter((a) => a && a.id).map((a) => [a.id, a]),
  );
  const attrs = Array.isArray(attributeRows) ? attributeRows : [];
  attrs.forEach((attr, idx) => {
    if (!attr || !attr.value) return;
    const raw = rawAttrById.get(attr.id) || null;
    rows.push({
      id: attr.id || `attr:${idx}`,
      rawId: (raw && raw.id) || attr.id || "",
      rawKind: (raw && raw.kind) || "custom",
      rawLabel: (raw && raw.label) || attr.label || "",
      label: attr.label || "其他",
      value: attr.value,
      kind: "attribute",
    });
  });
  return rows;
}

function buildDetailPhotoRows(fullPerson, mediaItems, mediaBaseUrl) {
  const list =
    Array.isArray(mediaItems) && mediaItems.length > 0
      ? mediaItems
      : Array.isArray(fullPerson && fullPerson.media)
        ? fullPerson.media
        : Array.isArray(fullPerson && fullPerson.photos)
          ? fullPerson.photos
          : [];
  return list
    .map((item, idx) => {
      if (!item) return null;
      const asset =
        item.asset && typeof item.asset === "object" ? item.asset : item;
      const link =
        item.link && typeof item.link === "object" ? item.link : null;
      const url = resolveMediaUrl(
        asset.url || asset.objectKey || asset.key || asset.fileName || "",
        mediaBaseUrl,
      );
      if (!url) return null;
      return {
        id: (link && link.id) || asset.id || item.id || `photo:${idx}`,
        url,
        caption: String(
          (link && link.caption) ||
            asset.caption ||
            asset.title ||
            item.caption ||
            item.title ||
            "",
        ).trim(),
      };
    })
    .filter(Boolean);
}

const RELATIVE_ROLES = [
  { key: "father", label: "父亲", defaultSex: "male" },
  { key: "mother", label: "母亲", defaultSex: "female" },
  { key: "spouse", label: "配偶", defaultSex: "unknown" },
  { key: "son", label: "儿子", defaultSex: "male" },
  { key: "daughter", label: "女儿", defaultSex: "female" },
];

const SEX_OPTIONS = [
  { key: "male", label: "男" },
  { key: "female", label: "女" },
  { key: "unknown", label: "未知" },
];

function emptyEditForm() {
  return {
    displayName: "",
    surname: "",
    sex: "unknown",
    isLiving: true,
    birthYear: "",
    deathYear: "",
    generationWord: "",
    relationTitle: "",
    biography: "",
  };
}

function emptyAddForm() {
  return {
    displayName: "",
    surname: "",
    sex: "male",
    isLiving: true,
    birthYear: "",
    deathYear: "",
    generationWord: "",
    relationTitle: "",
    biography: "",
  };
}

function toEditForm(person) {
  return {
    displayName: (person && person.displayName) || "",
    surname: (person && person.surname) || "",
    sex: (person && person.sex) || "unknown",
    isLiving: !person || person.isLiving !== false,
    birthYear:
      person && person.birthYear != null ? String(person.birthYear) : "",
    deathYear:
      person && person.deathYear != null ? String(person.deathYear) : "",
    generationWord: (person && person.generationWord) || "",
    relationTitle: (person && person.relationTitle) || "",
    biography: (person && person.biography) || "",
  };
}

function createInitialPersonEditorState() {
  return {
    detailVisible: false,
    detailPerson: null,
    detailDisplayName: "",
    detailTone: "unknown",
    detailSealChar: "",
    detailGeneration: "",
    detailLifespan: "",
    detailSexLabel: "",
    detailLifeText: "",
    detailAgeLabel: "",
    detailBiography: "",
    detailKinship: "",
    detailRankBadge: "",
    detailIsSelf: false,
    detailFamily: { parents: [], siblings: [], spouses: [], children: [] },
    detailAvatarUrl: "",
    detailFamilyCount: 0,
    detailFamilyExpanded: false,
    hasDetailFamily: false,
    // 完整档案（按需拉取 GET /persons/:personId）：ADR-0091 六段式分区卡
    detailExtrasStatus: "idle", // idle | loading | ready | error
    detailExtrasError: "",
    detailBasicInfo: [],
    hasDetailBasicInfo: false,
    detailBasicInfoExpanded: false,
    detailFacts: [],
    detailAttributes: [],
    hasDetailFacts: false,
    detailEventsExpanded: false,
    hasDetailAttributes: false,
    detailVitals: emptyDetailVitals(),
    detailPhotos: [],
    hasDetailPhotos: false,
    canEditDetail: false,
    canEditFullDetail: false,
    canAddDetailRelative: false,
    isEditingSelfOnly: false,

    inlineEditorVisible: false,
    inlineEditorMode: "",
    inlineEditorTitle: "",
    inlineEditorCanDelete: false,
    inlineEditorSubmitting: false,
    inlineEditorForm: {},
    inlineBasicInfoCategories: INLINE_BASIC_INFO_CATEGORIES,
    inlineEventTypeOptions: INLINE_EVENT_TYPE_OPTIONS,

    editModalVisible: false,
    editLoading: false,
    editLoadFailed: false,
    editSubmitting: false,
    editForm: emptyEditForm(),

    addModalVisible: false,
    addModalMode: "relative",
    addRelativeRole: "son",
    addSubmitting: false,
    addForm: emptyAddForm(),
  };
}

function createPersonEditorController(deps) {
  const state = deps.state;
  const patchState = deps.patchState;
  const transport = deps.transport;
  const getGraph = deps.getGraph;
  const resolveClanSurname = deps.resolveClanSurname;
  const resolveMediaBaseUrl = deps.resolveMediaBaseUrl;
  const onToast = deps.onToast || (() => {});
  const onLoadSubtree = deps.onLoadSubtree || (async () => {});

  let editPersonDetail = null;
  /** @type {any} */
  let detailFullPerson = null;
  let detailExtrasSeq = 0;
  let editModalSeq = 0;

  function resetCache() {
    editPersonDetail = null;
    detailFullPerson = null;
    detailExtrasSeq += 1;
    editModalSeq += 1;
  }

  function openPersonDetail(personId) {
    const person = getGraph().personMap[personId];
    if (!person) return false;
    const clanSurname = resolveClanSurname();
    const isAttachedSpouse = getGraph().topology
      ? isAttachedSpouseNode(getGraph().topology, personId)
      : false;
    const { displayName: detailDisplayName } = resolveCardName(
      person,
      isAttachedSpouse,
      clanSurname,
    );
    const gen = getGraph().generationMap[personId];
    const generationLabel = gen ? formatGenerationLabel(gen) : "";
    const boundId = (state.boundPerson && state.boundPerson.personId) || "";
    const kinshipResult =
      boundId && getGraph().topology
        ? computeKinshipTitle({
            graphIndex: getGraph().topology,
            personsById: getGraph().topology.personById,
            selfPersonId: boundId,
            targetPersonId: personId,
          })
        : null;
    const kinship = kinshipResult ? kinshipResult.title : "";
    const lifeParts = [];
    if (person.birthYear) lifeParts.push(`${person.birthYear}年生`);
    if (person.deathYear) lifeParts.push(`${person.deathYear}年卒`);
    else if (person.isLiving === false) lifeParts.push("已故");
    else lifeParts.push("健在");
    // 与 Web 身份卡的年龄口径一致：仅当生卒年齐备时计算，异常年差（>130）不展示。
    let detailAgeLabel = "";
    if (person.birthYear && person.deathYear) {
      const age = person.deathYear - person.birthYear;
      if (age >= 0 && age <= 130) {
        detailAgeLabel = `享年 ${age} 岁`;
        lifeParts.push(detailAgeLabel);
      }
    }
    const rankBadge = person.relationTitle || (isAttachedSpouse ? "配" : "");
    const family = buildPersonFamilyGroups(
      personId,
      getGraph().topology,
      clanSurname,
      [],
      getGraph().rawRelations,
    );
    const detailFamilyIds = new Set([
      ...family.parents.map((m) => m.id),
      ...family.siblings.map((m) => m.id),
      ...family.spouses.map((m) => m.id),
      ...family.children.map((m) => m.id),
    ]);
    const detailFamilyCount = detailFamilyIds.size;
    const hasDetailFamily = detailFamilyCount > 0;

    const editable = canEditPerson(state.myRole, state.boundPerson, personId);
    const addable = canAddRelative(state.myRole);
    const isSelfOnly = state.myRole === "viewer" && editable;
    detailFullPerson = null;
    editPersonDetail = null;
    editModalSeq += 1;

    patchState({
      detailVisible: true,
      detailPerson: person,
      detailVitals: buildDetailVitals(person, null),
      detailDisplayName,
      detailTone: resolvePersonTone(person ? person.sex : null),
      detailSealChar: resolveSealChar(detailDisplayName),
      detailAvatarUrl: resolvePersonAvatarUrl(person, resolveMediaBaseUrl()),
      detailGeneration: generationLabel,
      detailLifespan: formatLifespan(person),
      detailSexLabel: SEX_LABELS[person.sex] || "未知",
      detailLifeText: lifeParts.join(" · "),
      detailAgeLabel,
      detailBiography: formatPersonBiography(person, generationLabel),
      detailKinship: kinship,
      detailRankBadge: rankBadge,
      detailIsSelf: boundId === personId,
      detailFamily: family,
      detailFamilyCount,
      detailFamilyExpanded: hasDetailFamily,
      hasDetailFamily,
      detailExtrasStatus: "idle",
      detailExtrasError: "",
      detailBasicInfo: [],
      hasDetailBasicInfo: false,
      detailBasicInfoExpanded: false,
      detailFacts: [],
      detailAttributes: [],
      hasDetailFacts: false,
      detailEventsExpanded: false,
      hasDetailAttributes: false,
      detailPhotos: [],
      hasDetailPhotos: false,
      canBindAsMe: !boundId && person.isLiving !== false,
      canEditDetail: editable,
      canEditFullDetail: editable && !isSelfOnly,
      canAddDetailRelative: addable,
      isEditingSelfOnly: isSelfOnly,
      bindingSubmitting: false,
      bindSmsMode: false,
      bindSmsCode: "",
    });
    void loadDetailExtras(personId);
    return true;
  }

  /**
   * 按需拉取完整人物档案：子图只含卡片字段，属性 / 地址 / 事件时间线
   * 需 GET /persons/:personId（后端已按角色过滤敏感字段）。
   */
  async function loadDetailExtras(personId) {
    const project = state.activeProject;
    if (!project || !personId) return;
    const seq = ++detailExtrasSeq;
    patchState({ detailExtrasStatus: "loading", detailExtrasError: "" });
    try {
      const [res, mediaRes] = await Promise.all([
        transport.get(`/api/v1/projects/${project.id}/persons/${personId}`),
        transport
          .get(`/api/v1/projects/${project.id}/persons/${personId}/media`)
          .catch(() => null),
      ]);
      if (seq !== detailExtrasSeq) return;
      const full = (res && res.person) || null;
      if (!full) {
        throw new Error("加载失败，请稍后重试");
      }
      if (
        !state.detailVisible ||
        !state.detailPerson ||
        state.detailPerson.id !== personId
      ) {
        return;
      }
      const facts = buildPersonTimelineFacts(full, {
        persons: getGraph().rawPersons,
        relations: getGraph().rawRelations,
        clanSurname: resolveClanSurname(),
        topology: getGraph().topology,
      });
      const attributes = buildPersonDetailAttributes(full);
      const updatedFamily = buildPersonFamilyGroups(
        personId,
        getGraph().topology,
        resolveClanSurname(),
        full.events || [],
        getGraph().rawRelations,
      );
      detailFullPerson = full;
      const rawEvents = Array.isArray(full.events) ? full.events : [];
      const rawEventById = new Map(
        rawEvents.filter((e) => e && e.id).map((e) => [e.id, e]),
      );
      const enrichedFacts = facts.map((f) => {
        const rawEv = rawEventById.get(f.id) || null;
        const evType = (rawEv && rawEv.type) || "";
        const isCouple = COUPLE_EVENT_TYPE_SET.has(evType);
        return {
          ...f,
          editable: Boolean(rawEv && !isCouple),
          rawType: evType,
        };
      });
      const basicInfo = buildUnifiedBasicInfoRows(full, attributes.rows);
      const mediaItems = Array.isArray(mediaRes && mediaRes.items)
        ? mediaRes.items
        : [];
      const photos = buildDetailPhotoRows(
        full,
        mediaItems,
        resolveMediaBaseUrl(),
      );
      patchState({
        detailExtrasStatus: "ready",
        detailVitals: buildDetailVitals(state.detailPerson, full),
        detailFamily: updatedFamily,
        detailBasicInfo: basicInfo,
        hasDetailBasicInfo: basicInfo.length > 0,
        detailBasicInfoExpanded: basicInfo.length > 0,
        detailFacts: enrichedFacts,
        hasDetailFacts: enrichedFacts.length > 0,
        detailEventsExpanded: enrichedFacts.length > 0,
        detailAttributes: attributes.rows,
        hasDetailAttributes: attributes.totalCount > 0,
        detailPhotos: photos,
        hasDetailPhotos: photos.length > 0,
      });
    } catch (err) {
      if (seq !== detailExtrasSeq) return;
      patchState({
        detailExtrasStatus: "error",
        detailExtrasError: (err && err.message) || "加载失败，请稍后重试",
      });
    }
  }

  function retryDetailExtras() {
    const person = state.detailPerson;
    if (!person || !person.id) return;
    void loadDetailExtras(person.id);
  }

  function closeDetail() {
    detailExtrasSeq += 1;
    editModalSeq += 1;
    detailFullPerson = null;
    editPersonDetail = null;
    patchState({
      detailVisible: false,
      detailExtrasStatus: "idle",
      detailExtrasError: "",
      detailVitals: emptyDetailVitals(),
      detailAvatarUrl: "",
      detailBasicInfo: [],
      hasDetailBasicInfo: false,
      detailBasicInfoExpanded: false,
      detailEventsExpanded: false,
      detailFacts: [],
      detailAttributes: [],
      hasDetailFacts: false,
      hasDetailAttributes: false,
      detailPhotos: [],
      hasDetailPhotos: false,
      inlineEditorVisible: false,
      inlineEditorMode: "",
      inlineEditorTitle: "",
      inlineEditorCanDelete: false,
      inlineEditorSubmitting: false,
      inlineEditorForm: {},
      bindSmsMode: false,
      bindSmsCode: "",
    });
  }

  async function recenterOnDetail() {
    const person = state.detailPerson;
    if (!person || !state.activeProject || !state.activeLineage) return;
    patchState({ detailVisible: false });
    const bound = state.boundPerson;
    const isMe = Boolean(bound && bound.personId === person.id);
    await onLoadSubtree(
      state.activeProject.id,
      state.activeLineage,
      person.id,
      isMe ? "wufu" : "window",
    );
  }

  // ---- Web-Parity In-Place Section Editing Flow (ADR-0093 §6) ----

  async function ensureDetailFullPerson() {
    const person = state.detailPerson;
    const project = state.activeProject;
    if (!person || !project) return null;
    if (detailFullPerson && detailFullPerson.id === person.id) {
      return detailFullPerson;
    }
    try {
      const res = await transport.get(
        `/api/v1/projects/${project.id}/persons/${person.id}`,
      );
      if (res && res.person && res.person.id === person.id) {
        detailFullPerson = res.person;
        return detailFullPerson;
      }
    } catch (_) {
      // ignore
    }
    return person;
  }

  async function openInlineEditor(mode, itemId) {
    const targetPerson = state.detailPerson;
    if (!targetPerson || !state.canEditDetail) return;
    if (
      state.isEditingSelfOnly &&
      !["name", "gender", "birth", "biography"].includes(mode)
    ) {
      return;
    }
    const full = (await ensureDetailFullPerson()) || targetPerson;
    if (
      !state.detailVisible ||
      !state.detailPerson ||
      state.detailPerson.id !== targetPerson.id
    ) {
      return;
    }
    const vitals = buildDetailVitals(state.detailPerson, full);
    let title = "编辑资料";
    let canDelete = false;
    let form = {};

    if (mode === "name") {
      title = "编辑姓名";
      form = {
        displayName: full.displayName || "",
        surname: full.surname || "",
        generationWord: full.generationWord || "",
        relationTitle: full.relationTitle || "",
      };
    } else if (mode === "gender") {
      title = "编辑性别";
      form = { sex: full.sex || "unknown" };
    } else if (mode === "birth") {
      title = vitals.birth.hasValue ? "编辑出生信息" : "添加出生信息";
      form = {
        eventId: vitals.birth.eventId,
        dateText: vitals.birth.rawDate,
        placeText: vitals.birth.rawPlace,
        descText: vitals.birth.rawDesc,
      };
    } else if (mode === "death") {
      title = vitals.isLiving ? "编辑在世状态" : "编辑死亡信息";
      form = {
        isLiving: vitals.isLiving,
        eventId: vitals.death.eventId,
        dateText: vitals.death.rawDate,
        placeText: vitals.death.rawPlace,
        descText: vitals.death.rawDesc,
      };
    } else if (mode === "burial") {
      title = vitals.burial.hasValue ? "编辑埋葬信息" : "添加埋葬信息";
      canDelete = Boolean(vitals.burial.eventId);
      form = {
        eventId: vitals.burial.eventId,
        dateText: vitals.burial.rawDate,
        placeText: vitals.burial.rawPlace,
        descText: vitals.burial.rawDesc,
      };
    } else if (mode === "basicInfo") {
      const existing = itemId
        ? (state.detailBasicInfo || []).find((r) => r.id === itemId)
        : null;
      if (existing) {
        title = `编辑${existing.label}`;
        canDelete = Boolean(existing.rawId);
        const catKey =
          existing.kind === "name"
            ? `name:${existing.rawKind}`
            : `attr:${existing.rawKind}`;
        const catIdx = Math.max(
          0,
          INLINE_BASIC_INFO_CATEGORIES.findIndex((c) => c.key === catKey),
        );
        form = {
          rawId: existing.rawId,
          group: existing.kind,
          code: existing.rawKind,
          categoryIndex: catIdx,
          customLabel: existing.rawKind === "custom" ? existing.rawLabel : "",
          value: existing.value || "",
        };
      } else {
        title = "添加基本资料";
        const first = INLINE_BASIC_INFO_CATEGORIES[0];
        form = {
          rawId: "",
          group: first.group,
          code: first.code,
          categoryIndex: 0,
          customLabel: "",
          value: "",
        };
      }
    } else if (mode === "event") {
      const rawEvents = Array.isArray(full.events) ? full.events : [];
      const existing = itemId
        ? rawEvents.find((e) => e && e.id === itemId)
        : null;
      if (existing) {
        title = "编辑事件";
        canDelete = true;
        const typeIdx = Math.max(
          0,
          INLINE_EVENT_TYPE_OPTIONS.findIndex((o) => o.code === existing.type),
        );
        form = {
          eventId: existing.id,
          eventType: existing.type || "other",
          eventTypeIndex: typeIdx,
          dateText: extractDateText(existing),
          placeText: extractPlaceText(existing),
          descText: String(existing.description || "").trim(),
        };
      } else {
        title = "添加事件";
        form = {
          eventId: "",
          eventType: "career",
          eventTypeIndex: Math.max(
            0,
            INLINE_EVENT_TYPE_OPTIONS.findIndex((o) => o.code === "career"),
          ),
          dateText: "",
          placeText: "",
          descText: "",
        };
      }
    } else if (mode === "biography") {
      title = "编辑传记";
      form = { biography: full.biography || "" };
    } else {
      return;
    }

    patchState({
      inlineEditorVisible: true,
      inlineEditorMode: mode,
      inlineEditorTitle: title,
      inlineEditorCanDelete: canDelete,
      inlineEditorSubmitting: false,
      inlineEditorForm: form,
    });
  }

  function closeInlineEditor() {
    patchState({
      inlineEditorVisible: false,
      inlineEditorMode: "",
      inlineEditorTitle: "",
      inlineEditorCanDelete: false,
      inlineEditorSubmitting: false,
      inlineEditorForm: {},
    });
  }

  function updateInlineEditorField(field, value) {
    if (!field) return;
    const next = { ...state.inlineEditorForm, [field]: value };
    if (field === "categoryIndex") {
      const cat =
        INLINE_BASIC_INFO_CATEGORIES[Number(value)] ||
        INLINE_BASIC_INFO_CATEGORIES[0];
      next.group = cat.group;
      next.code = cat.code;
    } else if (field === "eventTypeIndex") {
      const opt =
        INLINE_EVENT_TYPE_OPTIONS[Number(value)] ||
        INLINE_EVENT_TYPE_OPTIONS[0];
      next.eventType = opt.code;
    }
    patchState({ inlineEditorForm: next });
  }

  async function submitInlineEditor(isDelete) {
    const project = state.activeProject;
    const lineage = state.activeLineage;
    const person = state.detailPerson;
    if (!project || !lineage || !person || state.inlineEditorSubmitting) return;
    patchState({ inlineEditorSubmitting: true });
    try {
      const full = (await ensureDetailFullPerson()) || person;
      const cmd = buildInlinePersonAggregateCommand(
        full,
        state.inlineEditorMode,
        state.inlineEditorForm,
        { isViewerSelf: state.isEditingSelfOnly, isDelete: Boolean(isDelete) },
      );
      if (!cmd.ok) {
        patchState({ inlineEditorSubmitting: false });
        onToast({ title: cmd.message, icon: "none" });
        return;
      }
      if (cmd.payload === null) {
        closeInlineEditor();
        return;
      }
      await transport.mutate(
        "PUT",
        `/api/v1/projects/${project.id}/persons/${person.id}/aggregate`,
        cmd.payload,
      );
      closeInlineEditor();
      onToast({ title: isDelete ? "已删除" : "已保存", icon: "success" });
      await onLoadSubtree(
        project.id,
        lineage,
        state.focusPersonId || person.id,
      );
      if (getGraph().personMap[person.id]) {
        openPersonDetail(person.id);
      }
    } catch (err) {
      patchState({ inlineEditorSubmitting: false });
      onToast({
        title: (err && err.message) || "操作失败，请重试",
        icon: "none",
      });
    }
  }

  // ---- Edit Person Flow ----

  async function openEditModal() {
    const person = state.detailPerson;
    const project = state.activeProject;
    if (!person || !project || !state.canEditDetail) return;

    editModalSeq += 1;
    const reqSeq = editModalSeq;
    editPersonDetail = null;
    patchState({
      editModalVisible: true,
      editLoading: true,
      editLoadFailed: false,
      editSubmitting: false,
      editForm: toEditForm(person),
    });

    try {
      const res = await transport.get(
        `/api/v1/projects/${project.id}/persons/${person.id}`,
      );
      if (
        reqSeq !== editModalSeq ||
        !state.editModalVisible ||
        !state.detailPerson ||
        state.detailPerson.id !== person.id
      ) {
        return;
      }
      const full = (res && res.person) || person;
      editPersonDetail = full;
      patchState({
        editLoading: false,
        editForm: toEditForm(full),
      });
    } catch (err) {
      if (reqSeq !== editModalSeq || !state.editModalVisible) {
        return;
      }
      editPersonDetail = null;
      patchState({ editLoading: false, editLoadFailed: true });
      onToast({
        title: (err && err.message) || "加载最新资料失败，请关闭重试",
        icon: "none",
      });
    }
  }

  function closeEditModal() {
    editModalSeq += 1;
    editPersonDetail = null;
    patchState({
      editModalVisible: false,
      editLoading: false,
      editSubmitting: false,
    });
  }

  function updateEditField(field, value) {
    if (!field) return;
    const nextForm = { ...state.editForm, [field]: value };
    patchState({ editForm: nextForm });
  }

  function setEditLiving(isLiving) {
    const living = Boolean(isLiving);
    const nextForm = {
      ...state.editForm,
      isLiving: living,
      deathYear: living ? "" : state.editForm.deathYear,
    };
    patchState({ editForm: nextForm });
  }

  async function submitEditPerson() {
    const project = state.activeProject;
    const lineage = state.activeLineage;
    const detail = editPersonDetail || state.detailPerson;
    if (
      !project ||
      !lineage ||
      !detail ||
      state.editLoading ||
      state.editSubmitting ||
      state.editLoadFailed
    ) {
      return;
    }

    const displayName = String(state.editForm.displayName || "").trim();
    if (!displayName) {
      onToast({ title: "请输入姓名", icon: "none" });
      return;
    }

    patchState({ editSubmitting: true });
    try {
      const cmd = buildEditPersonAggregateCommand(detail, state.editForm, {
        isViewerSelf: state.isEditingSelfOnly,
      });
      if (!cmd.ok) {
        patchState({ editSubmitting: false });
        onToast({ title: cmd.message, icon: "none" });
        return;
      }
      await transport.mutate(
        "PUT",
        `/api/v1/projects/${project.id}/persons/${detail.id}/aggregate`,
        cmd.payload,
      );
      patchState({ editModalVisible: false, editSubmitting: false });
      onToast({ title: "资料已保存", icon: "success" });
      await onLoadSubtree(
        project.id,
        lineage,
        state.focusPersonId || detail.id,
      );
      if (getGraph().personMap[detail.id]) {
        openPersonDetail(detail.id);
      }
    } catch (err) {
      patchState({ editSubmitting: false });
      onToast({
        title: (err && err.message) || "保存失败，请重试",
        icon: "none",
      });
    }
  }

  // ---- Add Relative / Progenitor Flow ----

  function openAddRelativeModal() {
    const person = state.detailPerson;
    if (!person || !state.canAddDetailRelative) return;
    const defaultSurname = person.surname || resolveClanSurname();
    patchState({
      addModalVisible: true,
      addModalMode: "relative",
      addRelativeRole: "son",
      addSubmitting: false,
      addForm: {
        ...emptyAddForm(),
        surname: defaultSurname,
      },
    });
  }

  function openAddProgenitorModal() {
    if (!state.canAddPerson || !state.activeLineage) return;
    patchState({
      addModalVisible: true,
      addModalMode: "progenitor",
      addSubmitting: false,
      addForm: {
        ...emptyAddForm(),
        surname: resolveClanSurname(),
        isLiving: false,
        relationTitle: "始祖",
      },
    });
  }

  function closeAddModal() {
    patchState({ addModalVisible: false, addSubmitting: false });
  }

  function selectRelativeRole(role) {
    if (!role) return;
    const found = RELATIVE_ROLES.find((r) => r.key === role);
    const patch = { addRelativeRole: role };
    if (found && found.defaultSex !== "unknown") {
      patch.addForm = { ...state.addForm, sex: found.defaultSex };
    }
    patchState(patch);
  }

  function updateAddField(field, value) {
    if (!field) return;
    patchState({ addForm: { ...state.addForm, [field]: value } });
  }

  function setAddLiving(isLiving) {
    const living = Boolean(isLiving);
    patchState({
      addForm: {
        ...state.addForm,
        isLiving: living,
        deathYear: living ? "" : state.addForm.deathYear,
      },
    });
  }

  async function submitAddPerson() {
    const project = state.activeProject;
    const lineage = state.activeLineage;
    if (!project || !lineage || state.addSubmitting) return;

    const displayName = String(state.addForm.displayName || "").trim();
    if (!displayName) {
      onToast({ title: "请输入姓名", icon: "none" });
      return;
    }

    patchState({ addSubmitting: true });
    try {
      let focusId = state.focusPersonId;
      if (state.addModalMode === "progenitor") {
        const cmd = buildCreateProgenitorCommand({
          lineageId: lineage.id,
          form: state.addForm,
        });
        if (!cmd.ok) {
          patchState({ addSubmitting: false });
          onToast({ title: cmd.message, icon: "none" });
          return;
        }
        const res = await transport.mutate(
          "POST",
          `/api/v1/projects/${project.id}/persons`,
          cmd.payload,
        );
        focusId = (res && res.person && res.person.id) || focusId;
      } else {
        const anchor = state.detailPerson;
        if (!anchor) {
          patchState({ addSubmitting: false });
          return;
        }
        const cmd = buildCreateRelativeCommand({
          anchorPersonId: anchor.id,
          role: state.addRelativeRole,
          form: state.addForm,
          lineageId: lineage.id,
        });
        if (!cmd.ok) {
          patchState({ addSubmitting: false });
          onToast({ title: cmd.message, icon: "none" });
          return;
        }
        await transport.mutate(
          "POST",
          `/api/v1/projects/${project.id}/relatives`,
          cmd.payload,
        );
        focusId = anchor.id;
      }

      patchState({
        addModalVisible: false,
        addSubmitting: false,
        detailVisible: false,
      });
      onToast({ title: "添加成功", icon: "success" });
      await onLoadSubtree(project.id, lineage, focusId);
    } catch (err) {
      patchState({ addSubmitting: false });
      onToast({
        title: (err && err.message) || "添加失败，请重试",
        icon: "none",
      });
    }
  }

  return {
    resetCache,
    openPersonDetail,
    loadDetailExtras,
    retryDetailExtras,
    closeDetail,
    recenterOnDetail,
    ensureDetailFullPerson,
    openInlineEditor,
    closeInlineEditor,
    updateInlineEditorField,
    submitInlineEditor,
    openEditModal,
    closeEditModal,
    updateEditField,
    setEditLiving,
    submitEditPerson,
    openAddRelativeModal,
    openAddProgenitorModal,
    closeAddModal,
    selectRelativeRole,
    updateAddField,
    setAddLiving,
    submitAddPerson,
  };
}

module.exports = {
  SEX_LABELS,
  RELATIVE_ROLES,
  SEX_OPTIONS,
  INLINE_BASIC_INFO_CATEGORIES,
  INLINE_EVENT_TYPE_OPTIONS,
  emptyDetailVitals,
  buildDetailVitals,
  buildUnifiedBasicInfoRows,
  buildDetailPhotoRows,
  emptyEditForm,
  emptyAddForm,
  toEditForm,
  createInitialPersonEditorState,
  createPersonEditorController,
};
