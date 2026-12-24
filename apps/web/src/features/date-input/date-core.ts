import type { GenealogyDate } from '@yunpu/shared';
import { formatCanonicalLunarPhrase } from './date-format';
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
      schemaVersion: 2,
      kind: 'phrase',
      phrase: draft.phrase.trim(),
      ...(draft.calendarHint ? { calendarHint: draft.calendarHint } : {}),
      ...(draft.time ? { time: draft.time } : {}),
    };
  }

  if (draft.kind === 'range') {
    const phrase = draft.phrase?.trim();
    return {
      schemaVersion: 2,
      kind: 'range',
      start: stripPrecisionParts(draft.start),
      end: draft.end ? stripPrecisionParts(draft.end) : null,
      ...(phrase ? { phrase } : {}),
      ...(draft.time ? { time: draft.time } : {}),
    };
  }

  const cleanedPoint = stripPrecisionParts(toCalendarDatePoint(draft));
  const explicitPhrase = draft.phrase?.trim();

  if (cleanedPoint.calendar === 'lunar') {
    const phrase =
      explicitPhrase ||
      formatCanonicalLunarPhrase(cleanedPoint.lunar, cleanedPoint.precision, draft.time);
    return {
      schemaVersion: 2,
      kind: 'date',
      calendar: 'lunar',
      qualifier: draft.qualifier,
      precision: cleanedPoint.precision,
      ...(cleanedPoint.date ? { date: cleanedPoint.date } : {}),
      phrase,
      lunar: cleanedPoint.lunar,
      ...(draft.time ? { time: draft.time } : {}),
    };
  }

  return {
    schemaVersion: 2,
    kind: 'date',
    calendar: 'gregorian',
    qualifier: draft.qualifier,
    precision: cleanedPoint.precision,
    date: cleanedPoint.date,
    ...(explicitPhrase ? { phrase: explicitPhrase } : {}),
    ...(draft.time ? { time: draft.time } : {}),
  };
}
