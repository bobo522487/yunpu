import { composeDisplayName } from "./display";
import {
  buildCreatePersonBody,
  buildEventMutationOps,
  buildPrimaryNameOps,
  computeNextBiographyManual,
  extractYearFromDateText,
  normalizeSex,
  parseOptionalYear,
  RELATIVE_ROLE_DEFAULTS,
  resolveCurrentBiographyManual,
  resolveVersion,
} from "./personCommandHelpers";
import type {
  BiographySaveCommandOptions,
  BuildCreateProgenitorCommandInput,
  BuildCreateRelativeCommandInput,
  CoreCreatePersonPayload,
  CoreCreateRelativePayload,
  CoreCreateRelativeRelationPayload,
  CorePersonAggregatePatch,
  CorePersonAttributeCreateInput,
  CorePersonAttributeUpdateInput,
  CorePersonCommandTarget,
  CorePersonScalarPatch,
  CoreRelativeRole,
  CoreUpdatePersonAggregatePayload,
  EditPersonAggregateForm,
  EditPersonAggregateOptions,
  InlinePersonEditForm,
  InlinePersonEditMode,
  InlinePersonEditOptions,
  PersonCommandResult,
  VitalNameCommandInput,
  VitalNameCommandOptions,
} from "./personCommandTypes";
import type { CoreSex } from "./types";

/** 构造姓名（及可选字辈/排行/性别/在世）聚合更新载荷，统一主名创建与 surname 同步。 */
export function buildVitalNameCommand(
  person:
    | Pick<CorePersonCommandTarget, "names" | "displayName" | "surname">
    | null
    | undefined,
  input: VitalNameCommandInput,
  opts?: VitalNameCommandOptions,
): PersonCommandResult<CorePersonAggregatePatch> {
  const cleanDisplayName = String(input.displayName ?? "").trim();
  const cleanName = String(input.name ?? "").trim();
  const cleanSurname = String(input.surname ?? "").trim();

  if (!cleanDisplayName && !cleanName && !cleanSurname) {
    return {
      ok: false,
      code: "missing_display_name",
      message: opts?.emptyNameMessage ?? "请填写姓氏或名字",
    };
  }

  const displayName =
    cleanDisplayName ||
    composeDisplayName(cleanSurname || undefined, cleanName || cleanSurname);

  const personPatch: CorePersonScalarPatch = {
    surname: cleanSurname || null,
  };
  if (input.sex !== undefined) {
    personPatch.sex = normalizeSex(input.sex);
  }
  if (input.isLiving !== undefined) {
    personPatch.isLiving = input.isLiving;
  }
  if (input.generationWord !== undefined) {
    personPatch.generationWord =
      String(input.generationWord ?? "").trim() || null;
  }
  if (input.relationTitle !== undefined) {
    personPatch.relationTitle =
      String(input.relationTitle ?? "").trim() || null;
  }

  const payload: CorePersonAggregatePatch = { person: personPatch };
  const nameOps = buildPrimaryNameOps(person, displayName, cleanSurname, {
    isViewerSelf: opts?.isViewerSelf,
  });
  if (nameOps) {
    payload.names = nameOps;
  }

  return { ok: true, payload };
}

/** 构造性别聚合更新载荷。 */
export function buildVitalGenderCommand(
  sex: CoreSex | string,
): PersonCommandResult<CorePersonAggregatePatch> {
  return {
    ok: true,
    payload: {
      person: { sex: normalizeSex(sex, "unknown") },
    },
  };
}

/** 构造传记保存聚合更新载荷，显式写入 biographyManual；无变更返回 `{ ok: true, payload: null }`。 */
export function buildBiographySaveCommand(
  person:
    | Pick<CorePersonCommandTarget, "biography" | "biographyManual" | "extras">
    | null
    | undefined,
  draft: string | null | undefined,
  opts?: BiographySaveCommandOptions,
): PersonCommandResult<CorePersonAggregatePatch | null> {
  const trimmed = String(draft ?? "").trim();
  const isManual = computeNextBiographyManual(trimmed, opts?.autoBiography);
  const currentManual = resolveCurrentBiographyManual(person);

  if (
    trimmed === (person?.biography?.trim() ?? "") &&
    isManual === currentManual
  ) {
    return { ok: true, payload: null };
  }

  return {
    ok: true,
    payload: {
      person: {
        biography: trimmed || null,
        biographyManual: isManual,
      },
    },
  };
}

