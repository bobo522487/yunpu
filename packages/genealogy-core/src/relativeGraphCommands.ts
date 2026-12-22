/**
 * 多边图谱新增亲属与改换父母增量写命令（ADR-0097 §1）。
 *
 * 纯 TypeScript、零外部运行时依赖：
 * - 收敛 Web/小程序共用的多边新增亲属规则（子女双亲、同辈承父、配偶婚仪、父母补偶、生卒葬事件）；
 * - 收敛 `reparentPerson` 父边增量（增/改/删 `relations` diff）；
 * - 透传调用方的结构化日期/地点对象（`CoreOpaqueStructuredJson`），不耦合 `@yunpu/shared`。
 */

import { composeDisplayName } from "./display";
import { normalizeSex } from "./personCommands";
import { resolveRelationKindFromChineseLabel } from "./personDetail";
import type { CoreRelationKind, CoreSex } from "./types";

export type CoreRelativeGraphRelationRole =
  | "child"
  | "spouse"
  | "sibling"
  | "parent";

export type CoreOpaqueStructuredJson = Record<string, unknown>;

export interface CoreRelativeGraphAnchorParent {
  parentId: string;
  roleLabel?: string | null;
  sex?: CoreSex | string | null;
  childrenCount?: number;
  spousesCount?: number;
}

export interface CoreRelativeGraphCommandInput {
  lineageId: string;
  relation: CoreRelativeGraphRelationRole;
  anchor: {
    id: string;
    sex?: CoreSex | string | null;
    isAttachedSpouse: boolean;
    displayName?: string | null;
    parents?: readonly CoreRelativeGraphAnchorParent[];
    childrenCount?: number;
    spousesCount?: number;
  };
  form: {
    surname?: string | null;
    name?: string | null;
    gender: CoreSex | string;
    isLiving: boolean;
    relationType?: string | null;
    fatherRelationType?: string | null;
    motherRelationType?: string | null;
    motherId?: string | null;
    motherChildrenCount?: number;
    birthDate?: CoreOpaqueStructuredJson | null;
    birthPlace?: string | CoreOpaqueStructuredJson | null;
    deathDate?: CoreOpaqueStructuredJson | null;
    deathPlace?: string | CoreOpaqueStructuredJson | null;
    deathCause?: string | null;
    burialPlace?: string | CoreOpaqueStructuredJson | null;
    marriageDate?: CoreOpaqueStructuredJson | null;
    marriagePlace?: string | CoreOpaqueStructuredJson | null;
  };
}

export interface CoreRelativeGraphPersonPayload {
  lineageId: string;
  displayName: string;
  surname?: string;
  sex: CoreSex;
  isLiving: boolean;
}

export interface CoreRelativeGraphRelationItem {
  otherPersonId?: string;
  direction: "new_to_other" | "other_to_new";
  kind: CoreRelationKind;
  fromRoleLabel?: string;
  toRoleLabel?: string;
  sortOrder?: number;
}

export interface CoreRelativeGraphEventItem {
  type: "birth" | "death" | "burial" | "marriage";
  structuredDate?: CoreOpaqueStructuredJson | null;
  place?: string | null;
  structuredPlace?: CoreOpaqueStructuredJson | null;
  cause?: string | null;
  description?: string;
}

export type CoreCreateRelativeGraphResult =
  | {
      mode: "create_relative";
      payload: {
        anchorPersonId: string;
        person: CoreRelativeGraphPersonPayload;
        relations: CoreRelativeGraphRelationItem[];
        events?: CoreRelativeGraphEventItem[];
      };
    }
  | {
      mode: "create_person";
      person: CoreRelativeGraphPersonPayload;
      events: CoreRelativeGraphEventItem[];
    };

export interface CoreParentEdgeDiffTarget {
  relationId: string;
  parentId: string;
  kind: CoreRelationKind;
  toRoleLabel?: string | null;
}

export interface BuildParentEdgeDiffInput {
  childId: string;
  previousParentId: string | null;
  nextParentId: string | null;
  roleLabel?: string | null;
  parentEdges: readonly CoreParentEdgeDiffTarget[];
}

export interface CoreParentEdgeCreateItem {
  fromPersonId: string;
  toPersonId: string;
  kind: CoreRelationKind;
  toRoleLabel?: string;
}

export interface CoreParentEdgeUpdateItem {
  id: string;
  kind: CoreRelationKind;
  toRoleLabel: string | null;
}

