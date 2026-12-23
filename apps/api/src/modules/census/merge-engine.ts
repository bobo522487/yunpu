import type {
  CensusDuplicateCandidate,
  CensusExistingPersonSnapshot,
  CensusMergeableField,
  GenealogyDateInput,
  PersonSex,
} from "@yunpu/shared";
import { formatGregorianIsoDate } from "@yunpu/shared";

export interface IncomingCensusMember {
  displayName: string;
  sex: PersonSex;
  generationWord?: string | null;
  courtesyName?: string | null;
  artName?: string | null;
  isLiving: boolean;
  birthDate?: string | null;
  deathDate?: string | null;
  education?: string | null;
  occupation?: string | null;
  currentResidence?: string | null;
  biography?: string | null;
  phone?: string | null;
  idCard?: string | null;
  avatarMediaId?: string | null;
}

export type FieldMergeDisposition =
  | "keep_existing"
  | "fill_blank"
  | "same"
  | "override"
  | "conflict_kept";

export interface MemberMergePlan {
  fieldDispositions: Record<CensusMergeableField, FieldMergeDisposition>;
  corePatch: {
    sex?: PersonSex;
    generationWord?: string | null;
    isLiving?: boolean;
    birthYear?: number | null;
    deathYear?: number | null;
    biography?: string | null;
  };
  primaryNameValue: string | null;
  courtesyName: string | null;
  artName: string | null;
  birthDateText: string | null;
  deathDateText: string | null;
  attributes: Array<{
    kind: "education_level" | "occupation" | "phone" | "id_card";
    value: string;
  }>;
  currentResidence: string | null;
  avatarMediaId: string | null;
}

function normalizeText(value: string | null | undefined): string {
  return (value ?? "").trim();
}

export function extractYearFromCensusDateText(
  text: string | null | undefined,
): number | null {
  const raw = normalizeText(text);
  if (!raw) return null;
  const match = /(?<!\d)(\d{4})(?!\d)/.exec(raw);
  if (!match) return null;
  const yr = Number.parseInt(match[1], 10);
  if (!Number.isInteger(yr) || yr < 1 || yr > 2200) return null;
  return yr;
}

export function buildGenealogyDateFromCensusText(
  text: string | null | undefined,
): GenealogyDateInput | null {
  const raw = normalizeText(text);
  if (!raw) return null;

  const isoFull = /^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/.exec(raw);
  if (isoFull) {
    const year = Number.parseInt(isoFull[1], 10);
    const month = Number.parseInt(isoFull[2], 10);
    const day = Number.parseInt(isoFull[3], 10);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return {
        schemaVersion: 2,
        kind: "date",
        calendar: "gregorian",
        qualifier: "exact",
        precision: "day",
        date: formatGregorianIsoDate(year, month, day, "day"),
      };
    }
  }

  const isoYearMonth = /^(\d{4})[-/.年](\d{1,2})月?$/.exec(raw);
  if (isoYearMonth) {
    const year = Number.parseInt(isoYearMonth[1], 10);
    const month = Number.parseInt(isoYearMonth[2], 10);
    if (month >= 1 && month <= 12) {
      return {
        schemaVersion: 2,
        kind: "date",
        calendar: "gregorian",
        qualifier: "exact",
        precision: "month",
        date: formatGregorianIsoDate(year, month, null, "month"),
      };
    }
  }

  const yearOnly = /^(\d{4})年?$/.exec(raw);
  if (yearOnly) {
    const year = Number.parseInt(yearOnly[1], 10);
    return {
      schemaVersion: 2,
      kind: "date",
      calendar: "gregorian",
      qualifier: "exact",
      precision: "year",
      date: formatGregorianIsoDate(year, null, null, "year"),
    };
  }

  return {
    schemaVersion: 2,
    kind: "phrase",
    phrase: raw,
  };
}

