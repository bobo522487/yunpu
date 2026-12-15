/**
 * 云谱小程序谱系图深会话模块（ADR-0082 / ADR-0085）。
 *
 * 零 wx 全局依赖：通过注入 `transport / storage / clock` 接缝管理全部业务状态、
 * 异步竞态与持久化编排，让 `pages/lineage/tree.js` 退化为极薄的 `wx` 视图与手势适配器。
 */

const {
  buildCoreTopologyForLayout,
  buildTreeLayout,
  buildHorizontalTreeLayout,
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
  canLocateSelfInLineage: coreCanLocateSelfInLineage,
  computeFullPreset,
  computeInitialFoldState,
  computeKinshipTitle,
  computeWufuPreset,
  expandUpwardOneGeneration,
  formatGenerationLabel,
  formatLifespan,
  isAttachedSpouseNode,
  resolveCardName,
  resolvePersonTone,
  resolveSealChar,
  revealPersonByMinimalPath,
} = require("./generated/genealogy-core/index.js");
const {
  WIZARD_SEX_OPTIONS,
  emptySelfBindDraft,
  loadSelfBindDraft,
  saveSelfBindDraft,
  hasSkippedSelfBindWizard,
  markSkippedSelfBindWizard,
  consumePendingOpenSelfBindWizard,
  parseOptionalBirthYear,
  buildCandidatesQueryString,
  decorateCandidateForView,
  maskPhone,
  buildAdminContactCopyText,
  buildUnlistedProfileCopyText,
} = require("./self-bind-wizard");

const SEX_LABELS = {
  male: "男",
  female: "女",
  unknown: "未知",
};

