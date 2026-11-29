import type {
  GenealogyDateInput,
  PersonDeathInfoInput,
  UpdatePersonInput,
} from "@yunpu/shared";
import { validationError } from "../../lib/errors";

// Private helper shard for the Person public service interface. It owns the
// date/life-invariant rules shared by create, update and aggregate writes.

export function extractGregorianYear(
  date: GenealogyDateInput | null | undefined,
): number | undefined {
  if (!date || date.kind !== "date" || date.calendar !== "gregorian") {
    return undefined;
  }
  const parts = date.parts as { year?: unknown };
  return typeof parts.year === "number" && Number.isInteger(parts.year)
    ? parts.year
    : undefined;
}

export function assertLivingDeathConsistency(
  isLiving: boolean,
  deathInfo: PersonDeathInfoInput | null | undefined,
): void {
  if (isLiving && deathInfo) {
    throw validationError({
      deathInfo: ["在世人物不能填写死亡或葬地信息"],
    });
  }
}

export function resolveUpdateLifeYears(values: {
  birthYear?: number | null;
  deathYear?: number | null;
  birthInfo?: UpdatePersonInput["birthInfo"];
  deathInfo?: UpdatePersonInput["deathInfo"];
}): {
  birthYear: number | null | undefined;
  deathYear: number | null | undefined;
} {
  const birthYear =
    values.birthYear !== undefined
      ? values.birthYear
      : values.birthInfo !== undefined
        ? (extractGregorianYear(values.birthInfo?.structuredDate) ?? null)
        : undefined;
  const deathYear =
    values.deathYear !== undefined
      ? values.deathYear
      : values.deathInfo !== undefined
        ? (extractGregorianYear(values.deathInfo?.structuredDate) ?? null)
        : undefined;
  return { birthYear, deathYear };
}
