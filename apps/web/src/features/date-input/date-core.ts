import type { GenealogyDate } from '@yunpu/shared';
import { normalizeDatePoint } from './calendar-adapter';
import { stripPrecisionParts, toCalendarDatePoint } from './date-points';

export {
  MAX_ORIGINAL_TEXT_LENGTH,
  cloneGenealogyDate,
  createDefaultGenealogyDate,
  createDefaultPoint,
  derivePrecisionFromParts,
  stripPrecisionParts,
  toCalendarDatePoint,
} from './date-points';
export {
  type DateValidationResult,
  validateGenealogyDate,
} from './date-validation';
export { convertCalendarPoint } from './date-conversion';

export function finalizeGenealogyDate(draft: GenealogyDate): GenealogyDate {
  if (draft.kind === 'phrase') {
    return {
      schemaVersion: 1,
      kind: 'phrase',
      originalText: draft.originalText.trim(),
      calendarHint: draft.calendarHint ?? null,
      time: draft.time ?? null,
    };
  }

  if (draft.kind === 'range') {
    return {
      schemaVersion: 1,
      kind: 'range',
      start: stripPrecisionParts(draft.start),
      end: stripPrecisionParts(draft.end),
      time: draft.time ?? null,
      originalText: draft.originalText?.trim() || null,
    };
  }

  const cleanedPoint = stripPrecisionParts(toCalendarDatePoint(draft));
  const normalized = normalizeDatePoint(cleanedPoint);

  return {
    schemaVersion: 1,
    kind: 'date',
    ...cleanedPoint,
    qualifier: draft.qualifier,
    time: draft.time ?? null,
    originalText: draft.originalText?.trim() || null,
    normalized,
  };
}