/**
 * 构造就地编辑 PUT /persons/:id/aggregate 请求体（ADR-0093 §6 / ADR-0097 §1）。
 * 无变更（如未修改传记）返回 `{ ok: true, payload: null }`；校验失败或违反 viewerSelf 白名单返回 `{ ok: false, code, message }`。
 */
export function buildInlinePersonAggregateCommand(
  fullPerson: CorePersonCommandTarget | null | undefined,
  mode: InlinePersonEditMode,
  form: InlinePersonEditForm | null | undefined,
  opts?: InlinePersonEditOptions,
): PersonCommandResult<CoreUpdatePersonAggregatePayload | null> {
  const detail = fullPerson ?? {};
  const input = form ?? {};
  const options = opts ?? {};
  const version = resolveVersion(detail.version);
  const isViewerSelf = Boolean(options.isViewerSelf);

  if (mode === "name") {
    const displayName = String(input.displayName ?? "").trim();
    if (!displayName) {
      return {
        ok: false,
        code: "missing_display_name",
        message: "请输入姓名",
      };
    }
    const cleanSurname = String(input.surname ?? "").trim();
    const payload: CoreUpdatePersonAggregatePayload = {
      version,
      person: {
        surname: cleanSurname || null,
        generationWord: String(input.generationWord ?? "").trim() || null,
        relationTitle: String(input.relationTitle ?? "").trim() || null,
      },
    };
    const nameOps = buildPrimaryNameOps(detail, displayName, cleanSurname, {
      isViewerSelf,
      onlyIfChanged: true,
    });
    if (nameOps) payload.names = nameOps;
    return { ok: true, payload };
  }

  if (mode === "gender") {
    const genderResult = buildVitalGenderCommand(input.sex ?? "unknown");
    if (!genderResult.ok) return genderResult;
    return {
      ok: true,
      payload: { version, ...genderResult.payload },
    };
  }

  if (mode === "biography") {
    const bioResult = buildBiographySaveCommand(detail, input.biography ?? "", {
      autoBiography: options.autoBiography,
    });
    if (!bioResult.ok) return bioResult;
    if (bioResult.payload === null) {
      return { ok: true, payload: null };
    }
    return {
      ok: true,
      payload: { version, ...bioResult.payload },
    };
  }

  if (mode === "birth") {
    const dateText = String(input.dateText ?? "").trim();
    const placeText = String(input.placeText ?? "").trim();
    const descText = String(input.descText ?? "").trim();
    const parsedYear = extractYearFromDateText(dateText);
    if (isViewerSelf) {
      return {
        ok: true,
        payload: { version, person: { birthYear: parsedYear } },
      };
    }
    const existingId = String(input.eventId ?? "").trim();
    const payload: CoreUpdatePersonAggregatePayload = {
      version,
      person: { birthYear: parsedYear },
    };
    const eventOps = buildEventMutationOps(
      "birth",
      existingId,
      dateText,
      placeText,
      descText,
    );
    if (eventOps) payload.events = eventOps;
    return { ok: true, payload };
  }

  if (mode === "death") {
    const isLiving = input.isLiving !== false;
    if (isViewerSelf) {
      const parsedYear = isLiving
        ? null
        : extractYearFromDateText(String(input.dateText ?? "").trim());
      return {
        ok: true,
        payload: { version, person: { isLiving, deathYear: parsedYear } },
      };
    }
    const events = Array.isArray(detail.events) ? detail.events : [];
    const deathEv = events.find((e) => e && e.type === "death");
    const burialAndCremationIds = events
      .filter(
        (e) =>
          e &&
          (e.type === "burial" ||
            e.type === "reburial" ||
            e.type === "cremation"),
      )
      .map((e) => e.id);
    if (isLiving) {
      const deleteIds = [deathEv?.id, ...burialAndCremationIds].filter(
        (id): id is string => Boolean(id),
      );
      const payload: CoreUpdatePersonAggregatePayload = {
        version,
        person: { isLiving: true, deathYear: null },
      };
      if (deleteIds.length > 0) payload.events = { deleteIds };
      return { ok: true, payload };
    }
    const dateText = String(input.dateText ?? "").trim();
    const placeText = String(input.placeText ?? "").trim();
    const descText = String(input.descText ?? "").trim();
    const parsedYear = extractYearFromDateText(dateText);
    const payload: CoreUpdatePersonAggregatePayload = {
      version,
      person: { isLiving: false, deathYear: parsedYear },
    };
    const existingId = String(input.eventId ?? deathEv?.id ?? "").trim();
    const eventOps = buildEventMutationOps(
      "death",
      existingId,
      dateText,
      placeText,
      descText,
    );
    if (eventOps) payload.events = eventOps;
    return { ok: true, payload };
  }

  if (
    isViewerSelf &&
    (mode === "burial" || mode === "basicInfo" || mode === "event")
  ) {
    return {
      ok: false,
      code: "viewer_self_restricted",
      message: "仅支持编辑本人基础资料",
    };
  }

  if (mode === "burial") {
    const existingId = String(input.eventId ?? "").trim();
    if (options.isDelete) {
      if (!existingId) {
        return {
          ok: false,
          code: "missing_record_id",
          message: "无可删除的安葬记录",
        };
      }
      return {
        ok: true,
        payload: { version, events: { deleteIds: [existingId] } },
      };
    }
    const dateText = String(input.dateText ?? "").trim();
    const placeText = String(input.placeText ?? "").trim();
    const descText = String(input.descText ?? "").trim();
    if (!dateText && !placeText && !descText) {
      if (existingId) {
        return {
          ok: true,
          payload: { version, events: { deleteIds: [existingId] } },
        };
      }
      return {
        ok: false,
        code: "missing_event_content",
        message: "请填写安葬时间、地点或说明",
      };
    }
    const eventOps = buildEventMutationOps(
      "burial",
      existingId,
      dateText,
      placeText,
      descText,
    );
    return {
      ok: true,
      payload: {
        version,
        ...(eventOps ? { events: eventOps } : {}),
      },
    };
  }

  if (mode === "basicInfo") {
    const group = input.group === "name" ? "name" : "attribute";
    const rawId = String(input.rawId ?? "").trim();
    if (options.isDelete) {
      if (!rawId) {
        return {
          ok: false,
          code: "missing_record_id",
          message: "无可删除的记录",
        };
      }
      return {
        ok: true,
        payload:
          group === "name"
            ? { version, names: { deleteIds: [rawId] } }
            : { version, attributes: { deleteIds: [rawId] } },
      };
    }
    const value = String(input.value ?? "").trim();
    if (!value) {
      return {
        ok: false,
        code: "missing_value",
        message: "请填写内容",
      };
    }
    const code = String(
      input.code || (group === "name" ? "courtesy" : "custom"),
    ).trim();
    const customLabel = String(input.customLabel ?? "").trim();
    if (group === "name") {
      if (rawId) {
        return {
          ok: true,
          payload: {
            version,
            names: {
              update: [
                {
                  id: rawId,
                  kind: code,
                  value,
                  ...(customLabel ? { label: customLabel } : {}),
                },
              ],
            },
          },
        };
      }
      return {
        ok: true,
        payload: {
          version,
          names: {
            create: [
              {
                kind: code,
                value,
                ...(customLabel ? { label: customLabel } : {}),
                isPrimary: false,
              },
            ],
          },
        },
      };
    }
    if (code === "custom" && !customLabel) {
      return {
        ok: false,
        code: "missing_custom_label",
        message: "请填写自定义资料名称",
      };
    }
    if (rawId) {
      const patch: CorePersonAttributeUpdateInput = { id: rawId, value };
      if (code === "custom") patch.label = customLabel;
      return {
        ok: true,
        payload: { version, attributes: { update: [patch] } },
      };
    }
    const createItem: CorePersonAttributeCreateInput = { kind: code, value };
    if (code === "custom") createItem.label = customLabel;
    return {
      ok: true,
      payload: { version, attributes: { create: [createItem] } },
    };
  }

  if (mode === "event") {
    const eventId = String(input.eventId ?? "").trim();
    if (options.isDelete) {
      if (!eventId) {
        return {
          ok: false,
          code: "missing_record_id",
          message: "无可删除的事件",
        };
      }
      return {
        ok: true,
        payload: { version, events: { deleteIds: [eventId] } },
      };
    }
    const eventType = String(input.eventType || "career").trim();
    const dateText = String(input.dateText ?? "").trim();
    const placeText = String(input.placeText ?? "").trim();
    const descText = String(input.descText ?? "").trim();
    if (!dateText && !placeText && !descText) {
      return {
        ok: false,
        code: "missing_event_content",
        message: "请至少填写时间、地点或事件描述之一",
      };
    }
    const eventOps = buildEventMutationOps(
      eventType,
      eventId,
      dateText,
      placeText,
      descText,
      true,
    );
    return {
      ok: true,
      payload: {
        version,
        ...(eventOps ? { events: eventOps } : {}),
      },
    };
  }

  return {
    ok: false,
    code: "unsupported_edit_mode",
    message: "不支持的编辑模式",
  };
}

