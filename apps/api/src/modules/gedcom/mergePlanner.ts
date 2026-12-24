import type {
  ApiRelationKind,
  CreatePersonAttributeInput,
  CreatePersonEventInput,
  CreatePersonNameInput,
  GedcomDiagnostic,
  GedcomMergeCandidate,
  GedcomMergeDecision,
  GedcomMergeMatch,
  GedcomMergeNewPerson,
  GedcomMergePossibleDuplicate,
  GedcomMergePreview,
  GedcomProvenance,
} from "@yunpu/shared";
import type {
  ReplaceLineageGraphCoupleEventSpec,
  ReplaceLineageGraphPersonSpec,
} from "../person/mutations-graph";
import type { UpdatePersonValues } from "../person/mutations-person";
import type {
  PersonEventView,
  PersonView,
  RelationView,
} from "../person/person-views";
import {
  canonicalAttributeKey,
  canonicalJson,
  canonicalEventKey as eventDedupKey,
  canonicalNameKey as nameDedupKey,
  normalizeGedcomNameToken as normalizeName,
  projectImportAttributeFields,
  projectImportEventFields,
  projectImportNameFields,
  projectImportPersonSpec as toPersonSpec,
} from "./gedcomCanonicalCodec";
import {
  extractGedcomProvenance,
  type GedcomImportPerson,
  type GedcomImportResult,
} from "./gedcomTypes";

const PARENT_KINDS = new Set<ApiRelationKind>([
  "biological_parent",
  "adoptive_parent",
  "ritual_heir",
  "step_parent",
  "foster_parent",
]);

const SYMMETRIC_KINDS = new Set<ApiRelationKind>(["spouse", "partner"]);

const SINGLETON_EVENT_TYPES = new Set(["birth", "death"]);

const MAX_PREVIEW_MATCHED_PERSONS = 200;
const MAX_PREVIEW_POSSIBLE_DUPLICATES = 200;
const MAX_PREVIEW_NEW_PERSONS = 100;

export interface ExistingLineageGraphSnapshot {
  persons: PersonView[];
  relations: RelationView[];
  coupleEvents: PersonEventView[];
}

export interface MergeMatchedPersonPlan {
  refKey: string;
  existingPersonId: string;
  existingVersion: number;
  scalarPatch: UpdatePersonValues | null;
  namesToAdd: CreatePersonNameInput[];
  eventsToAdd: CreatePersonEventInput[];
  attributesToAdd: CreatePersonAttributeInput[];
}

export interface MergeRelationEndpoint {
  existingPersonId?: string;
  refKey?: string;
}

export interface MergeRelationSpec {
  from: MergeRelationEndpoint;
  to: MergeRelationEndpoint;
  kind: ApiRelationKind;
  isPrimary?: boolean;
  sortOrder?: number;
  note?: string;
}

export interface MergeCoupleEventSpec
  extends Omit<
    ReplaceLineageGraphCoupleEventSpec,
    "husbandRefKey" | "wifeRefKey"
  > {
  husband: MergeRelationEndpoint;
  wife: MergeRelationEndpoint;
  existingRelationId?: string;
}

export interface GedcomMergePlan {
  newPersons: ReplaceLineageGraphPersonSpec[];
  matchedPersons: MergeMatchedPersonPlan[];
  skippedPersonCount: number;
  skippedByUserRelationCount: number;
  relationsToCreate: MergeRelationSpec[];
  coupleEventsToCreate: MergeCoupleEventSpec[];
  diagnostics: GedcomDiagnostic[];
  warningMessages: string[];
  preview: GedcomMergePreview;
}