const SECONDARY_NAME_LABELS = {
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
  { key: "name:courtesy", label: "字", group: "name", code: "courtesy" },
  { key: "name:art", label: "号", group: "name", code: "art" },
  { key: "name:milk", label: "乳名", group: "name", code: "milk" },
  { key: "name:genealogy", label: "谱名", group: "name", code: "genealogy" },
  { key: "name:posthumous", label: "谥号", group: "name", code: "posthumous" },
  { key: "name:former", label: "曾用名", group: "name", code: "former" },
  { key: "attr:occupation", label: "职业", group: "attribute", code: "occupation" },
  { key: "attr:education_level", label: "学历", group: "attribute", code: "education_level" },
  { key: "attr:address", label: "现居地", group: "attribute", code: "address" },
  { key: "attr:phone", label: "电话", group: "attribute", code: "phone" },
  { key: "attr:wechat", label: "微信", group: "attribute", code: "wechat" },
  { key: "attr:email", label: "邮箱", group: "attribute", code: "email" },
  { key: "attr:custom", label: "自定义资料", group: "attribute", code: "custom" },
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

function buildStructuredDateFromText(rawText) {
  const text = String(rawText || "").trim();
  if (!text) return null;
  const isoMatch = text.match(/^(-?\d{1,4})(?:[-/.](\d{1,2})(?:[-/.](\d{1,2}))?)?$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = isoMatch[2] ? Number(isoMatch[2]) : undefined;
    const day = isoMatch[3] ? Number(isoMatch[3]) : undefined;
    if (
      Number.isInteger(year) &&
      year >= -3000 &&
      year <= 2200 &&
      (month === undefined || (month >= 1 && month <= 12)) &&
      (day === undefined || (day >= 1 && day <= 31))
    ) {
      const precision = day !== undefined ? "day" : month !== undefined ? "month" : "year";
      const parts = { year };
      if (month !== undefined) parts.month = month;
      if (day !== undefined) parts.day = day;
      return {
        schemaVersion: 1,
        kind: "date",
        qualifier: "exact",
        calendar: "gregorian",
        precision,
        parts,
        originalText: text,
      };
    }
  }
  return {
    schemaVersion: 1,
    kind: "phrase",
    originalText: text,
  };
}

function extractYearFromDateText(rawText) {
  const text = String(rawText || "").trim();
  if (!text) return null;
  const m = text.match(/^(-?\d{1,4})(?:\D|$)/);
  if (!m) return null;
  const y = Number(m[1]);
  return Number.isInteger(y) && y >= -3000 && y <= 2200 ? y : null;
}

function buildStructuredPlaceFromText(rawText) {
  const text = String(rawText || "").trim();
  if (!text) return null;
  return {
    schemaVersion: 1,
    kind: "phrase",
    originalText: text,
  };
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
    const dateText = extractDateText(ev) || (fallbackYear ? `${fallbackYear}年` : "");
    const placeText = extractPlaceText(ev);
    const descText = String((ev && ev.description) || "").trim();
    return {
      hasValue: Boolean(dateText || placeText || descText),
      dateText,
      placeText,
      descText,
      eventId: (ev && ev.id) || "",
      rawDate: extractDateText(ev) || (fallbackYear ? String(fallbackYear) : ""),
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
  const names = Array.isArray(fullPerson && fullPerson.names) ? fullPerson.names : [];
  names.forEach((item, idx) => {
    if (!item || item.isPrimary) return;
    const val = String(item.value || "").trim();
    if (!val) return;
    const nameKind = item.kind || item.type || "other";
    const label = SECONDARY_NAME_LABELS[nameKind] || "名号";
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

/**
 * 构造 Web 对齐的就地编辑 PUT /persons/:id/aggregate 请求体（ADR-0093 §6）。
 */
function buildInlineAggregatePayload(fullPerson, mode, form, opts) {
  const detail = fullPerson || {};
  const input = form || {};
  const options = opts || {};
  const version = Math.max(1, Number(detail.version) || 1);
  const isViewerSelf = Boolean(options.isViewerSelf);

  if (mode === "name") {
    const displayName = String(input.displayName || "").trim();
    if (!displayName) throw new Error("请输入姓名");
    const surname = String(input.surname || "").trim();
    const generationWord = String(input.generationWord || "").trim();
    const relationTitle = String(input.relationTitle || "").trim();
    const payload = {
      version,
      person: {
        surname: surname || null,
        generationWord: generationWord || null,
        relationTitle: relationTitle || null,
      },
    };
    const namesList = Array.isArray(detail.names) ? detail.names : [];
    const primaryName = namesList.find((n) => n && n.isPrimary) || namesList[0];
    if (primaryName && primaryName.id && displayName !== detail.displayName) {
      payload.names = { update: [{ id: primaryName.id, value: displayName }] };
    }
    return payload;
  }

  if (mode === "gender") {
    const sex =
      input.sex === "male" || input.sex === "female" || input.sex === "unknown"
        ? input.sex
        : "unknown";
    return { version, person: { sex } };
  }

  if (mode === "biography") {
    const biography = String(input.biography || "").trim();
    return { version, person: { biography: biography || null } };
  }

  const buildVitalEventOps = (eventType, existingId, dateText, placeText, descText) => {
    if (!dateText && !placeText && !descText) {
      return existingId ? { deleteIds: [existingId] } : null;
    }
    const structuredDate = buildStructuredDateFromText(dateText);
    const structuredPlace = buildStructuredPlaceFromText(placeText);
    if (existingId) {
      return {
        update: [
          {
            id: existingId,
            structuredDate,
            structuredPlace,
            description: descText || null,
          },
        ],
      };
    }
    const item = {
      type: eventType,
      structuredDate,
      structuredPlace,
    };
    if (descText) item.description = descText;
    return { create: [item] };
  };

  if (mode === "birth") {
    const dateText = String(input.dateText || "").trim();
    const placeText = String(input.placeText || "").trim();
    const descText = String(input.descText || "").trim();
    const parsedYear = extractYearFromDateText(dateText);
    if (isViewerSelf) {
      return { version, person: { birthYear: parsedYear } };
    }
    const existingId = String(input.eventId || "").trim();
    const payload = { version, person: { birthYear: parsedYear } };
    const eventOps = buildVitalEventOps("birth", existingId, dateText, placeText, descText);
    if (eventOps) payload.events = eventOps;
    return payload;
  }

  if (mode === "death") {
    const isLiving = input.isLiving !== false;
    const events = Array.isArray(detail.events) ? detail.events : [];
    const deathEv = events.find((e) => e && e.type === "death");
    const burialEv = events.find((e) => e && e.type === "burial");
    if (isLiving) {
      const deleteIds = [deathEv && deathEv.id, burialEv && burialEv.id].filter(Boolean);
      const payload = { version, person: { isLiving: true, deathYear: null } };
      if (deleteIds.length > 0) payload.events = { deleteIds };
      return payload;
    }
    const dateText = String(input.dateText || "").trim();
    const placeText = String(input.placeText || "").trim();
    const descText = String(input.descText || "").trim();
    const parsedYear = extractYearFromDateText(dateText);
    const payload = { version, person: { isLiving: false, deathYear: parsedYear } };
    const existingId = String(input.eventId || (deathEv && deathEv.id) || "").trim();
    const eventOps = buildVitalEventOps("death", existingId, dateText, placeText, descText);
    if (eventOps) payload.events = eventOps;
    return payload;
  }

  if (mode === "burial") {
    const existingId = String(input.eventId || "").trim();
    if (options.isDelete) {
      if (!existingId) throw new Error("无可删除的埋葬记录");
      return { version, events: { deleteIds: [existingId] } };
    }
    const dateText = String(input.dateText || "").trim();
    const placeText = String(input.placeText || "").trim();
    const descText = String(input.descText || "").trim();
    if (!dateText && !placeText && !descText) {
      if (existingId) return { version, events: { deleteIds: [existingId] } };
      throw new Error("请填写埋葬时间、地点或说明");
    }
    return {
      version,
      events: buildVitalEventOps("burial", existingId, dateText, placeText, descText),
    };
  }

  if (mode === "basicInfo") {
    const group = input.group === "name" ? "name" : "attribute";
    const rawId = String(input.rawId || "").trim();
    if (options.isDelete) {
      if (!rawId) throw new Error("无可删除的记录");
      return group === "name"
        ? { version, names: { deleteIds: [rawId] } }
        : { version, attributes: { deleteIds: [rawId] } };
    }
    const value = String(input.value || "").trim();
    if (!value) throw new Error("请填写内容");
    const code = String(
      input.code || (group === "name" ? "courtesy" : "occupation"),
    ).trim();
    const customLabel = String(input.customLabel || "").trim();
    if (group === "name") {
      if (rawId) {
        return { version, names: { update: [{ id: rawId, kind: code, value }] } };
      }
      return {
        version,
        names: { create: [{ kind: code, value, isPrimary: false }] },
      };
    }
    if (code === "custom" && !customLabel) {
      throw new Error("请填写自定义资料名称");
    }
    if (rawId) {
      const patch = { id: rawId, value };
      if (code === "custom") patch.label = customLabel;
      return { version, attributes: { update: [patch] } };
    }
    const createItem = { kind: code, value };
    if (code === "custom") createItem.label = customLabel;
    return { version, attributes: { create: [createItem] } };
  }

  if (mode === "event") {
    const eventId = String(input.eventId || "").trim();
    if (options.isDelete) {
      if (!eventId) throw new Error("无可删除的事件");
      return { version, events: { deleteIds: [eventId] } };
    }
    const eventType = String(input.eventType || "career").trim();
    const dateText = String(input.dateText || "").trim();
    const placeText = String(input.placeText || "").trim();
    const descText = String(input.descText || "").trim();
    if (!dateText && !placeText && !descText) {
      throw new Error("请至少填写时间、地点或事件描述之一");
    }
    const structuredDate = buildStructuredDateFromText(dateText);
    const structuredPlace = buildStructuredPlaceFromText(placeText);
    if (eventId) {
      return {
        version,
        events: {
          update: [
            {
              id: eventId,
              type: eventType,
              structuredDate,
              structuredPlace,
              description: descText || null,
            },
          ],
        },
      };
    }
    const createItem = {
      type: eventType,
      structuredDate,
      structuredPlace,
    };
    if (descText) createItem.description = descText;
    return {
      version,
      events: {
        create: [createItem],
      },
    };
  }

  throw new Error("不支持的编辑模式");
}

function buildDetailPhotoRows(fullPerson, mediaItems, mediaBaseUrl) {
  const list = Array.isArray(mediaItems) && mediaItems.length > 0
    ? mediaItems
    : Array.isArray(fullPerson && fullPerson.media)
      ? fullPerson.media
      : Array.isArray(fullPerson && fullPerson.photos)
        ? fullPerson.photos
        : [];
  return list
    .map((item, idx) => {
      if (!item) return null;
      const asset = item.asset && typeof item.asset === "object" ? item.asset : item;
      const link = item.link && typeof item.link === "object" ? item.link : null;
      const url = resolveMediaUrl(
        asset.url || asset.objectKey || asset.key || asset.fileName || "",
        mediaBaseUrl,
      );
      if (!url) return null;
      return {
        id: (link && link.id) || asset.id || item.id || `photo:${idx}`,
        url,
        caption: String(
          (link && link.caption) || asset.caption || asset.title || item.caption || item.title || "",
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

/**
 * ADR-0077：委托共享核心判断「我」是否位于当前激活谱系内。
 */
function canLocateSelfInLineage(boundPerson, activeLineage) {
  return coreCanLocateSelfInLineage(
    boundPerson,
    activeLineage ? activeLineage.id : null,
  );
}

function parseOptionalYear(raw) {
  if (raw === undefined || raw === null) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isInteger(num) || num < -5000 || num > 9999) return null;
  return num;
}

/**
 * 构造 PUT /api/v1/projects/:projectId/persons/:personId/aggregate 请求体。
 * 兼容 viewer 本人编辑白名单（仅更新标量基础资料 + 现有主姓名）。
 */
function buildEditPersonAggregatePayload(personDetail, form) {
  const detail = personDetail || {};
  const input = form || {};
  const version = Math.max(1, Number(detail.version) || 1);
  const displayName = String(input.displayName || "").trim();
  const surname = String(input.surname || "").trim();
  const generationWord = String(input.generationWord || "").trim();
  const relationTitle = String(input.relationTitle || "").trim();
  const biography = String(input.biography || "").trim();
  const sex =
    input.sex === "male" || input.sex === "female" || input.sex === "unknown"
      ? input.sex
      : detail.sex || "unknown";
  const isLiving = input.isLiving !== false;
  const birthYear = parseOptionalYear(input.birthYear);
  const deathYear = isLiving ? null : parseOptionalYear(input.deathYear);

  const payload = {
    version,
    person: {
      sex,
      surname: surname || null,
      birthYear,
      deathYear,
      isLiving,
      generationWord: generationWord || null,
      relationTitle: relationTitle || null,
      biography: biography || null,
    },
  };

  const namesList = Array.isArray(detail.names) ? detail.names : [];
  const primaryName = namesList.find((n) => n && n.isPrimary) || namesList[0];
  if (
    displayName &&
    primaryName &&
    primaryName.id &&
    displayName !== detail.displayName
  ) {
    payload.names = {
      update: [{ id: primaryName.id, value: displayName }],
    };
  }
  return payload;
}

/**
 * 构造 POST /api/v1/projects/:projectId/relatives 请求体。
 */
function buildCreateRelativePayload(
  anchorPersonId,
  relationRole,
  form,
  lineageId,
) {
  const input = form || {};
  const displayName = String(input.displayName || "").trim();
  if (!anchorPersonId) {
    throw new Error("missing_anchor_person_id");
  }
  if (!displayName) {
    throw new Error("missing_display_name");
  }

  let direction = "other_to_new";
  let kind = "biological_parent";
  let defaultSex = "unknown";
  if (relationRole === "father") {
    direction = "new_to_other";
    kind = "biological_parent";
    defaultSex = "male";
  } else if (relationRole === "mother") {
    direction = "new_to_other";
    kind = "biological_parent";
    defaultSex = "female";
  } else if (relationRole === "spouse") {
    direction = "new_to_other";
    kind = "spouse";
    defaultSex = "unknown";
  } else if (relationRole === "son") {
    direction = "other_to_new";
    kind = "biological_parent";
    defaultSex = "male";
  } else if (relationRole === "daughter") {
    direction = "other_to_new";
    kind = "biological_parent";
    defaultSex = "female";
  } else {
    throw new Error(`unsupported_relation_role:${relationRole}`);
  }

  const sex =
    input.sex === "male" || input.sex === "female" || input.sex === "unknown"
      ? input.sex
      : defaultSex;
  const isLiving = input.isLiving !== false;
  const person = {
    displayName,
    sex,
    isLiving,
  };
  if (lineageId) person.lineageId = lineageId;
  const surname = String(input.surname || "").trim();
  if (surname) person.surname = surname;
  const generationWord = String(input.generationWord || "").trim();
  if (generationWord) person.generationWord = generationWord;
  const relationTitle = String(input.relationTitle || "").trim();
  if (relationTitle) person.relationTitle = relationTitle;
  const biography = String(input.biography || "").trim();
  if (biography) person.biography = biography;
  const birthYear = parseOptionalYear(input.birthYear);
  if (birthYear !== null) person.birthYear = birthYear;
  const deathYear = isLiving ? null : parseOptionalYear(input.deathYear);
  if (deathYear !== null) person.deathYear = deathYear;

  return {
    anchorPersonId,
    person,
    relations: [{ direction, kind }],
  };
}

/**
 * 构造空谱系添加始祖（POST /api/v1/projects/:projectId/persons）请求体，统一复用年份区间校验。
 */
function buildCreateProgenitorPayload(lineageId, form) {
  const input = form || {};
  const displayName = String(input.displayName || "").trim();
  if (!displayName) {
    throw new Error("missing_display_name");
  }
  const sex =
    input.sex === "male" || input.sex === "female" || input.sex === "unknown"
      ? input.sex
      : "male";
  const isLiving = input.isLiving !== false;
  const body = {
    displayName,
    sex,
    isLiving,
  };
  if (lineageId) body.lineageId = lineageId;
  const surname = String(input.surname || "").trim();
  if (surname) body.surname = surname;
  const generationWord = String(input.generationWord || "").trim();
  if (generationWord) body.generationWord = generationWord;
  const relationTitle = String(input.relationTitle || "").trim();
  if (relationTitle) body.relationTitle = relationTitle;
  const biography = String(input.biography || "").trim();
  if (biography) body.biography = biography;
  const birthYear = parseOptionalYear(input.birthYear);
  if (birthYear !== null) body.birthYear = birthYear;
  const deathYear = isLiving ? null : parseOptionalYear(input.deathYear);
  if (deathYear !== null) body.deathYear = deathYear;
  return body;
}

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

function createInitialSessionState() {
  return {
    authState: "loading",
    loadingTree: false,
    errorMsg: "",

    projects: [],
    activeProject: null,
    myRole: "viewer",
    canAddPerson: false,

    lineages: [],
    lineageIndex: 0,
    activeLineage: null,

    boundPerson: null,
    canLocateSelf: false,

    viewMode: "vertical",
    hasMoreAncestors: false,
    hasMoreDescendants: false,
    focusPersonId: "",

    searchKeyword: "",
    searchResults: [],
    searching: false,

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
    canBindAsMe: false,
    canEditDetail: false,
    canEditFullDetail: false,
    canAddDetailRelative: false,
    isEditingSelfOnly: false,
    bindingSubmitting: false,

    inlineEditorVisible: false,
    inlineEditorMode: "",
    inlineEditorTitle: "",
    inlineEditorCanDelete: false,
    inlineEditorSubmitting: false,
    inlineEditorForm: {},
    inlineBasicInfoCategories: INLINE_BASIC_INFO_CATEGORIES,
    inlineEventTypeOptions: INLINE_EVENT_TYPE_OPTIONS,

    bindSmsMode: false,
    bindSmsCode: "",
    bindSmsSending: false,
    bindSmsCooldown: 0,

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

/**
 * 创建小程序谱系图深会话实例。
 */
function createMiniProgramLineageSession(deps) {
  const transport = deps.transport;
  const storage = deps.storage;
  const clock = deps.clock || {
    now: () => Date.now(),
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
    setInterval: (fn, ms) => setInterval(fn, ms),
    clearInterval: (id) => clearInterval(id),
  };
  const apiBaseUrl = typeof deps.apiBaseUrl === "string" ? deps.apiBaseUrl : "";
  const onChange = deps.onChange || (() => {});
  const onLayout = deps.onLayout || (() => {});
  const onToast = deps.onToast || (() => {});

  const state = createInitialSessionState();

  let rawPersons = [];
  let rawRelations = [];
  let serverGenerations = null;
  let personMap = {};
  let topology = null;
  let generationMap = {};
  let foldState = {
    visibleRootId: null,
    collapsedPersonIds: new Set(),
    preset: "full",
  };
  let editPersonDetail = null;
  let detailFullPerson = null;
  let detailExtrasSeq = 0;

  let searchTimer = null;
  let searchSeq = 0;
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

  function patchState(patch) {
    Object.assign(state, patch);
    onChange(patch);
  }

  function resetGraphCache() {
    rawPersons = [];
    rawRelations = [];
    serverGenerations = null;
    personMap = {};
    topology = null;
    generationMap = {};
    foldState = {
      visibleRootId: null,
      collapsedPersonIds: new Set(),
      preset: "full",
    };
  }

  function clearTimers() {
    if (searchTimer !== null) {
      clock.clearTimeout(searchTimer);
      searchTimer = null;
    }
    if (bindSmsTimer !== null) {
      clock.clearInterval(bindSmsTimer);
      bindSmsTimer = null;
    }
  }

  function resolveClanSurname() {
    return (
      (state.activeLineage && state.activeLineage.surname) ||
      (state.activeProject && state.activeProject.surname) ||
      ""
    );
  }

  function resolveMediaBaseUrl() {
    if (!apiBaseUrl || !state.activeProject || !state.activeProject.id) return "";
    return `${apiBaseUrl.replace(/\/+$/, "")}/api/v1/projects/${state.activeProject.id}/media`;
  }

  function applyLayout(
    targetRootId,
    hasMoreAncestors,
    hasMoreDescendants,
    explicitViewMode,
  ) {
    const mode = explicitViewMode || state.viewMode || "vertical";
    const boundPersonId =
      (state.boundPerson && state.boundPerson.personId) || "";
    const layoutOptions = {
      focusPersonId: targetRootId,
      boundPersonId,
      startGeneration:
        (state.activeLineage && state.activeLineage.startGeneration) || 1,
      hasMoreAncestors,
      serverGenerations,
      visibleRootId: foldState.visibleRootId,
      collapsedPersonIds: foldState.collapsedPersonIds,
      // 卡片名与 Web 同口径：谱系姓氏优先，其次家族姓氏（ADR-0071 / ADR-0085）。
      clanSurname: resolveClanSurname(),
      mediaBaseUrl: resolveMediaBaseUrl(),
    };

    const layout =
      mode === "horizontal"
        ? buildHorizontalTreeLayout(rawPersons, rawRelations, layoutOptions)
        : buildTreeLayout(rawPersons, rawRelations, layoutOptions);

    topology = layout.topology || null;
    generationMap = layout.generationMap || {};
    const effectiveHasMoreAncestors = Boolean(
      hasMoreAncestors || layout.hasHiddenAncestors,
    );
    const effectiveHasMoreDescendants = Boolean(
      hasMoreDescendants ||
        (foldState.collapsedPersonIds && foldState.collapsedPersonIds.size > 0),
    );

    patchState({
      viewMode: mode,
      viewScope: foldState.preset,
      visibleRootId: foldState.visibleRootId,
      focusPersonId: targetRootId,
      hasMoreAncestors: effectiveHasMoreAncestors,
      hasMoreDescendants: effectiveHasMoreDescendants,
      canLocateSelf: canLocateSelfInLineage(
        state.boundPerson,
        state.activeLineage,
      ),
      loadingTree: false,
    });

    onLayout({
      layout,
      mode,
      focusPersonId: targetRootId,
      hasMoreAncestors,
      hasMoreDescendants,
    });
    return layout;
  }

  async function bootstrap() {
    const session = await transport.ensureSession();
    if (!session || !session.authenticated) {
      patchState({ authState: "guest", errorMsg: "" });
      return;
    }

    const accountPhone =
      (session &&
        session.user &&
        (session.user.phone || session.user.phoneNumber)) ||
      "";
    patchState({
      authState: "ready",
      errorMsg: "",
      accountPhone,
      accountPhoneMasked: maskPhone(accountPhone),
    });
    try {
      const payload = await transport.get("/api/v1/projects");
      const projects = (payload && payload.items) || [];
      if (projects.length === 0) {
        resetGraphCache();
        patchState({
          projects: [],
          activeProject: null,
          myRole: "viewer",
          canAddPerson: false,
          lineages: [],
          activeLineage: null,
          canLocateSelf: false,
          units: [],
          horizontalRows: [],
          connectors: [],
          floatingRuler: [],
          horizontalRuler: [],
        });
        return;
      }

      const savedProjectId = storage.getActiveProjectId();
      let idx = projects.findIndex((p) => p.id === savedProjectId);
      if (idx < 0) idx = 0;
      const activeProject = projects[idx];
      if (activeProject.id !== savedProjectId) {
        storage.setActiveProjectId(activeProject.id);
      }

      const myRole = activeProject.myRole || "viewer";
      patchState({
        projects,
        activeProject,
        myRole,
        canAddPerson: canAddRelative(myRole),
      });

      await loadProjectContext(activeProject.id);
    } catch (err) {
      if (err && err.code === "UNAUTHORIZED") {
        patchState({ authState: "guest" });
        return;
      }
      patchState({
        errorMsg: (err && err.message) || "加载家族列表失败",
      });
    }
  }

  async function loadProjectContext(projectId) {
    patchState({
      loadingTree: true,
      errorMsg: "",
      searchKeyword: "",
      searchResults: [],
      detailVisible: false,
      editModalVisible: false,
      addModalVisible: false,
    });
    try {
      const [dirPayload, bindingPayload] = await Promise.all([
        transport.get(`/api/v1/projects/${projectId}/lineages`),
        transport
          .get(`/api/v1/projects/${projectId}/person-binding`)
          .catch(() => ({ boundPerson: null })),
      ]);
      const lineages = (dirPayload && dirPayload.lineages) || [];
      const boundPerson =
        (bindingPayload && bindingPayload.boundPerson) || null;
      const suggestedBindPerson =
        (bindingPayload && bindingPayload.suggestedBindPerson) || null;

      if (lineages.length === 0) {
        resetGraphCache();
        patchState({
          lineages: [],
          activeLineage: null,
          boundPerson,
          canLocateSelf: false,
          units: [],
          horizontalRows: [],
          connectors: [],
          floatingRuler: [],
          horizontalRuler: [],
          loadingTree: false,
        });
        return;
      }

      const savedLineageId = storage.getActiveLineageId();
      let lIdx = lineages.findIndex((l) => l.id === savedLineageId);
      if (lIdx < 0 && boundPerson && boundPerson.lineageId) {
        lIdx = lineages.findIndex((l) => l.id === boundPerson.lineageId);
      }
      if (lIdx < 0) lIdx = 0;
      const activeLineage = lineages[lIdx];
      storage.setActiveLineageId(activeLineage.id);

      const canLocate = canLocateSelfInLineage(boundPerson, activeLineage);
      const canDirectBind =
        state.myRole === "owner" ||
        state.myRole === "admin" ||
        state.myRole === "editor";
      const pendingOpen = consumePendingOpenSelfBindWizard(
        readStorageKey,
        writeStorageKey,
        projectId,
      );
      const skipped = hasSkippedSelfBindWizard(readStorageKey, projectId);
      const shouldAutoOpen =
        !boundPerson &&
        lineages.length > 0 &&
        (pendingOpen || (!skipped && !autoOpenedProjects.has(projectId)));

      patchState({
        lineages,
        lineageIndex: lIdx,
        activeLineage,
        boundPerson,
        suggestedBindPerson,
        selfBindCanDirectBind: canDirectBind,
        canLocateSelf: canLocate,
        showUnboundFindBanner: !boundPerson && lineages.length > 0 && !shouldAutoOpen,
        ...(boundPerson ? { selfBindWizardVisible: false } : {}),
      });

      if (shouldAutoOpen) {
        autoOpenedProjects.add(projectId);
        openSelfBindWizard({ preferSuggested: true });
      }

      const preferredRootId = canLocate ? boundPerson.personId : "";
      await loadSubtreeForLineage(
        projectId,
        activeLineage,
        preferredRootId,
        canLocate ? "wufu" : "window",
      );
    } catch (err) {
      if (err && err.code === "UNAUTHORIZED") {
        patchState({ authState: "guest", loadingTree: false });
        return;
      }
      patchState({
        loadingTree: false,
        errorMsg: (err && err.message) || "加载谱系失败",
      });
    }
  }

  async function loadSubtreeForLineage(
    projectId,
    lineage,
    rootPersonId,
    explicitMode,
  ) {
    patchState({ loadingTree: true, errorMsg: "" });
    try {
      const bound = state.boundPerson;
      const useWufu =
        explicitMode === "wufu" ||
        (explicitMode !== "full" &&
          explicitMode !== "window" &&
          Boolean(
            rootPersonId &&
              bound &&
              bound.personId &&
              rootPersonId === bound.personId,
          ));

      // ADR-0092：统一只请求单一轻量全量 `/graph`，五服与展开全部在本地 0ms 渐进折叠完成
      const graph = await transport.get(
        `/api/v1/projects/${projectId}/lineages/${lineage.id}/graph`,
      );
      const persons = (graph && graph.persons) || [];
      const relations = (graph && graph.relations) || [];
      if (persons.length === 0) {
        resetGraphCache();
        patchState({
          units: [],
          horizontalRows: [],
          connectors: [],
          floatingRuler: [],
          horizontalRuler: [],
          loadingTree: false,
        });
        return;
      }

      const startGen = Math.max(1, Number(lineage && lineage.startGeneration) || 1);
      let derivedServerGenerations = null;
      if (Array.isArray(graph && graph.projections) && graph.projections.length > 0) {
        derivedServerGenerations = {};
        for (const proj of graph.projections) {
          if (proj && proj.personId && typeof proj.generation === "number") {
            derivedServerGenerations[proj.personId] = proj.generation + startGen;
          }
        }
      }

      rawPersons = persons;
      rawRelations = relations;
      serverGenerations = derivedServerGenerations;
      personMap = {};
      for (const p of persons) {
        personMap[p.id] = p;
      }

      const resolvedRootId =
        (rootPersonId && personMap[rootPersonId] ? rootPersonId : "") ||
        (persons[0] && persons[0].id) ||
        "";

      // 仅构建轻量拓扑（不做双次全谱布局）以计算初始渐进折叠预设（五服视角 / 全谱视角）
      const previewTopology = buildCoreTopologyForLayout(rawPersons, rawRelations, {
        startGeneration: startGen,
        serverGenerations,
      });
      if (previewTopology) {
        if (useWufu && resolvedRootId) {
          foldState = computeWufuPreset(previewTopology, resolvedRootId);
        } else if (explicitMode === "full") {
          foldState = computeFullPreset(previewTopology, { expandAll: true });
        } else {
          foldState = computeInitialFoldState(
            previewTopology,
            canLocateSelfInLineage(bound, lineage) ? bound.personId : null,
          );
          if (resolvedRootId && !useWufu) {
            foldState = revealPersonByMinimalPath(
              previewTopology,
              foldState,
              resolvedRootId,
            );
          }
        }
      }

      applyLayout(resolvedRootId, false, false);
    } catch (err) {
      if (err && err.code === "UNAUTHORIZED") {
        patchState({ authState: "guest", loadingTree: false });
        return;
      }
      patchState({
        loadingTree: false,
        errorMsg: (err && err.message) || "加载谱系树失败",
      });
    }
  }

  function setViewMode(nextMode) {
    if (rawPersons.length === 0) {
      patchState({ viewMode: nextMode });
      return;
    }
    applyLayout(
      state.focusPersonId,
      state.hasMoreAncestors,
      state.hasMoreDescendants,
      nextMode,
    );
  }

  function toggleViewMode() {
    const nextMode =
      state.viewMode === "horizontal" ? "vertical" : "horizontal";
    setViewMode(nextMode);
  }

  async function selectLineageByIndex(idx) {
    const lineage = state.lineages[idx];
    if (!lineage || !state.activeProject) return;
    storage.setActiveLineageId(lineage.id);
    const canLocate = canLocateSelfInLineage(state.boundPerson, lineage);
    patchState({
      lineageIndex: idx,
      activeLineage: lineage,
      canLocateSelf: canLocate,
      searchKeyword: "",
      searchResults: [],
      detailVisible: false,
      editModalVisible: false,
      addModalVisible: false,
    });
    const preferredRootId = canLocate ? state.boundPerson.personId : "";
    await loadSubtreeForLineage(
      state.activeProject.id,
      lineage,
      preferredRootId,
      canLocate ? "wufu" : "window",
    );
  }

  async function runSearch(keyword) {
    if (!state.activeProject) return;
    const seq = ++searchSeq;
    patchState({ searching: true });
    try {
      const res = await transport.get(
        `/api/v1/projects/${state.activeProject.id}/persons`,
        { q: keyword, limit: 12 },
      );
      if (seq !== searchSeq) return;
      patchState({
        searchResults: (res && res.persons) || [],
        searching: false,
      });
    } catch (_) {
      if (seq !== searchSeq) return;
      patchState({ searchResults: [], searching: false });
    }
  }

  function inputSearch(rawKeyword) {
    const keyword = String(rawKeyword || "").trim();
    patchState({ searchKeyword: keyword });
    if (searchTimer !== null) {
      clock.clearTimeout(searchTimer);
      searchTimer = null;
    }
    if (!keyword) {
      searchSeq += 1;
      patchState({ searchResults: [], searching: false });
      return;
    }
    searchTimer = clock.setTimeout(() => {
      searchTimer = null;
      runSearch(keyword);
    }, 280);
  }

  function clearSearch() {
    if (searchTimer !== null) {
      clock.clearTimeout(searchTimer);
      searchTimer = null;
    }
    searchSeq += 1;
    patchState({ searchKeyword: "", searchResults: [], searching: false });
  }

  async function selectSearchResult({ personId, targetLineageId }) {
    if (!personId || !state.activeProject) return;

    let lineage = state.activeLineage;
    if (targetLineageId && (!lineage || lineage.id !== targetLineageId)) {
      const lIdx = state.lineages.findIndex((l) => l.id === targetLineageId);
      if (lIdx >= 0) {
        lineage = state.lineages[lIdx];
        storage.setActiveLineageId(lineage.id);
        patchState({
          lineageIndex: lIdx,
          activeLineage: lineage,
          canLocateSelf: canLocateSelfInLineage(state.boundPerson, lineage),
        });
      }
    }
    if (!lineage) return;

    patchState({ searchResults: [] });
    // ADR-0092：同谱系内命中人物直接按最小路径本地 0ms 展开定位，不重拉网络
    if (
      state.activeLineage &&
      state.activeLineage.id === lineage.id &&
      personMap[personId] &&
      topology
    ) {
      foldState = revealPersonByMinimalPath(topology, foldState, personId);
      applyLayout(personId, false, false);
      openPersonDetail(personId);
      return;
    }
    await loadSubtreeForLineage(
      state.activeProject.id,
      lineage,
      personId,
      "window",
    );
    openPersonDetail(personId);
  }

  async function locateSelf() {
    const bound = state.boundPerson;
    const lineage = state.activeLineage;
    if (!canLocateSelfInLineage(bound, lineage) || !state.activeProject) {
      return;
    }
    // ADR-0092：同谱系内 0ms 按最小路径展开并聚焦本人，保留用户已展开的分支
    if (personMap[bound.personId] && topology) {
      foldState = revealPersonByMinimalPath(topology, foldState, bound.personId);
      applyLayout(bound.personId, false, false);
      return;
    }
    await loadSubtreeForLineage(
      state.activeProject.id,
      lineage,
      bound.personId,
      "wufu",
    );
  }

  function toggleCollapse(personId) {
    if (!personId || !topology) return;
    const next = new Set(foldState.collapsedPersonIds);
    if (next.has(personId)) next.delete(personId);
    else next.add(personId);
    foldState = {
      visibleRootId: foldState.visibleRootId,
      collapsedPersonIds: next,
      preset: "custom",
    };
    applyLayout(state.focusPersonId, false, false);
  }

  function expandUpward() {
    if (!topology) return;
    foldState = expandUpwardOneGeneration(topology, foldState);
    applyLayout(state.focusPersonId, false, false);
  }

  function setViewScope(nextScope) {
    if (!topology) return;
    const bound = state.boundPerson;
    if (nextScope === "wufu" && bound && personMap[bound.personId]) {
      foldState = computeWufuPreset(topology, bound.personId);
      applyLayout(bound.personId, false, false);
      return;
    }
    foldState = computeFullPreset(topology, { expandAll: true });
    applyLayout(state.focusPersonId, false, false);
  }

  function expandAll() {
    if (!topology) return;
    foldState = computeFullPreset(topology, { expandAll: true });
    applyLayout(state.focusPersonId, false, false);
  }

  function resetFoldState() {
    if (!topology) return;
    const bound = state.boundPerson;
    const selfInLineage =
      canLocateSelfInLineage(bound, state.activeLineage) &&
      bound &&
      personMap[bound.personId]
        ? bound.personId
        : null;
    foldState = computeInitialFoldState(topology, selfInLineage);
    const focusTarget =
      selfInLineage ||
      (rawPersons[0] && rawPersons[0].id) ||
      state.focusPersonId;
    applyLayout(focusTarget, false, false);
  }

  function selectFamilyMember(memberId) {
    if (!memberId || !personMap[memberId]) return false;
    if (topology) {
      foldState = revealPersonByMinimalPath(topology, foldState, memberId);
      applyLayout(memberId, false, false);
    }
    return openPersonDetail(memberId);
  }

  function openPersonDetail(personId) {
    const person = personMap[personId];
    if (!person) return false;
    const clanSurname = resolveClanSurname();
    const isAttachedSpouse = topology
      ? isAttachedSpouseNode(topology, personId)
      : false;
    const { displayName: detailDisplayName } = resolveCardName(
      person,
      isAttachedSpouse,
      clanSurname,
    );
    const gen = generationMap[personId];
    const generationLabel = gen ? formatGenerationLabel(gen) : "";
    const boundId = (state.boundPerson && state.boundPerson.personId) || "";
    const kinshipResult =
      boundId && topology
        ? computeKinshipTitle({
            graphIndex: topology,
            personsById: topology.personById,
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
    const family = buildPersonFamilyGroups(personId, topology, clanSurname, [], rawRelations);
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
        persons: rawPersons,
        relations: rawRelations,
        clanSurname: resolveClanSurname(),
        topology,
      });
      const attributes = buildPersonDetailAttributes(full);
      const updatedFamily = buildPersonFamilyGroups(
        personId,
        topology,
        resolveClanSurname(),
        full.events || [],
        rawRelations,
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
      const photos = buildDetailPhotoRows(full, mediaItems, resolveMediaBaseUrl());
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
    detailFullPerson = null;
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
    await loadSubtreeForLineage(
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
    if (!state.detailPerson || !state.canEditDetail) return;
    if (
      state.isEditingSelfOnly &&
      !["name", "gender", "birth", "biography"].includes(mode)
    ) {
      return;
    }
    const full = (await ensureDetailFullPerson()) || state.detailPerson;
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
      title = "编辑行传";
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

  function closeBindSmsModal() {
    patchState({ bindSmsMode: false, bindSmsCode: "" });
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
      const cat = INLINE_BASIC_INFO_CATEGORIES[Number(value)] || INLINE_BASIC_INFO_CATEGORIES[0];
      next.group = cat.group;
      next.code = cat.code;
    } else if (field === "eventTypeIndex") {
      const opt = INLINE_EVENT_TYPE_OPTIONS[Number(value)] || INLINE_EVENT_TYPE_OPTIONS[0];
      next.eventType = opt.code;
    }
    patchState({ inlineEditorForm: next });
  }

  async function submitInlineEditor(isDelete) {
    const project = state.activeProject;
    const lineage = state.activeLineage;
    const person = state.detailPerson;
    if (!project || !lineage || !person || state.inlineEditorSubmitting) return;
    const full = (await ensureDetailFullPerson()) || person;
    patchState({ inlineEditorSubmitting: true });
    try {
      const payload = buildInlineAggregatePayload(
        full,
        state.inlineEditorMode,
        state.inlineEditorForm,
        { isViewerSelf: state.isEditingSelfOnly, isDelete: Boolean(isDelete) },
      );
      await transport.mutate(
        "PUT",
        `/api/v1/projects/${project.id}/persons/${person.id}/aggregate`,
        payload,
      );
      closeInlineEditor();
      onToast({ title: isDelete ? "已删除" : "已保存", icon: "success" });
      await loadSubtreeForLineage(
        project.id,
        lineage,
        state.focusPersonId || person.id,
      );
      if (personMap[person.id]) {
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
      const full = (res && res.person) || person;
      editPersonDetail = full;
      patchState({
        editLoading: false,
        editForm: toEditForm(full),
      });
    } catch (err) {
      editPersonDetail = null;
      patchState({ editLoading: false, editLoadFailed: true });
      onToast({
        title: (err && err.message) || "加载最新资料失败，请关闭重试",
        icon: "none",
      });
    }
  }

  function closeEditModal() {
    patchState({ editModalVisible: false, editSubmitting: false });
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
      const payload = buildEditPersonAggregatePayload(detail, state.editForm);
      await transport.mutate(
        "PUT",
        `/api/v1/projects/${project.id}/persons/${detail.id}/aggregate`,
        payload,
      );
      patchState({ editModalVisible: false, editSubmitting: false });
      onToast({ title: "资料已保存", icon: "success" });
      await loadSubtreeForLineage(
        project.id,
        lineage,
        state.focusPersonId || detail.id,
      );
      if (personMap[detail.id]) {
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
        const body = buildCreateProgenitorPayload(lineage.id, state.addForm);
        const res = await transport.mutate(
          "POST",
          `/api/v1/projects/${project.id}/persons`,
          body,
        );
        focusId = (res && res.person && res.person.id) || focusId;
      } else {
        const anchor = state.detailPerson;
        if (!anchor) {
          patchState({ addSubmitting: false });
          return;
        }
        const payload = buildCreateRelativePayload(
          anchor.id,
          state.addRelativeRole,
          state.addForm,
          lineage.id,
        );
        await transport.mutate(
          "POST",
          `/api/v1/projects/${project.id}/relatives`,
          payload,
        );
        focusId = anchor.id;
      }

      patchState({
        addModalVisible: false,
        addSubmitting: false,
        detailVisible: false,
      });
      onToast({ title: "添加成功", icon: "success" });
      await loadSubtreeForLineage(project.id, lineage, focusId);
    } catch (err) {
      patchState({ addSubmitting: false });
      onToast({
        title: (err && err.message) || "添加失败，请重试",
        icon: "none",
      });
    }
  }

  // ---- Self Binding & SMS Cooldown Flow (ADR-0077) ----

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
    const editable = canEditPerson(state.myRole, resolved, person.id);
    patchState({
      boundPerson: resolved,
      canLocateSelf: canLocate,
      canBindAsMe: false,
      canEditDetail: editable,
      isEditingSelfOnly: state.myRole === "viewer" && editable,
      detailKinship: "本人",
      detailIsSelf: true,
      bindingSubmitting: false,
      bindSmsMode: false,
      bindSmsCode: "",
    });
    onToast({ title: "已绑定为本人", icon: "success" });
    if (state.activeProject && state.activeLineage && canLocate) {
      await loadSubtreeForLineage(
        state.activeProject.id,
        state.activeLineage,
        resolved.personId,
        "wufu",
      );
    } else {
      applyLayout(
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

    patchState({
      selfBindExpandedMap: {
        ...prevMap,
        [personId]: { loading: true, open: true, error: "", children: [] },
      },
    });
    try {
      const qs = buildCandidatesQueryString({ parentId: personId, limit: 20 });
      const res = await transport.get(
        `/api/v1/projects/${project.id}/person-binding/candidates${qs}`,
      );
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
        code === "BAD_REQUEST" ||
        code === "CONFLICT" ||
        /手机|预留|不一致|未留|匹配/.test(msg);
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
        storage.setActiveLineageId(targetLineage.id);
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
        await loadSubtreeForLineage(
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

    storage.setActiveLineageId(targetLineage.id);
    patchState({
      selfBindWizardVisible: false,
      showUnboundFindBanner: !state.boundPerson,
      ...(targetIdx >= 0
        ? { lineageIndex: targetIdx, activeLineage: targetLineage }
        : {}),
    });
    await loadSubtreeForLineage(project.id, targetLineage, personId, "window");
    onToast({ title: "已定位到该族人位置", icon: "none" });
  }

  function getSelfBindAdminCopyText() {
    return buildAdminContactCopyText(state.selfBindSelected);
  }

  function getSelfBindUnlistedCopyText() {
    return buildUnlistedProfileCopyText(state.selfBindDraft);
  }

  return {
    getState: () => state,
    hasPerson: (personId) => Boolean(personMap[personId]),
    hasGraph: () => rawPersons.length > 0,
    getGeneration: (personId) => generationMap[personId] || null,
    dispose: clearTimers,

    bootstrap,
    loadProjectContext,
    loadSubtreeForLineage,
    selectLineageByIndex,
    setViewMode,
    toggleViewMode,
    setViewScope,
    expandAll,
    resetFoldState,
    selectFamilyMember,
    toggleCollapse,
    expandUpward,

    inputSearch,
    clearSearch,
    selectSearchResult,
    locateSelf,

    openPersonDetail,
    closeDetail,
    retryDetailExtras,
    recenterOnDetail,

    openInlineEditor,
    closeBindSmsModal,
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
  SEX_LABELS,
  RELATIVE_ROLES,
  SEX_OPTIONS,
  canLocateSelfInLineage,
  canEditPerson,
  canAddRelative,
  INLINE_BASIC_INFO_CATEGORIES,
  INLINE_EVENT_TYPE_OPTIONS,
  buildDetailVitals,
  buildInlineAggregatePayload,
  buildEditPersonAggregatePayload,
  buildCreateRelativePayload,
  buildCreateProgenitorPayload,
  createInitialSessionState,
  createMiniProgramLineageSession,
};
