import type {
  BookBiographyItemConfig,
  BookBiographySeparator,
  BookBirthDateFormat,
  BookDeathDateFormat,
} from '@yunpu/shared';
import type { PersonDto } from '../api';
import {
  computeUnifiedAge,
  formatOrderedSpouseTitle,
  type FormattedBiographyDate,
} from './biographyChronology';
import {
  buildCategorizedLifeFacts,
  extractAliasBuckets,
  extractPersonVitalSnapshot,
  formatPlaceByItemFormat,
  formatVitalDateByItemFormat,
} from './biographyFactsExtractor';
import {
  applyBiographyAffixes,
  selectBiographyProfile,
  type ResolvedBiographyTemplate,
} from './biographyTemplate';
import {
  type BiographyFormatOptions,
  type BiographyTextRun,
  formatBirthPhrase,
  formatDeathPhrase,
  formatSpouseFullName,
  mergeAdjacentRuns,
  TRAILING_PUNCT_RE,
} from './biographyTypes';
import type { ReadModelTopologyLookups } from './lineageGraphIndex';

export function formatBirthItemText(
  formatted: FormattedBiographyDate,
  item: BookBiographyItemConfig,
  legacyFmt?: BookBirthDateFormat,
): string {
  if (item.prefix !== undefined || item.suffix !== undefined) {
    const core = applyBiographyAffixes(
      formatted.dateText,
      item.prefix,
      item.suffix,
    );
    return `${core}${formatted.missingSuffix}`;
  }
  return formatBirthPhrase(formatted, legacyFmt);
}

export function formatDeathItemText(
  formatted: FormattedBiographyDate,
  item: BookBiographyItemConfig,
  legacyFmt?: BookDeathDateFormat,
): string {
  if (item.prefix !== undefined || item.suffix !== undefined) {
    const core = applyBiographyAffixes(
      formatted.dateText,
      item.prefix,
      item.suffix,
    );
    return `${core}${formatted.missingSuffix}`;
  }
  return formatDeathPhrase(formatted, legacyFmt);
}

function renderSpouseDetailRuns(
  spouse: PersonDto,
  items: readonly BookBiographyItemConfig[],
  fmt: BiographyFormatOptions | undefined,
  lifeBudget: number,
  _partnerSex: string | null | undefined,
  _partnerBurialPlace: string,
): BiographyTextRun[] {
  const aliases = extractAliasBuckets(spouse);
  const lifeFacts = buildCategorizedLifeFacts(spouse, lifeBudget);
  const vitals = extractPersonVitalSnapshot(
    spouse,
    fmt?.ageConvention ?? 'virtual',
  );

  const runs: BiographyTextRun[] = [];
  let hasPrev = false;
  let prevEndedWithPunct = false;
  let prevSeparator: BookBiographySeparator = 'auto';

  const pushSpouseClause = (
    text: string,
    item: BookBiographyItemConfig,
    isFirstOfItem: boolean,
  ) => {
    const hasTrailingSpace = /[ \u3000]+$/.test(text);
    const clean = text.trim();
    if (!clean) return;
    if (hasPrev) {
      const sep = isFirstOfItem ? prevSeparator : 'auto';
      if (sep === 'newline' || (isFirstOfItem && item.newline)) {
        runs.push({ text: '\n', bold: false });
      } else if (sep === 'space' || (isFirstOfItem && item.space)) {
        runs.push({ text: ' ', bold: false });
      } else if (sep === 'none') {
        // 紧贴无分隔
      } else if (!prevEndedWithPunct) {
        runs.push({ text: '，', bold: false });
      }
    }
    runs.push({ text: clean, bold: Boolean(item.bold) });
    hasPrev = true;
    prevEndedWithPunct = TRAILING_PUNCT_RE.test(clean);
    const baseSep = item.separator ?? 'auto';
    prevSeparator = baseSep === 'auto' && hasTrailingSpace ? 'space' : baseSep;
  };

  for (const item of items) {
    if (!item.enabled) continue;
    let emittedInItem = 0;
    const emit = (text: string) => {
      if (!text.trim()) return;
      pushSpouseClause(text, item, emittedInItem === 0);
      emittedInItem += 1;
    };

    switch (item.key) {
      case 'zi':
        for (const v of aliases.zi)
          emit(applyBiographyAffixes(v, item.prefix, item.suffix));
        break;
      case 'hao':
        for (const v of aliases.hao)
          emit(applyBiographyAffixes(v, item.prefix, item.suffix));
        break;
      case 'common_name':
        for (const v of aliases.commonNames)
          emit(applyBiographyAffixes(v, item.prefix, item.suffix));
        break;
      case 'other_names':
        if (aliases.otherNames.length > 0) {
          emit(
            applyBiographyAffixes(
              aliases.otherNames.join('、'),
              item.prefix,
              item.suffix,
            ),
          );
        }
        break;
      case 'posthumous':
        for (const v of aliases.posthumous)
          emit(applyBiographyAffixes(v, item.prefix, item.suffix));
        break;
      case 'birth_date': {
        const spBirth = formatVitalDateByItemFormat(
          vitals.birthEv,
          spouse.birthYear,
          'birth',
          Boolean(spouse.isLiving),
          item.format,
        );
        if (spBirth) {
          emit(formatBirthItemText(spBirth, item, fmt?.birthDateFormat));
        }
        break;
      }
      case 'birth_place': {
        const spBirthPlace = formatPlaceByItemFormat(
          spouse,
          vitals.birthEv,
          'birth',
          item.format,
        );
        if (spBirthPlace) {
          emit(applyBiographyAffixes(spBirthPlace, item.prefix, item.suffix));
        }
        break;
      }
      case 'education':
        if (lifeFacts.education)
          emit(
            applyBiographyAffixes(lifeFacts.education, item.prefix, item.suffix),
          );
        break;
      case 'career':
        if (lifeFacts.career)
          emit(applyBiographyAffixes(lifeFacts.career, item.prefix, item.suffix));
        break;
      case 'residence':
        if (lifeFacts.residence)
          emit(
            applyBiographyAffixes(lifeFacts.residence, item.prefix, item.suffix),
          );
        break;
      case 'other_facts':
        if (lifeFacts.other_facts)
          emit(
            applyBiographyAffixes(
              lifeFacts.other_facts,
              item.prefix,
              item.suffix,
            ),
          );
        break;
      case 'death_date':
        if (!spouse.isLiving) {
          const spDeath = formatVitalDateByItemFormat(
            vitals.deathEv,
            spouse.deathYear,
            'death',
            false,
            item.format,
          );
          if (spDeath) {
            emit(formatDeathItemText(spDeath, item, fmt?.deathDateFormat));
          }
          if (vitals.deathPlace) {
            emit(
              spDeath
                ? `卒地${vitals.deathPlace}`
                : `卒于${vitals.deathPlace}`,
            );
          }
        }
        break;
      case 'age':
        if (!spouse.isLiving) {
          const spAge = computeUnifiedAge(
            vitals.birthEv,
            vitals.deathEv,
            spouse.birthYear,
            spouse.deathYear,
            item.format?.ageConvention ?? fmt?.ageConvention ?? 'virtual',
          );
          if (spAge !== null) {
            emit(
              applyBiographyAffixes(
                String(spAge),
                item.prefix ?? '享年',
                item.suffix ?? '岁',
              ),
            );
          }
        }
        break;
      case 'burial_place':
        if (!spouse.isLiving) {
          const spBurialPlace = formatPlaceByItemFormat(
            spouse,
            vitals.burialEv,
            'burial',
            item.format,
          );
          if (vitals.burialDate || spBurialPlace) {
            emit(
              applyBiographyAffixes(
                [vitals.burialDate, spBurialPlace].filter(Boolean).join(''),
                item.prefix,
                item.suffix,
              ),
            );
          }
        }
        break;
      default:
        break;
    }
  }
  return mergeAdjacentRuns(runs);
}