export function scoreDuplicateCandidates(
  member: Pick<
    IncomingCensusMember,
    "displayName" | "sex" | "generationWord" | "courtesyName" | "birthDate"
  >,
  candidates: readonly CensusExistingPersonSnapshot[],
  context?: {
    anchorNeighborIds?: ReadonlySet<string>;
    limit?: number;
  },
): CensusDuplicateCandidate[] {
  const incomingName = normalizeText(member.displayName);
  if (!incomingName) return [];

  const incomingGen = normalizeText(member.generationWord);
  const incomingCourtesy = normalizeText(member.courtesyName);
  const incomingBirthYear = extractYearFromCensusDateText(member.birthDate);
  const incomingLastChar = incomingName.slice(-1);
  const incomingFirstChar = incomingName.slice(0, 1);
  const neighborIds = context?.anchorNeighborIds;
  const limit = context?.limit ?? 5;

  const scored: CensusDuplicateCandidate[] = [];

  for (const candidate of candidates) {
    const candName = normalizeText(candidate.displayName);
    if (!candName) continue;

    let score = 0;
    const reasons: string[] = [];

    const exactNameMatch = candName === incomingName;
    if (exactNameMatch) {
      score += 100;
      reasons.push("同谱系图同名");
    } else if (
      incomingName.length >= 2 &&
      (normalizeText(candidate.courtesyName) === incomingName ||
        normalizeText(candidate.artName) === incomingName ||
        (incomingCourtesy && candName === incomingCourtesy))
    ) {
      score += 70;
      reasons.push("字号与谱名相符");
    } else if (
      incomingGen &&
      normalizeText(candidate.generationWord) === incomingGen &&
      incomingLastChar.length > 0 &&
      candName.endsWith(incomingLastChar)
    ) {
      score += 50;
      reasons.push("同辈字且名尾相同");
    }

    const isAnchorNeighbor = Boolean(neighborIds?.has(candidate.id));
    if (isAnchorNeighbor) {
      if (exactNameMatch) {
        score += 30;
        reasons.push("锚点邻近节点");
      } else if (
        candName.startsWith(incomingFirstChar) &&
        (incomingLastChar === candName.slice(-1) ||
          (incomingGen &&
            normalizeText(candidate.generationWord) === incomingGen))
      ) {
        score += 45;
        reasons.push("锚点邻近节点");
      }
    }

    if (
      score > 0 &&
      incomingBirthYear !== null &&
      candidate.birthYear !== null &&
      incomingBirthYear === candidate.birthYear
    ) {
      score += 20;
      reasons.push("出生年份一致");
    }

    if (
      score > 0 &&
      member.sex !== "unknown" &&
      candidate.sex !== "unknown" &&
      member.sex !== candidate.sex
    ) {
      score -= 40;
    }

    if (score >= 45 && reasons.length > 0) {
      scored.push({
        ...candidate,
        matchScore: score,
        matchReasons: reasons,
      });
    }
  }

  scored.sort((a, b) => {
    if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
    return a.displayName.localeCompare(b.displayName, "zh-Hans-CN");
  });

  return scored.slice(0, limit);
}

/**
 * 采丁审核纯领域合并引擎（ADR-0079 Q7）：
 * - 默认策略：**空白补全优先**（已有字段为空/unknown 时自动采用申报值，已有非空值保持不变）；
 * - 字段级覆盖：仅当编修者显式勾选 `overrideFields` 时，才以申报值覆盖已有非空值；
 * - 维护生卒年与在世状态一致性（写入卒年时自动置 `isLiving = false`，避免违反 `ck_person_life_years`）。
 */