/**
 * 构造全量编辑 PUT /persons/:id/aggregate 请求体。
 * 同步写入 surname、主名自动补建（非 viewerSelf）及显式 biographyManual。
 */
export function buildEditPersonAggregateCommand(
  personDetail: CorePersonCommandTarget | null | undefined,
  form: EditPersonAggregateForm | null | undefined,
  opts?: EditPersonAggregateOptions,
): PersonCommandResult<CoreUpdatePersonAggregatePayload> {
  const detail = personDetail ?? {};
  const input = form ?? {};
  const options = opts ?? {};
  const version = resolveVersion(detail.version);
  const displayName = String(input.displayName ?? "").trim();
  if (!displayName) {
    return {
      ok: false,
      code: "missing_display_name",
      message: "请输入姓名",
    };
  }

  const surname = String(input.surname ?? "").trim();
  const generationWord = String(input.generationWord ?? "").trim();
  const relationTitle = String(input.relationTitle ?? "").trim();
  const biography = String(input.biography ?? "").trim();
  const biographyManual = computeNextBiographyManual(
    biography,
    options.autoBiography,
  );
  const fallbackSex = normalizeSex(detail.sex, "unknown");
  const sex = normalizeSex(input.sex, fallbackSex);
  const isLiving = input.isLiving !== false;
  const birthYear = parseOptionalYear(input.birthYear);
  const deathYear = isLiving ? null : parseOptionalYear(input.deathYear);

  const payload: CoreUpdatePersonAggregatePayload = {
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
      biographyManual,
    },
  };

  const nameOps = buildPrimaryNameOps(detail, displayName, surname, {
    isViewerSelf: options.isViewerSelf,
    onlyIfChanged: true,
  });
  if (nameOps) {
    payload.names = nameOps;
  }

  return { ok: true, payload };
}