export function buildSpouseRunEntriesWithTemplate(
  person: PersonDto,
  spouses: PersonDto[],
  topology: ReadModelTopologyLookups,
  personBurialPlace: string,
  resolvedTemplate: ResolvedBiographyTemplate,
  fmt: BiographyFormatOptions | undefined,
  lifeBudget: number,
  spouseItem: BookBiographyItemConfig,
): BiographyTextRun[][] {
  if (spouses.length === 0) return [];

  const hasExplicitPrefix = spouseItem.prefix !== undefined;
  const configuredPrefix = (spouseItem.prefix ?? '').trim();

  const entries = spouses.map((sp, index) => {
    const rawRel = topology.getRankLabel(sp.id)?.trim() || '';
    let rel: string;
    if (hasExplicitPrefix) {
      if (index === 0) {
        rel = configuredPrefix;
      } else if (
        rawRel &&
        rawRel !== '配' &&
        rawRel !== '夫' &&
        rawRel !== '妻'
      ) {
        rel = rawRel;
      } else if (configuredPrefix === '配') {
        rel =
          index === 1
            ? '继配'
            : formatOrderedSpouseTitle({
                personSex: 'male',
                spouseSex: sp.sex,
                index,
              });
      } else if (configuredPrefix === '适') {
        rel =
          index === 1
            ? '再适'
            : formatOrderedSpouseTitle({
                personSex: 'female',
                spouseSex: sp.sex,
                index,
              });
      } else {
        rel = configuredPrefix;
      }
    } else {
      rel = formatOrderedSpouseTitle({
        personSex: person.sex,
        spouseSex: sp.sex,
        index,
        manualLabel: rawRel,
      });
    }
    const fullName = formatSpouseFullName(sp);
    const spProfile = selectBiographyProfile(resolvedTemplate, true, sp.sex);
    const detailRuns = renderSpouseDetailRuns(
      sp,
      spProfile,
      fmt,
      lifeBudget,
      person.sex,
      personBurialPlace,
    );
    return { rel, fullName, detailRuns };
  });

  const itemBold = Boolean(spouseItem.bold);
  const allDataless = entries.every((entry) => entry.detailRuns.length === 0);
  if (entries.length > 1 && allDataless) {
    const combined = applyBiographyAffixes(
      entries.map((entry) => `${entry.rel}${entry.fullName}`).join('、'),
      undefined,
      spouseItem.suffix,
    );
    return [[{ text: combined, bold: itemBold }]];
  }

  return entries.map((entry) => {
    const head = applyBiographyAffixes(
      `${entry.rel}${entry.fullName}`,
      undefined,
      entry.detailRuns.length === 0 ? spouseItem.suffix : undefined,
    );
    if (entry.detailRuns.length === 0) {
      return [{ text: head, bold: itemBold }];
    }
    const runs: BiographyTextRun[] = [{ text: head, bold: itemBold }];
    const firstDetailText = entry.detailRuns[0]?.text ?? '';
    if (!firstDetailText.startsWith('\n') && !firstDetailText.startsWith(' ')) {
      runs.push({ text: '，', bold: false });
    }
    for (const r of entry.detailRuns) {
      runs.push({ text: r.text, bold: Boolean(r.bold || itemBold) });
    }
    if (spouseItem.suffix?.trim()) {
      const last = runs[runs.length - 1];
      if (last) {
        last.text = applyBiographyAffixes(
          last.text,
          undefined,
          spouseItem.suffix,
        );
      }
    }
    return mergeAdjacentRuns(runs);
  });
}