export function computeMemberMergePlan(
  incoming: IncomingCensusMember,
  existing: CensusExistingPersonSnapshot,
  overrideFields: readonly CensusMergeableField[] = [],
): MemberMergePlan {
  const overrides = new Set<CensusMergeableField>(overrideFields);
  const fieldDispositions = {} as Record<
    CensusMergeableField,
    FieldMergeDisposition
  >;

  const resolveTextField = (
    field: CensusMergeableField,
    incomingRaw: string | null | undefined,
    existingRaw: string | null | undefined,
  ): string | null => {
    const inc = normalizeText(incomingRaw);
    const ext = normalizeText(existingRaw);
    if (!inc) {
      fieldDispositions[field] = "keep_existing";
      return null;
    }
    if (!ext) {
      fieldDispositions[field] = "fill_blank";
      return inc;
    }
    if (inc === ext) {
      fieldDispositions[field] = "same";
      return null;
    }
    if (overrides.has(field)) {
      fieldDispositions[field] = "override";
      return inc;
    }
    fieldDispositions[field] = "conflict_kept";
    return null;
  };

  const resolveSensitiveField = (
    field: "phone" | "idCard",
    incomingRaw: string | null | undefined,
    existingMasked: string | null | undefined,
  ): string | null => {
    const inc = normalizeText(incomingRaw);
    const hasExisting = normalizeText(existingMasked).length > 0;
    if (!inc) {
      fieldDispositions[field] = "keep_existing";
      return null;
    }
    if (!hasExisting) {
      fieldDispositions[field] = "fill_blank";
      return inc;
    }
    if (overrides.has(field)) {
      fieldDispositions[field] = "override";
      return inc;
    }
    fieldDispositions[field] = "conflict_kept";
    return null;
  };

  const corePatch: MemberMergePlan["corePatch"] = {};

  const primaryNameValue = resolveTextField(
    "displayName",
    incoming.displayName,
    existing.displayName,
  );

  // sex: treat "unknown" as blank
  if (incoming.sex === "unknown") {
    fieldDispositions.sex = "keep_existing";
  } else if (existing.sex === "unknown") {
    fieldDispositions.sex = "fill_blank";
    corePatch.sex = incoming.sex;
  } else if (incoming.sex === existing.sex) {
    fieldDispositions.sex = "same";
  } else if (overrides.has("sex")) {
    fieldDispositions.sex = "override";
    corePatch.sex = incoming.sex;
  } else {
    fieldDispositions.sex = "conflict_kept";
  }

  const nextGenerationWord = resolveTextField(
    "generationWord",
    incoming.generationWord,
    existing.generationWord,
  );
  if (nextGenerationWord !== null) {
    corePatch.generationWord = nextGenerationWord;
  }

  const courtesyName = resolveTextField(
    "courtesyName",
    incoming.courtesyName,
    existing.courtesyName,
  );
  const artName = resolveTextField(
    "artName",
    incoming.artName,
    existing.artName,
  );

  // isLiving
  if (incoming.isLiving === existing.isLiving) {
    fieldDispositions.isLiving = "same";
  } else if (overrides.has("isLiving")) {
    fieldDispositions.isLiving = "override";
    corePatch.isLiving = incoming.isLiving;
  } else {
    fieldDispositions.isLiving = "conflict_kept";
  }

  // birthDate / birthYear
  const incBirthText = normalizeText(incoming.birthDate);
  const incBirthYear = extractYearFromCensusDateText(incBirthText);
  let birthDateText: string | null = null;
  if (!incBirthText) {
    fieldDispositions.birthDate = "keep_existing";
  } else if (existing.birthYear === null) {
    fieldDispositions.birthDate = "fill_blank";
    birthDateText = incBirthText;
    if (incBirthYear !== null) corePatch.birthYear = incBirthYear;
  } else if (incBirthYear !== null && incBirthYear === existing.birthYear) {
    fieldDispositions.birthDate = "same";
  } else if (overrides.has("birthDate")) {
    fieldDispositions.birthDate = "override";
    birthDateText = incBirthText;
    if (incBirthYear !== null) corePatch.birthYear = incBirthYear;
  } else {
    fieldDispositions.birthDate = "conflict_kept";
  }

  // deathDate / deathYear
  const incDeathText = normalizeText(incoming.deathDate);
  const incDeathYear = extractYearFromCensusDateText(incDeathText);
  let deathDateText: string | null = null;
  if (!incDeathText) {
    fieldDispositions.deathDate = "keep_existing";
  } else if (existing.deathYear === null) {
    fieldDispositions.deathDate = "fill_blank";
    deathDateText = incDeathText;
    if (incDeathYear !== null) {
      corePatch.deathYear = incDeathYear;
      corePatch.isLiving = false;
    }
  } else if (incDeathYear !== null && incDeathYear === existing.deathYear) {
    fieldDispositions.deathDate = "same";
  } else if (overrides.has("deathDate")) {
    fieldDispositions.deathDate = "override";
    deathDateText = incDeathText;
    if (incDeathYear !== null) {
      corePatch.deathYear = incDeathYear;
      corePatch.isLiving = false;
    }
  } else {
    fieldDispositions.deathDate = "conflict_kept";
  }

  // Guard ck_person_life_years: deathYear must be >= birthYear and isLiving = false when deathYear != null
  const effectiveBirthYear = corePatch.birthYear ?? existing.birthYear;
  const effectiveDeathYear = corePatch.deathYear ?? existing.deathYear;
  if (
    effectiveBirthYear !== null &&
    effectiveDeathYear !== null &&
    effectiveDeathYear < effectiveBirthYear
  ) {
    delete corePatch.deathYear;
  }
  if (corePatch.isLiving === true && effectiveDeathYear !== null) {
    corePatch.deathYear = null;
  }

  const nextBiography = resolveTextField(
    "biography",
    incoming.biography,
    existing.biography,
  );
  if (nextBiography !== null) {
    corePatch.biography = nextBiography;
  }

  const attributes: MemberMergePlan["attributes"] = [];
  const nextEducation = resolveTextField(
    "education",
    incoming.education,
    existing.education,
  );
  if (nextEducation !== null) {
    attributes.push({ kind: "education_level", value: nextEducation });
  }

  const nextOccupation = resolveTextField(
    "occupation",
    incoming.occupation,
    existing.occupation,
  );
  if (nextOccupation !== null) {
    attributes.push({ kind: "occupation", value: nextOccupation });
  }

  const nextPhone = resolveSensitiveField(
    "phone",
    incoming.phone,
    existing.phoneMasked,
  );
  if (nextPhone !== null) {
    attributes.push({ kind: "phone", value: nextPhone });
  }

  const nextIdCard = resolveSensitiveField(
    "idCard",
    incoming.idCard,
    existing.idCardMasked,
  );
  if (nextIdCard !== null) {
    attributes.push({ kind: "id_card", value: nextIdCard });
  }

  const currentResidence = resolveTextField(
    "currentResidence",
    incoming.currentResidence,
    existing.currentResidence,
  );

  // avatarMediaId
  const incAvatar = incoming.avatarMediaId ?? null;
  let avatarMediaId: string | null = null;
  if (!incAvatar) {
    fieldDispositions.avatarMediaId = "keep_existing";
  } else if (!existing.avatarAssetId) {
    fieldDispositions.avatarMediaId = "fill_blank";
    avatarMediaId = incAvatar;
  } else if (incAvatar === existing.avatarAssetId) {
    fieldDispositions.avatarMediaId = "same";
  } else if (overrides.has("avatarMediaId")) {
    fieldDispositions.avatarMediaId = "override";
    avatarMediaId = incAvatar;
  } else {
    fieldDispositions.avatarMediaId = "conflict_kept";
  }

  return {
    fieldDispositions,
    corePatch,
    primaryNameValue,
    courtesyName,
    artName,
    birthDateText,
    deathDateText,
    attributes,
    currentResidence,
    avatarMediaId,
  };
}