/**
 * 构造新增亲属 POST /relatives 请求体。
 * 默认支持 5 基础角色映射，并支持可选 `kind` / `toRoleLabel` 兼容 Web 13 亲属称谓。
 */
export function buildCreateRelativeCommand(
  input: BuildCreateRelativeCommandInput,
): PersonCommandResult<CoreCreateRelativePayload> {
  const anchorPersonId = String(input.anchorPersonId ?? "").trim();
  if (!anchorPersonId) {
    return {
      ok: false,
      code: "missing_anchor_person_id",
      message: "缺少关联人物",
    };
  }

  const roleConfig =
    RELATIVE_ROLE_DEFAULTS[input.role as CoreRelativeRole] ?? null;
  if (!roleConfig) {
    return {
      ok: false,
      code: "unsupported_relation_role",
      message: `不支持的亲属关系：${String(input.role)}`,
    };
  }

  const personRes = buildCreatePersonBody(
    input.form,
    roleConfig.defaultSex,
    input.lineageId,
  );
  if (!personRes.ok) return personRes;

  const relation: CoreCreateRelativeRelationPayload = {
    direction: roleConfig.direction,
    kind: input.kind ?? roleConfig.kind,
  };
  const toRoleLabel = String(input.toRoleLabel ?? "").trim();
  if (toRoleLabel) relation.toRoleLabel = toRoleLabel;

  return {
    ok: true,
    payload: {
      anchorPersonId,
      person: personRes.payload,
      relations: [relation],
    },
  };
}

/** 构造空谱系创建始祖 POST /persons 请求体。 */
export function buildCreateProgenitorCommand(
  input: BuildCreateProgenitorCommandInput,
): PersonCommandResult<CoreCreatePersonPayload> {
  return buildCreatePersonBody(input.form, "male", input.lineageId);
}