function computeFillEmptyScalarPatch(
  existing: PersonView,
  imported: GedcomImportPerson,
): { patch: UpdatePersonValues | null; fillFields: string[] } {
  const patch: UpdatePersonValues = {};
  const fillFields: string[] = [];

  if (existing.sex === "unknown" && imported.sex !== "unknown") {
    patch.sex = imported.sex;
    fillFields.push("性别");
  }
  if (!existing.surname?.trim() && imported.surname?.trim()) {
    patch.surname = imported.surname.trim().slice(0, 50);
    fillFields.push("姓氏");
  }
  if (existing.birthYear == null && imported.birthYear != null) {
    patch.birthYear = imported.birthYear;
    fillFields.push("出生年");
  }
  // 遵循 ck_person_life_years：仅对既有已故人物补齐缺失卒年，不擅自修改在世状态
  if (
    existing.deathYear == null &&
    imported.deathYear != null &&
    !existing.isLiving
  ) {
    patch.deathYear = imported.deathYear;
    fillFields.push("卒年");
  }
  if (!existing.generationWord?.trim() && imported.generationWord?.trim()) {
    patch.generationWord = imported.generationWord.trim().slice(0, 20);
    fillFields.push("字辈");
  }
  if (!existing.relationTitle?.trim() && imported.relationTitle?.trim()) {
    patch.relationTitle = imported.relationTitle.trim().slice(0, 80);
    fillFields.push("排行称谓");
  }
  if (!existing.biography?.trim() && imported.biography?.trim()) {
    patch.biography = imported.biography.trim().slice(0, 20000);
    fillFields.push("传记");
  }
  if (!existing.notes?.trim() && imported.notes?.trim()) {
    patch.notes = imported.notes.trim().slice(0, 10000);
    fillFields.push("备注");
  }

  if (imported.provenance) {
    const existingProv = extractGedcomProvenance(existing.extras);
    const mergedExids: Array<{ value: string; type?: string }> = [];
    const seenExidKeys = new Set<string>();
    for (const ex of [
      ...(existingProv?.exids ?? []),
      ...(imported.provenance.exids ?? []),
    ]) {
      const exKey = `${ex.value}::${ex.type ?? ""}`;
      if (seenExidKeys.has(exKey)) continue;
      seenExidKeys.add(exKey);
      mergedExids.push(ex);
    }
    const mergedCitations: Array<{
      source: string;
      page?: string;
      text?: string;
    }> = [];
    const seenCitationKeys = new Set<string>();
    for (const c of [
      ...(existingProv?.citations ?? []),
      ...(imported.provenance.citations ?? []),
    ]) {
      const cKey = `${c.source}::${c.page ?? ""}::${c.text ?? ""}`;
      if (seenCitationKeys.has(cKey)) continue;
      seenCitationKeys.add(cKey);
      mergedCitations.push(c);
    }
    const mergedExtensions: Array<{
      tag: string;
      value: string;
      uri?: string;
    }> = [];
    const seenExtKeys = new Set<string>();
    for (const ext of [
      ...(existingProv?.extensions ?? []),
      ...(imported.provenance.extensions ?? []),
    ]) {
      const extKey = `${ext.tag}::${ext.value}`;
      if (seenExtKeys.has(extKey)) continue;
      seenExtKeys.add(extKey);
      mergedExtensions.push(ext);
    }
    const mergedProv: GedcomProvenance = {
      ...existingProv,
      ...imported.provenance,
      ...(existingProv?.uid ? { uid: existingProv.uid } : {}),
      ...(mergedExids.length > 0 ? { exids: mergedExids } : {}),
      ...(mergedCitations.length > 0 ? { citations: mergedCitations } : {}),
      ...(mergedExtensions.length > 0 ? { extensions: mergedExtensions } : {}),
    };
    if (canonicalJson(existingProv) !== canonicalJson(mergedProv)) {
      patch.extras = {
        ...(existing.extras ?? {}),
        gedcom: mergedProv,
      };
    }
  }

  return {
    patch: Object.keys(patch).length > 0 ? patch : null,
    fillFields,
  };
}

function buildMatchedPersonPlan(
  ip: GedcomImportPerson,
  existing: PersonView,
): { plan: MergeMatchedPersonPlan; fillFields: string[] } {
  const { patch: scalarPatch, fillFields } = computeFillEmptyScalarPatch(
    existing,
    ip,
  );

  const existingNameKeys = new Set<string>();
  existingNameKeys.add(`formal::${normalizeName(existing.displayName)}`);
  for (const n of existing.names ?? []) {
    existingNameKeys.add(nameDedupKey(n));
  }
  const namesToAdd: CreatePersonNameInput[] = [];
  for (const alias of ip.names) {
    const key = nameDedupKey(alias);
    if (!normalizeName(alias.value) || existingNameKeys.has(key)) continue;
    existingNameKeys.add(key);
    namesToAdd.push(projectImportNameFields(alias));
  }

  const existingSingletonTypes = new Set<string>();
  const existingEventKeys = new Set<string>();
  for (const ev of existing.events ?? []) {
    if (SINGLETON_EVENT_TYPES.has(ev.type)) {
      existingSingletonTypes.add(ev.type);
    }
    existingEventKeys.add(eventDedupKey(ev));
  }
  const eventsToAdd: CreatePersonEventInput[] = [];
  for (const ev of ip.events) {
    if (
      SINGLETON_EVENT_TYPES.has(ev.type) &&
      existingSingletonTypes.has(ev.type)
    ) {
      continue;
    }
    const key = eventDedupKey(ev);
    if (existingEventKeys.has(key)) continue;
    if (SINGLETON_EVENT_TYPES.has(ev.type)) {
      existingSingletonTypes.add(ev.type);
    }
    existingEventKeys.add(key);
    eventsToAdd.push(projectImportEventFields(ev, { origin: "imported" }));
  }

  const existingAttrKeys = new Set<string>();
  for (const attr of existing.attributes ?? []) {
    existingAttrKeys.add(canonicalAttributeKey(attr));
  }
  const attributesToAdd: CreatePersonAttributeInput[] = [];
  for (const [idx, attr] of (ip.attributes ?? []).entries()) {
    const key = canonicalAttributeKey(attr);
    if (!attr.value.trim() || existingAttrKeys.has(key)) continue;
    existingAttrKeys.add(key);
    attributesToAdd.push(projectImportAttributeFields(attr, idx));
  }

  return {
    plan: {
      refKey: ip.xref,
      existingPersonId: existing.id,
      existingVersion: existing.version,
      scalarPatch,
      namesToAdd,
      eventsToAdd,
      attributesToAdd,
    },
    fillFields,
  };
}

