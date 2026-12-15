import type {
  PersonBindingCandidate,
  PersonBindingCandidatesPayload,
  PersonSex,
} from "@yunpu/shared";

export interface CandidateScoringInput {
  q?: string;
  sex?: PersonSex;
  birthYear?: number;
  fatherName?: string;
}

export interface RawCandidateRecord {
  personId: string;
  lineageId: string;
  lineageName: string;
  displayName: string;
  secondaryNames: string[];
  sex: PersonSex;
  isLiving: boolean;
  birthYear: number | null;
  deathYear: number | null;
  generationWord: string | null;
  generation: number | null;
  fatherName: string | null;
  motherName: string | null;
  spouseNames: string[];
  childrenCount: number;
  isBound: boolean;
}

function normalizeText(value: string | null | undefined): string {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

/**
 * ADR-0094 加权容错打分器：
 * - 谱系中常有缺录出生年或父亲名的情况，缺项不直接淘汰，而是命中加分、明显冲突降权；
 * - 严格按「在世未绑定 > 在世已绑定 > 已故」基线分叠加工况匹配分。
 */
export function scoreBindingCandidate(
  record: RawCandidateRecord,
  criteria: CandidateScoringInput,
): PersonBindingCandidate {
  const reasons: string[] = [];
  let score = 0;

  // 1. 绑定可行性基线分
  if (record.isLiving && !record.isBound) {
    score += 100;
  } else if (record.isLiving && record.isBound) {
    score += 20;
  }

  // 2. 姓名 / 字号匹配分
  const q = normalizeText(criteria.q);
  if (q) {
    const primary = normalizeText(record.displayName);
    const secondaries = record.secondaryNames.map(normalizeText).filter(Boolean);
    if (primary === q) {
      score += 60;
      reasons.push("姓名精确匹配");
    } else if (secondaries.includes(q)) {
      score += 50;
      reasons.push("字号精确匹配");
    } else if (primary.includes(q) || secondaries.some((n) => n.includes(q))) {
      score += 30;
      reasons.push("姓名相近");
    }
  }

  // 3. 父亲姓名匹配分
  const fatherQuery = normalizeText(criteria.fatherName);
  if (fatherQuery) {
    const fatherActual = normalizeText(record.fatherName);
    if (fatherActual) {
      if (fatherActual === fatherQuery) {
        score += 45;
        reasons.push("父亲姓名一致");
      } else if (
        fatherActual.includes(fatherQuery) ||
        fatherQuery.includes(fatherActual)
      ) {
        score += 25;
        reasons.push("父亲姓名相近");
      } else {
        score -= 15;
      }
    }
  }

  // 4. 出生年份匹配分（±2 岁容错，应对农历/虚岁误差）
  if (typeof criteria.birthYear === "number" && Number.isInteger(criteria.birthYear)) {
    if (typeof record.birthYear === "number") {
      const diff = Math.abs(record.birthYear - criteria.birthYear);
      if (diff === 0) {
        score += 35;
        reasons.push("出生年一致");
      } else if (diff <= 2) {
        score += 20;
        reasons.push("出生年相近");
      } else if (diff > 5) {
        score -= 15;
      }
    }
  }

  // 5. 性别匹配分
  if (criteria.sex && criteria.sex !== "unknown") {
    if (record.sex === criteria.sex) {
      score += 15;
      reasons.push("性别一致");
    } else if (record.sex !== "unknown") {
      score -= 20;
    }
  }

  return {
    ...record,
    score,
    matchReasons: reasons,
  };
}

export function rankBindingCandidates(
  records: readonly RawCandidateRecord[],
  criteria: CandidateScoringInput,
  limit: number,
): PersonBindingCandidatesPayload {
  const scored = records.map((r) => scoreBindingCandidate(r, criteria));
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.isLiving !== b.isLiving) return a.isLiving ? -1 : 1;
    if (a.isBound !== b.isBound) return a.isBound ? 1 : -1;
    const byA = a.birthYear ?? -9999;
    const byB = b.birthYear ?? -9999;
    if (byB !== byA) return byB - byA;
    return a.displayName.localeCompare(b.displayName, "zh-Hans-CN");
  });

  const lineageMap = new Map<string, { id: string; name: string; count: number }>();
  for (const item of scored) {
    const existing = lineageMap.get(item.lineageId);
    if (existing) {
      existing.count += 1;
    } else {
      lineageMap.set(item.lineageId, {
        id: item.lineageId,
        name: item.lineageName,
        count: 1,
      });
    }
  }

  return {
    candidates: scored.slice(0, Math.max(1, limit)),
    lineages: Array.from(lineageMap.values()).sort((a, b) => b.count - a.count),
  };
}