export interface CoreParentEdgeDiff {
  create?: CoreParentEdgeCreateItem[];
  update?: CoreParentEdgeUpdateItem[];
  deleteIds?: string[];
}

function trimOrUndefined(value?: string | null): string | undefined {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed ? trimmed : undefined;
}

function trimOrNull(value?: string | null): string | null {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed ? trimmed : null;
}

function buildSpouseRelationItem(
  direction: "new_to_other" | "other_to_new",
  toRoleLabel: string,
  sortOrder = 0,
  otherPersonId?: string,
  fromRoleLabel = "夫",
): CoreRelativeGraphRelationItem {
  return {
    ...(otherPersonId ? { otherPersonId } : {}),
    direction,
    kind: "spouse",
    fromRoleLabel,
    toRoleLabel,
    sortOrder,
  };
}

function toPlaceFields(value?: string | CoreOpaqueStructuredJson | null): {
  place?: string;
  structuredPlace?: CoreOpaqueStructuredJson;
} {
  if (typeof value === "string") {
    const clean = trimOrUndefined(value);
    return clean ? { place: clean } : {};
  }
  return value ? { structuredPlace: value } : {};
}

function collectVitalEvents(
  form: CoreRelativeGraphCommandInput["form"],
): CoreRelativeGraphEventItem[] {
  const events: CoreRelativeGraphEventItem[] = [];
  const birthPlaceFields = toPlaceFields(form.birthPlace);
  if (
    form.birthDate ||
    birthPlaceFields.place ||
    birthPlaceFields.structuredPlace
  ) {
    events.push({
      type: "birth",
      ...(form.birthDate ? { structuredDate: form.birthDate } : {}),
      ...birthPlaceFields,
    });
  }
  if (!form.isLiving) {
    const cleanCause = trimOrUndefined(form.deathCause);
    const deathPlaceFields = toPlaceFields(form.deathPlace);
    if (
      form.deathDate ||
      deathPlaceFields.place ||
      deathPlaceFields.structuredPlace ||
      cleanCause
    ) {
      events.push({
        type: "death",
        ...(form.deathDate ? { structuredDate: form.deathDate } : {}),
        ...deathPlaceFields,
        ...(cleanCause ? { cause: cleanCause } : {}),
      });
    }
    const burialPlaceFields = toPlaceFields(form.burialPlace);
    if (burialPlaceFields.place || burialPlaceFields.structuredPlace) {
      events.push({
        type: "burial",
        ...burialPlaceFields,
      });
    }
  }
  return events;
}