function canReach(
  childrenByParent: Map<string, Set<string>>,
  start: string,
  target: string,
): boolean {
  if (start === target) return true;
  const visited = new Set<string>([start]);
  const stack = [start];
  while (stack.length > 0) {
    const cur = stack.pop();
    if (!cur) continue;
    const children = childrenByParent.get(cur);
    if (!children) continue;
    for (const next of children) {
      if (next === target) return true;
      if (!visited.has(next)) {
        visited.add(next);
        stack.push(next);
      }
    }
  }
  return false;
}

function symmetricPairKey(a: string, b: string): string {
  return a < b ? `${a}::${b}` : `${b}::${a}`;
}

function computeCandidateAnchors(
  ip: GedcomImportPerson,
  ep: PersonView,
  ipParents: ReadonlySet<string>,
  epParents: ReadonlySet<string> | undefined,
): {
  compatible: boolean;
  anchors: Array<"birthYear" | "deathYear" | "parentName">;
} {
  if (ip.sex !== "unknown" && ep.sex !== "unknown" && ip.sex !== ep.sex) {
    return { compatible: false, anchors: [] };
  }
  if (
    ip.birthYear != null &&
    ep.birthYear != null &&
    ip.birthYear !== ep.birthYear
  ) {
    return { compatible: false, anchors: [] };
  }
  if (
    ip.deathYear != null &&
    ep.deathYear != null &&
    ip.deathYear !== ep.deathYear
  ) {
    return { compatible: false, anchors: [] };
  }

  const anchors: Array<"birthYear" | "deathYear" | "parentName"> = [];
  if (
    ip.birthYear != null &&
    ep.birthYear != null &&
    ip.birthYear === ep.birthYear
  ) {
    anchors.push("birthYear");
  }
  if (
    ip.deathYear != null &&
    ep.deathYear != null &&
    ip.deathYear === ep.deathYear
  ) {
    anchors.push("deathYear");
  }
  if (epParents && ipParents.size > 0) {
    for (const pName of ipParents) {
      if (epParents.has(pName)) {
        anchors.push("parentName");
        break;
      }
    }
  }
  return { compatible: true, anchors };
}

/**
 * 纯函数：为「追加合并到已有谱系」计算人物匹配、字段补齐、关系去重与跨图防环计划（ADR-0145）。
 * 支持传入用户在「对比与合并方案」中确认或改判的 `decisions`（merge / create / skip）。
 * 不触碰数据库，可供预检（Dry-Run）与单事务合并写入复用。
 */
export function planLineageGedcomMerge(
  parsed: GedcomImportResult,
  existingGraph: ExistingLineageGraphSnapshot,
  decisions?: readonly GedcomMergeDecision[],
): GedcomMergePlan {
  const diagnostics: GedcomDiagnostic[] = [];
  const warningMessages: string[] = [];

  const existingById = new Map<string, PersonView>(
    existingGraph.persons.map((p) => [p.id, p]),
  );
  const existingByNormName = new Map<string, PersonView[]>();
  const existingByUid = new Map<string, PersonView[]>();
  const existingByExid = new Map<string, PersonView[]>();
  const existingBySourceXref = new Map<string, PersonView[]>();
  for (const ep of existingGraph.persons) {
    const key = normalizeName(ep.displayName);
    if (key) {
      const list = existingByNormName.get(key) ?? [];
      list.push(ep);
      existingByNormName.set(key, list);
    }
    const prov = extractGedcomProvenance(ep.extras);
    if (prov?.uid) {
      const list = existingByUid.get(prov.uid) ?? [];
      list.push(ep);
      existingByUid.set(prov.uid, list);
    }
    for (const ex of prov?.exids ?? []) {
      const exKey = `${ex.type ?? ""}::${ex.value}`;
      const list = existingByExid.get(exKey) ?? [];
      list.push(ep);
      existingByExid.set(exKey, list);
    }
    if (prov?.sourceSystem && prov?.lastXref) {
      const srcKey = `${prov.sourceSystem}::${prov.lastXref}`;
      const list = existingBySourceXref.get(srcKey) ?? [];
      list.push(ep);
      existingBySourceXref.set(srcKey, list);
    }
  }

  // 构建既有与导入的父母谱名索引（保留原展示名与归一化名）
  const existingParentNormNamesById = new Map<string, Set<string>>();
  const existingParentDisplayNamesById = new Map<string, string[]>();
  for (const rel of existingGraph.relations) {
    if (!PARENT_KINDS.has(rel.kind as ApiRelationKind)) continue;
    const parent = existingById.get(rel.fromPersonId);
    if (!parent) continue;
    const norm = normalizeName(parent.displayName);
    if (!norm) continue;
    const set =
      existingParentNormNamesById.get(rel.toPersonId) ?? new Set<string>();
    if (!set.has(norm)) {
      set.add(norm);
      existingParentNormNamesById.set(rel.toPersonId, set);
      const disp = existingParentDisplayNamesById.get(rel.toPersonId) ?? [];
      disp.push(parent.displayName);
      existingParentDisplayNamesById.set(rel.toPersonId, disp);
    }
  }

  const importedByXref = new Map<string, GedcomImportPerson>(
    parsed.persons.map((p) => [p.xref, p]),
  );
  const importedParentNormNamesByXref = new Map<string, Set<string>>();
  const importedParentDisplayNamesByXref = new Map<string, string[]>();
  const relationCountByXref = new Map<string, number>();

  for (const rel of parsed.relations) {
    if (!importedByXref.has(rel.fromXref) || !importedByXref.has(rel.toXref)) {
      continue;
    }
    relationCountByXref.set(
      rel.fromXref,
      (relationCountByXref.get(rel.fromXref) ?? 0) + 1,
    );
    if (rel.toXref !== rel.fromXref) {
      relationCountByXref.set(
        rel.toXref,
        (relationCountByXref.get(rel.toXref) ?? 0) + 1,
      );
    }
    if (!PARENT_KINDS.has(rel.kind)) continue;
    const parent = importedByXref.get(rel.fromXref);
    if (!parent) continue;
    const norm = normalizeName(parent.displayName);
    if (!norm) continue;
    const set =
      importedParentNormNamesByXref.get(rel.toXref) ?? new Set<string>();
    if (!set.has(norm)) {
      set.add(norm);
      importedParentNormNamesByXref.set(rel.toXref, set);
      const disp = importedParentDisplayNamesByXref.get(rel.toXref) ?? [];
      disp.push(parent.displayName);
      importedParentDisplayNamesByXref.set(rel.toXref, disp);
    }
  }

  const decisionByXref = new Map<string, GedcomMergeDecision>();
  for (const dec of decisions ?? []) {
    decisionByXref.set(dec.xref, dec);
  }

  const claimedExistingIds = new Set<string>();
  const matchedExistingIdByXref = new Map<string, string>();
  const skippedXrefs = new Set<string>();
  const resolvedXrefs = new Set<string>();

  const newPersons: ReplaceLineageGraphPersonSpec[] = [];
  const matchedPersons: MergeMatchedPersonPlan[] = [];
  const matchedPreviewList: GedcomMergeMatch[] = [];
  const possibleDuplicateList: GedcomMergePossibleDuplicate[] = [];
  const newPreviewList: GedcomMergeNewPerson[] = [];
  let possibleDuplicateCount = 0;
  let pureNewCount = 0;

  // 第一轮：优先落位用户显式改判决策，防止自动匹配抢占用户指定目标
  for (const ip of parsed.persons) {
    const dec = decisionByXref.get(ip.xref);
    if (!dec) continue;

    if (dec.action === "skip") {
      skippedXrefs.add(ip.xref);
      resolvedXrefs.add(ip.xref);
      continue;
    }

    if (dec.action === "create") {
      newPersons.push(toPersonSpec(ip));
      pureNewCount += 1;
      if (newPreviewList.length < MAX_PREVIEW_NEW_PERSONS) {
        newPreviewList.push({
          xref: ip.xref,
          displayName: ip.displayName,
          sex: ip.sex,
          birthYear: ip.birthYear ?? null,
          deathYear: ip.deathYear ?? null,
          relationCount: relationCountByXref.get(ip.xref) ?? 0,
          eventCount: ip.events.length,
        });
      }
      resolvedXrefs.add(ip.xref);
      continue;
    }

    if (dec.action === "merge" && dec.targetPersonId) {
      const existing = existingById.get(dec.targetPersonId);
      if (existing && !claimedExistingIds.has(existing.id)) {
        claimedExistingIds.add(existing.id);
        matchedExistingIdByXref.set(ip.xref, existing.id);
        resolvedXrefs.add(ip.xref);

        const { plan, fillFields } = buildMatchedPersonPlan(ip, existing);
        matchedPersons.push(plan);

        const ipParents =
          importedParentNormNamesByXref.get(ip.xref) ?? new Set<string>();
        const { anchors } = computeCandidateAnchors(
          ip,
          existing,
          ipParents,
          existingParentNormNamesById.get(existing.id),
        );
        if (matchedPreviewList.length < MAX_PREVIEW_MATCHED_PERSONS) {
          matchedPreviewList.push({
            xref: ip.xref,
            displayName: ip.displayName,
            existingPersonId: existing.id,
            existingDisplayName: existing.displayName,
            birthYear: existing.birthYear ?? ip.birthYear ?? null,
            deathYear: existing.deathYear ?? ip.deathYear ?? null,
            matchedAnchors: anchors,
            fillFields,
            addedNameCount: plan.namesToAdd.length,
            addedEventCount: plan.eventsToAdd.length,
            relationCount: relationCountByXref.get(ip.xref) ?? 0,
          });
        }
      }
    }
  }

  // 第二轮：优先按外部溯源标识（UID > 同源 sourceSystem+lastXref）执行 O(1) 精确匹配，未命中再回退到保守名称+锚点匹配（ADR-0146）
  for (const ip of parsed.persons) {
    if (resolvedXrefs.has(ip.xref)) continue;

    const ipParents =
      importedParentNormNamesByXref.get(ip.xref) ?? new Set<string>();

    let provenanceMatch: {
      existing: PersonView;
      anchor: "uid" | "exid" | "sourceXref";
    } | null = null;

    const pickUnclaimedSingle = (
      candidates: PersonView[] | undefined,
    ): PersonView | null => {
      const available = (candidates ?? []).filter(
        (ep) => !claimedExistingIds.has(ep.id),
      );
      return available.length === 1 ? (available[0] ?? null) : null;
    };

    if (ip.provenance?.uid) {
      const matched = pickUnclaimedSingle(existingByUid.get(ip.provenance.uid));
      if (matched) {
        provenanceMatch = { existing: matched, anchor: "uid" };
      }
    }

    if (!provenanceMatch && ip.provenance?.exids?.length) {
      for (const ex of ip.provenance.exids) {
        const exKey = `${ex.type ?? ""}::${ex.value}`;
        const matched = pickUnclaimedSingle(existingByExid.get(exKey));
        if (matched) {
          provenanceMatch = { existing: matched, anchor: "exid" };
          break;
        }
      }
    }

    if (
      !provenanceMatch &&
      ip.provenance?.sourceSystem &&
      ip.provenance?.lastXref
    ) {
      const srcKey = `${ip.provenance.sourceSystem}::${ip.provenance.lastXref}`;
      const matched = pickUnclaimedSingle(existingBySourceXref.get(srcKey));
      if (matched) {
        provenanceMatch = { existing: matched, anchor: "sourceXref" };
      }
    }

    if (provenanceMatch) {
      const { existing, anchor } = provenanceMatch;
      claimedExistingIds.add(existing.id);
      matchedExistingIdByXref.set(ip.xref, existing.id);

      const { plan, fillFields } = buildMatchedPersonPlan(ip, existing);
      matchedPersons.push(plan);

      const { anchors: extraAnchors } = computeCandidateAnchors(
        ip,
        existing,
        ipParents,
        existingParentNormNamesById.get(existing.id),
      );
      if (matchedPreviewList.length < MAX_PREVIEW_MATCHED_PERSONS) {
        matchedPreviewList.push({
          xref: ip.xref,
          displayName: ip.displayName,
          existingPersonId: existing.id,
          existingDisplayName: existing.displayName,
          birthYear: existing.birthYear ?? ip.birthYear ?? null,
          deathYear: existing.deathYear ?? ip.deathYear ?? null,
          matchedAnchors: [anchor, ...extraAnchors],
          fillFields,
          addedNameCount: plan.namesToAdd.length,
          addedEventCount: plan.eventsToAdd.length,
          relationCount: relationCountByXref.get(ip.xref) ?? 0,
        });
      }
      continue;
    }

    const normName = normalizeName(ip.displayName);
    const sameNameCandidates = (existingByNormName.get(normName) ?? []).filter(
      (ep) => !claimedExistingIds.has(ep.id),
    );

    const strongMatches: Array<{
      existing: PersonView;
      anchors: Array<
        "birthYear" | "deathYear" | "parentName" | "uid" | "exid" | "sourceXref"
      >;
    }> = [];

    for (const ep of sameNameCandidates) {
      const { compatible, anchors } = computeCandidateAnchors(
        ip,
        ep,
        ipParents,
        existingParentNormNamesById.get(ep.id),
      );
      if (compatible && anchors.length > 0) {
        strongMatches.push({ existing: ep, anchors });
      }
    }

    if (strongMatches.length === 1) {
      const firstMatch = strongMatches[0];
      if (!firstMatch) continue;
      const { existing, anchors } = firstMatch;
      claimedExistingIds.add(existing.id);
      matchedExistingIdByXref.set(ip.xref, existing.id);

      const { plan, fillFields } = buildMatchedPersonPlan(ip, existing);
      matchedPersons.push(plan);

      if (matchedPreviewList.length < MAX_PREVIEW_MATCHED_PERSONS) {
        matchedPreviewList.push({
          xref: ip.xref,
          displayName: ip.displayName,
          existingPersonId: existing.id,
          existingDisplayName: existing.displayName,
          birthYear: existing.birthYear ?? ip.birthYear ?? null,
          deathYear: existing.deathYear ?? ip.deathYear ?? null,
          matchedAnchors: anchors,
          fillFields,
          addedNameCount: plan.namesToAdd.length,
          addedEventCount: plan.eventsToAdd.length,
          relationCount: relationCountByXref.get(ip.xref) ?? 0,
        });
      }
    } else {
      newPersons.push(toPersonSpec(ip));
      if (sameNameCandidates.length > 0) {
        possibleDuplicateCount += 1;
        const candidateSummary = sameNameCandidates
          .slice(0, 3)
          .map((ep) => {
            const years =
              ep.birthYear || ep.deathYear
                ? `（${ep.birthYear ?? "?"}–${ep.deathYear ?? "?"}）`
                : "";
            return `${ep.displayName}${years}`;
          })
          .join("、");
        const reason =
          strongMatches.length > 1
            ? `目标谱系存在 ${strongMatches.length} 位满足条件的同名族人（${candidateSummary}），为防误合并默认按新族人追加`
            : `目标谱系已有同名族人（${candidateSummary}），但缺少生卒年或父母谱名一致锚点，默认按新族人追加`;
        const msg = `疑似重名「${ip.displayName}」（${ip.xref}）：${reason}`;
        warningMessages.push(msg);
        diagnostics.push({
          severity: "warning",
          code: "POSSIBLE_DUPLICATE",
          xref: ip.xref,
          personName: ip.displayName,
          message: msg,
          suggestion:
            "可在「对比与合并方案」中手动指定合并到对应已有族人、保持作为新人追加或跳过导入。",
        });

        if (possibleDuplicateList.length < MAX_PREVIEW_POSSIBLE_DUPLICATES) {
          const candidates: GedcomMergeCandidate[] = sameNameCandidates
            .slice(0, 10)
            .map((ep) => {
              const { anchors } = computeCandidateAnchors(
                ip,
                ep,
                ipParents,
                existingParentNormNamesById.get(ep.id),
              );
              return {
                existingPersonId: ep.id,
                displayName: ep.displayName,
                sex: ep.sex,
                birthYear: ep.birthYear ?? null,
                deathYear: ep.deathYear ?? null,
                parentNames: existingParentDisplayNamesById.get(ep.id) ?? [],
                matchedAnchors: anchors,
              };
            });
          possibleDuplicateList.push({
            xref: ip.xref,
            displayName: ip.displayName,
            sex: ip.sex,
            birthYear: ip.birthYear ?? null,
            deathYear: ip.deathYear ?? null,
            parentNames: importedParentDisplayNamesByXref.get(ip.xref) ?? [],
            relationCount: relationCountByXref.get(ip.xref) ?? 0,
            reason,
            candidates,
          });
        }
      } else {
        pureNewCount += 1;
        if (newPreviewList.length < MAX_PREVIEW_NEW_PERSONS) {
          newPreviewList.push({
            xref: ip.xref,
            displayName: ip.displayName,
            sex: ip.sex,
            birthYear: ip.birthYear ?? null,
            deathYear: ip.deathYear ?? null,
            relationCount: relationCountByXref.get(ip.xref) ?? 0,
            eventCount: ip.events.length,
          });
        }
      }
    }
  }

  // 构建合并后的节点映射与既有关系索引
  const resolveNodeKey = (xref: string): string => {
    const existingId = matchedExistingIdByXref.get(xref);
    return existingId ? `existing:${existingId}` : `new:${xref}`;
  };
  const resolveEndpoint = (xref: string): MergeRelationEndpoint => {
    const existingId = matchedExistingIdByXref.get(xref);
    return existingId ? { existingPersonId: existingId } : { refKey: xref };
  };

  const existingSpouseRelIdByPairKey = new Map<string, string>();
  const seenSpouseKindKeys = new Set<string>();
  const seenParentEdgeKeys = new Set<string>();
  const childrenByParent = new Map<string, Set<string>>();

  for (const rel of existingGraph.relations) {
    const fromKey = `existing:${rel.fromPersonId}`;
    const toKey = `existing:${rel.toPersonId}`;
    const kind = rel.kind as ApiRelationKind;
    if (SYMMETRIC_KINDS.has(kind)) {
      const pKey = symmetricPairKey(fromKey, toKey);
      if (!existingSpouseRelIdByPairKey.has(pKey)) {
        existingSpouseRelIdByPairKey.set(pKey, rel.id);
      }
      seenSpouseKindKeys.add(`${pKey}::${kind}`);
    } else if (PARENT_KINDS.has(kind)) {
      seenParentEdgeKeys.add(`${fromKey}::${toKey}::${kind}`);
      const set = childrenByParent.get(fromKey) ?? new Set<string>();
      set.add(toKey);
      childrenByParent.set(fromKey, set);
    }
  }

  const relationsToCreate: MergeRelationSpec[] = [];
  const plannedSpousePairKeys = new Set<string>();
  let duplicateRelationCount = 0;
  let cycleSkippedCount = 0;
  let skippedByUserRelationCount = 0;

  for (const rel of parsed.relations) {
    if (!importedByXref.has(rel.fromXref) || !importedByXref.has(rel.toXref)) {
      continue;
    }
    if (skippedXrefs.has(rel.fromXref) || skippedXrefs.has(rel.toXref)) {
      skippedByUserRelationCount += 1;
      continue;
    }
    const fromNode = resolveNodeKey(rel.fromXref);
    const toNode = resolveNodeKey(rel.toXref);
    const fromName =
      importedByXref.get(rel.fromXref)?.displayName ?? rel.fromXref;
    const toName = importedByXref.get(rel.toXref)?.displayName ?? rel.toXref;

    if (fromNode === toNode) {
      const msg = `合并时跳过自环关系：${fromName}（${rel.fromXref}）`;
      warningMessages.push(msg);
      diagnostics.push({
        severity: "warning",
        code: "SELF_RELATION",
        xref: rel.fromXref,
        personName: fromName,
        message: msg,
      });
      continue;
    }

    if (SYMMETRIC_KINDS.has(rel.kind)) {
      const pKey = symmetricPairKey(fromNode, toNode);
      const kindKey = `${pKey}::${rel.kind}`;
      if (seenSpouseKindKeys.has(kindKey)) {
        duplicateRelationCount += 1;
        diagnostics.push({
          severity: "info",
          code: "DUPLICATE_RELATION",
          xref: rel.fromXref,
          personName: fromName,
          message: `配偶关系已存在，已自动去重：${fromName} ↔ ${toName}`,
        });
        continue;
      }
      seenSpouseKindKeys.add(kindKey);
      plannedSpousePairKeys.add(pKey);
      relationsToCreate.push({
        from: resolveEndpoint(rel.fromXref),
        to: resolveEndpoint(rel.toXref),
        kind: rel.kind,
        isPrimary: rel.isPrimary,
        sortOrder: rel.sortOrder,
        note: rel.notes?.slice(0, 1000),
      });
    } else if (PARENT_KINDS.has(rel.kind)) {
      const edgeKey = `${fromNode}::${toNode}::${rel.kind}`;
      if (seenParentEdgeKeys.has(edgeKey)) {
        duplicateRelationCount += 1;
        diagnostics.push({
          severity: "info",
          code: "DUPLICATE_RELATION",
          xref: rel.fromXref,
          personName: fromName,
          message: `亲子关系已存在，已自动去重：${fromName} → ${toName}`,
        });
        continue;
      }
      if (canReach(childrenByParent, toNode, fromNode)) {
        cycleSkippedCount += 1;
        const msg = `跨图亲子成环，已自动断开：${fromName}（${rel.fromXref}）→ ${toName}（${rel.toXref}）`;
        warningMessages.push(msg);
        diagnostics.push({
          severity: "warning",
          code: "CYCLE_DETECTED",
          xref: rel.fromXref,
          personName: fromName,
          message: msg,
          suggestion:
            "导入的亲子边与目标谱系既有辈分方向相反，已跳过该边以保护谱系树结构。",
        });
        continue;
      }
      seenParentEdgeKeys.add(edgeKey);
      const set = childrenByParent.get(fromNode) ?? new Set<string>();
      set.add(toNode);
      childrenByParent.set(fromNode, set);
      relationsToCreate.push({
        from: resolveEndpoint(rel.fromXref),
        to: resolveEndpoint(rel.toXref),
        kind: rel.kind,
        isPrimary: rel.isPrimary,
        sortOrder: rel.sortOrder,
        note: rel.notes?.slice(0, 1000),
      });
    }
  }

  // 规划婚姻/配偶事件（既有配偶边去重后追加，新建配偶边直接关联；跳过人物的配偶事件连带忽略）
  const existingCoupleEventKeysByRelId = new Map<string, Set<string>>();
  for (const ev of existingGraph.coupleEvents) {
    if (!ev.relationId) continue;
    const set =
      existingCoupleEventKeysByRelId.get(ev.relationId) ?? new Set<string>();
    set.add(eventDedupKey(ev));
    existingCoupleEventKeysByRelId.set(ev.relationId, set);
  }

  const coupleEventsToCreate: MergeCoupleEventSpec[] = [];
  for (const cev of parsed.coupleEvents) {
    if (
      !importedByXref.has(cev.husbandXref) ||
      !importedByXref.has(cev.wifeXref)
    ) {
      continue;
    }
    if (skippedXrefs.has(cev.husbandXref) || skippedXrefs.has(cev.wifeXref)) {
      continue;
    }
    const hNode = resolveNodeKey(cev.husbandXref);
    const wNode = resolveNodeKey(cev.wifeXref);
    const pKey = symmetricPairKey(hNode, wNode);
    const existingRelId = existingSpouseRelIdByPairKey.get(pKey);

    if (existingRelId) {
      const seenSet =
        existingCoupleEventKeysByRelId.get(existingRelId) ?? new Set<string>();
      const key = eventDedupKey(cev);
      if (seenSet.has(key)) continue;
      seenSet.add(key);
      existingCoupleEventKeysByRelId.set(existingRelId, seenSet);
      coupleEventsToCreate.push({
        husband: resolveEndpoint(cev.husbandXref),
        wife: resolveEndpoint(cev.wifeXref),
        existingRelationId: existingRelId,
        ...projectImportEventFields(cev),
      });
    } else if (plannedSpousePairKeys.has(pKey)) {
      coupleEventsToCreate.push({
        husband: resolveEndpoint(cev.husbandXref),
        wife: resolveEndpoint(cev.wifeXref),
        ...projectImportEventFields(cev),
      });
    }
  }

  const preview: GedcomMergePreview = {
    existingPersonCount: existingGraph.persons.length,
    newPersonCount: newPersons.length,
    matchedPersonCount: matchedPersons.length,
    newRelationCount: relationsToCreate.length,
    duplicateRelationCount,
    cycleSkippedCount,
    possibleDuplicateCount,
    matchedPersons: matchedPreviewList,
    matchedPersonsTruncated: matchedPersons.length > matchedPreviewList.length,
    possibleDuplicates: possibleDuplicateList,
    possibleDuplicatesTruncated:
      possibleDuplicateCount > possibleDuplicateList.length,
    newPersons: newPreviewList,
    newPersonsTruncated: pureNewCount > newPreviewList.length,
  };

  return {
    newPersons,
    matchedPersons,
    skippedPersonCount: skippedXrefs.size,
    skippedByUserRelationCount,
    relationsToCreate,
    coupleEventsToCreate,
    diagnostics,
    warningMessages,
    preview,
  };
}