/** 构造带完整图谱关系边与生卒/婚仪事件的「新增亲属」命令或无父孤立同胞兜底命令。 */
export function buildCreateRelativeGraphCommand(
  input: CoreRelativeGraphCommandInput,
): CoreCreateRelativeGraphResult {
  const { lineageId, relation, anchor, form } = input;
  const surname = trimOrUndefined(form.surname);
  const givenName = trimOrUndefined(form.name) ?? "未命名";
  const sex = normalizeSex(form.gender, "unknown");
  const isLiving = form.isLiving;

  const person: CoreRelativeGraphPersonPayload = {
    lineageId,
    displayName: composeDisplayName(surname, givenName),
    ...(surname ? { surname } : {}),
    sex,
    isLiving,
  };

  const vitalEvents = collectVitalEvents(form);
  const anchorParents = anchor.parents ?? [];
  const relations: CoreRelativeGraphRelationItem[] = [];
  const defaultRel = sex === "female" ? "生女" : "生子";

  if (relation === "child") {
    const isAnchorMother = Boolean(
      anchor.sex === "female" && !anchor.isAttachedSpouse,
    );
    const fatherRel =
      form.fatherRelationType || form.relationType || defaultRel;
    const motherRel =
      form.motherRelationType || form.relationType || defaultRel;
    const primaryLabel = isAnchorMother ? motherRel : fatherRel;
    relations.push({
      direction: "other_to_new",
      kind: resolveRelationKindFromChineseLabel(primaryLabel),
      toRoleLabel: primaryLabel,
      sortOrder: anchor.childrenCount ?? 0,
    });
    if (!isAnchorMother && form.motherId) {
      relations.push({
        otherPersonId: form.motherId,
        direction: "other_to_new",
        kind: resolveRelationKindFromChineseLabel(motherRel),
        toRoleLabel: motherRel,
        sortOrder: form.motherChildrenCount ?? 0,
      });
    }
  } else if (relation === "sibling") {
    for (const parentEdge of anchorParents) {
      const label = parentEdge.roleLabel ?? defaultRel;
      relations.push({
        otherPersonId: parentEdge.parentId,
        direction: "other_to_new",
        kind: resolveRelationKindFromChineseLabel(label),
        toRoleLabel: label,
        sortOrder: parentEdge.childrenCount ?? 0,
      });
    }
  } else if (relation === "spouse") {
    relations.push(
      buildSpouseRelationItem(
        "other_to_new",
        sex === "male" ? "丈夫" : sex === "female" ? "妻子" : "配偶",
        anchor.spousesCount ?? 0,
        undefined,
        anchor.sex === "female" ? "妻" : "夫",
      ),
    );
    const marriagePlaceFields = toPlaceFields(form.marriagePlace);
    if (
      form.marriageDate ||
      marriagePlaceFields.place ||
      marriagePlaceFields.structuredPlace
    ) {
      const anchorName = trimOrUndefined(anchor.displayName) ?? "配偶";
      vitalEvents.push({
        type: "marriage",
        structuredDate: form.marriageDate ?? null,
        ...(typeof form.marriagePlace === "string"
          ? { place: marriagePlaceFields.place ?? null }
          : { structuredPlace: marriagePlaceFields.structuredPlace ?? null }),
        description: `与${anchorName}结缡`,
      });
    }
  } else {
    relations.push({
      direction: "new_to_other",
      kind: "biological_parent",
      toRoleLabel: anchor.sex === "female" ? "生女" : "生子",
    });
    const existingFather = anchorParents.find((pe) => pe.sex !== "female");
    const existingMother = anchorParents.find((pe) => pe.sex === "female");
    if (sex === "female" && existingFather) {
      relations.push(
        buildSpouseRelationItem(
          "other_to_new",
          "妻子",
          existingFather.spousesCount ?? 0,
          existingFather.parentId,
        ),
      );
    } else if (sex === "male" && existingMother) {
      relations.push(
        buildSpouseRelationItem(
          "new_to_other",
          "妻子",
          0,
          existingMother.parentId,
        ),
      );
    }
  }

  if (relations.length === 0) {
    return {
      mode: "create_person",
      person,
      events: vitalEvents,
    };
  }

  return {
    mode: "create_relative",
    payload: {
      anchorPersonId: anchor.id,
      person,
      relations,
      ...(vitalEvents.length > 0 ? { events: vitalEvents } : {}),
    },
  };
}

/** 计算改换/清空父母边时 `UpdatePersonAggregateInput.relations` 所需的增量操作；无变化返回 null。 */
export function buildParentEdgeDiff(
  input: BuildParentEdgeDiffInput,
): CoreParentEdgeDiff | null {
  const { childId, previousParentId, nextParentId, roleLabel, parentEdges } =
    input;
  const findEdge = (parentId: string | null) =>
    parentId
      ? parentEdges.find((edge) => edge.parentId === parentId)
      : undefined;

  const create: CoreParentEdgeCreateItem[] = [];
  const update: CoreParentEdgeUpdateItem[] = [];
  const deleteIds: string[] = [];

  const previousEdge = findEdge(previousParentId);
  if (!nextParentId) {
    if (previousEdge) deleteIds.push(previousEdge.relationId);
  } else {
    if (previousEdge && previousEdge.parentId !== nextParentId) {
      deleteIds.push(previousEdge.relationId);
    }
    const kind = resolveRelationKindFromChineseLabel(roleLabel);
    const toRoleLabel = trimOrNull(roleLabel);
    const targetEdge = findEdge(nextParentId);
    if (targetEdge) {
      if (
        targetEdge.kind !== kind ||
        (targetEdge.toRoleLabel ?? null) !== toRoleLabel
      ) {
        update.push({ id: targetEdge.relationId, kind, toRoleLabel });
      }
    } else {
      create.push({
        fromPersonId: nextParentId,
        toPersonId: childId,
        kind,
        ...(toRoleLabel ? { toRoleLabel } : {}),
      });
    }
  }

  const uniqueDeleteIds = Array.from(new Set(deleteIds));
  if (!create.length && !update.length && !uniqueDeleteIds.length) {
    return null;
  }
  return {
    ...(create.length ? { create } : {}),
    ...(update.length ? { update } : {}),
    ...(uniqueDeleteIds.length ? { deleteIds: uniqueDeleteIds } : {}),
  };
}
