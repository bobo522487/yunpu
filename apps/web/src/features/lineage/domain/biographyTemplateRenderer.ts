import type {
  BookBiographyItemConfig,
  BookBiographySeparator,
} from '@yunpu/shared';
import type { PersonDto } from '../api';
import { computeUnifiedAge } from './biographyChronology';
import {
  buildCategorizedLifeFacts,
  buildChildrenSentence,
  buildRankText,
  extractAliasBuckets,
  extractPersonVitalSnapshot,
  formatPlaceByItemFormat,
  formatVitalDateByItemFormat,
  resolvePersonIdentityContext,
  tryFormatMinorBiographyText,
} from './biographyFactsExtractor';
import {
  buildSpouseRunEntriesWithTemplate,
  formatBirthItemText,
  formatDeathItemText,
} from './biographySpouseRuns';
import {
  applyBiographyAffixes,
  selectBiographyProfile,
  type ResolvedBiographyTemplate,
} from './biographyTemplate';
import {
  type BiographyTextRun,
  type GenerateBiographyOptions,
  mergeAdjacentRuns,
  resolveMissingVitalClauses,
  shouldOmitEmptyBiography,
  TRAILING_PUNCT_RE,
} from './biographyTypes';
import {
  createTopologyLookups,
  type LineageGraphIndex,
} from './lineageGraphIndex';

/**
 * 人物模板行传富文本片段渲染器（P3-2B / ADR-0121）：
 * 支持词条级前/后缀、换行、空格与加粗片段生成。
 */

export function generateTemplateBiographyRuns(
  person: PersonDto,
  allPersons: PersonDto[],
  graphIndex: LineageGraphIndex,
  options: GenerateBiographyOptions,
  resolvedTemplate: ResolvedBiographyTemplate,
): BiographyTextRun[] {
  const clanSurname = options.clanSurname?.trim() || '';
  const topology =
    options.lookups ?? createTopologyLookups(allPersons, graphIndex);
  const personById = new Map(allPersons.map((p) => [p.id, p]));
  const identity = resolvePersonIdentityContext(person, graphIndex, clanSurname);
  const referenceYear = options.referenceYear ?? new Date().getFullYear();

  const rankText = buildRankText(
    person,
    identity.isSpouse,
    identity.effectiveSurname,
    identity.generation,
    graphIndex,
    personById,
    topology,
  );

  const fmt = options.format;
  const omitHeaderIdentity = Boolean(fmt?.omitHeaderIdentity);
  // 未成年人（在世且 < 18 岁）隐私脱敏不变量：不受模板配置覆盖，不输出「失考」
  const minorHead = omitHeaderIdentity
    ? rankText
    : [identity.genLabel, rankText, identity.nameLabel]
        .filter(Boolean)
        .join(' ');
  const minorText = tryFormatMinorBiographyText(
    person,
    minorHead,
    identity.birthYear,
    referenceYear,
    fmt?.birthDateFormat,
  );
  if (minorText !== null) {
    return [{ text: minorText, bold: false }];
  }

  const profileItems = selectBiographyProfile(
    resolvedTemplate,
    identity.isSpouse,
    person.sex,
  );

  const firstItem = profileItems[0];
  const rankFirstInHeader =
    Boolean(rankText) && firstItem?.key === 'rank' && firstItem?.enabled;

  const aliases = extractAliasBuckets(person);
  const lifeFacts = buildCategorizedLifeFacts(person);
  const vitals = extractPersonVitalSnapshot(
    person,
    fmt?.ageConvention ?? 'virtual',
  );

  const hasBirth = Boolean(vitals.birthFormatted || vitals.birthPlace);
  const hasDeath = Boolean(vitals.deathFormatted || vitals.deathPlace);
  const hasBurial = Boolean(vitals.burialDate || vitals.burialPlace);
  const missingVitals = !person.isLiving
    ? resolveMissingVitalClauses(hasBirth, hasDeath, hasBurial)
    : null;

  const birthDateEnabled = profileItems.some(
    (i) => i.key === 'birth_date' && i.enabled,
  );
  const deathDateEnabled = profileItems.some(
    (i) => i.key === 'death_date' && i.enabled,
  );
  const burialEnabled = profileItems.some(
    (i) => i.key === 'burial_place' && i.enabled,
  );

  type SegmentGroup =
    | 'header'
    | 'birth'
    | 'life'
    | 'death'
    | 'spouses'
    | 'children';
  const runs: BiographyTextRun[] = [];
  let prevGroup: SegmentGroup | null = null;
  let prevEndedWithPunct = false;
  let prevSeparator: BookBiographySeparator = 'auto';
  let substantiveCount = 0;
  let combinedMissingInserted = false;

  const pushRuns = (
    group: SegmentGroup,
    itemRuns: BiographyTextRun[],
    opts: {
      newline?: boolean;
      space?: boolean;
      nextSeparator?: BookBiographySeparator;
      forceNewSentence?: boolean;
    } = {},
    isSubstantive = true,
  ) => {
    const cleaned = mergeAdjacentRuns(
      itemRuns.filter((r) => r.text.length > 0),
    );
    if (cleaned.length === 0) return;

    if (prevGroup !== null) {
      if (prevSeparator === 'newline' || opts.newline) {
        runs.push({ text: '\n', bold: false });
      } else if (prevSeparator === 'space' || opts.space) {
        runs.push({ text: ' ', bold: false });
      } else if (prevSeparator === 'none') {
        // 紧贴无分隔
      } else if (!prevEndedWithPunct) {
        if (fmt?.biographyPunctuation === 'space') {
          runs.push({ text: ' ', bold: false });
        } else {
          const isGroupBreak = Boolean(opts.forceNewSentence);
          const sep =
            fmt?.biographyPunctuation === 'punctuation_no_period'
              ? '，'
              : isGroupBreak
                ? '。'
                : '，';
          runs.push({ text: sep, bold: false });
        }
      }
    }

    runs.push(...cleaned);
    prevGroup = group;
    const lastText = cleaned[cleaned.length - 1]?.text ?? '';
    prevEndedWithPunct = TRAILING_PUNCT_RE.test(lastText);
    prevSeparator = opts.nextSeparator ?? 'auto';
    if (isSubstantive) substantiveCount += 1;
  };

  const pushItemText = (
    group: SegmentGroup,
    text: string,
    item: BookBiographyItemConfig,
    isFirstOfItem: boolean,
    isSubstantive = true,
  ) => {
    const hasTrailingSpace = /[ \u3000]+$/.test(text);
    const clean = text.trim();
    if (!clean) return;
    const baseSep = item.separator ?? 'auto';
    pushRuns(
      group,
      [{ text: clean, bold: Boolean(item.bold) }],
      {
        newline: isFirstOfItem ? Boolean(item.newline) : false,
        space: isFirstOfItem ? Boolean(item.space) : false,
        nextSeparator:
          baseSep === 'auto' && hasTrailingSpace ? 'space' : baseSep,
      },
      isSubstantive,
    );
  };

  if (rankFirstInHeader && firstItem) {
    const rankAffixed = applyBiographyAffixes(
      rankText,
      firstItem.prefix,
      firstItem.suffix,
    );
    const headRuns: BiographyTextRun[] = [];
    if (!omitHeaderIdentity && identity.genLabel) {
      headRuns.push({ text: `${identity.genLabel} `, bold: false });
    }
    headRuns.push({ text: rankAffixed, bold: Boolean(firstItem.bold) });
    if (!omitHeaderIdentity && identity.nameLabel) {
      headRuns.push({ text: ` ${identity.nameLabel}`, bold: false });
    }
    pushRuns(
      'header',
      headRuns,
      { nextSeparator: firstItem.separator ?? 'auto' },
      false,
    );
  } else if (!omitHeaderIdentity) {
    const headBase = [identity.genLabel, identity.nameLabel]
      .filter(Boolean)
      .join(' ');
    if (headBase) {
      pushRuns('header', [{ text: headBase, bold: false }], {}, false);
    }
  }

  for (const item of profileItems) {
    if (!item.enabled) continue;
    let emittedInItem = 0;
    const emit = (group: SegmentGroup, text: string, isSubstantive = true) => {
      if (!text.trim()) return;
      pushItemText(group, text, item, emittedInItem === 0, isSubstantive);
      emittedInItem += 1;
    };

    switch (item.key) {
      case 'zi':
        for (const v of aliases.zi) {
          emit(
            'header',
            applyBiographyAffixes(v, item.prefix, item.suffix),
            false,
          );
        }
        break;
      case 'hao':
        for (const v of aliases.hao) {
          emit(
            'header',
            applyBiographyAffixes(v, item.prefix, item.suffix),
            false,
          );
        }
        break;
      case 'common_name':
        for (const v of aliases.commonNames) {
          emit(
            'header',
            applyBiographyAffixes(v, item.prefix, item.suffix),
            false,
          );
        }
        break;
      case 'other_names':
        if (aliases.otherNames.length > 0) {
          emit(
            'header',
            applyBiographyAffixes(
              aliases.otherNames.join('、'),
              item.prefix,
              item.suffix,
            ),
            false,
          );
        }
        break;
      case 'rank':
        if (rankText && !rankFirstInHeader) {
          emit(
            'header',
            applyBiographyAffixes(rankText, item.prefix, item.suffix),
            false,
          );
        }
        break;
      case 'birth_date': {
        const itemBirth = formatVitalDateByItemFormat(
          vitals.birthEv,
          person.birthYear,
          'birth',
          Boolean(person.isLiving),
          item.format,
        );
        const omitMissing = item.format?.missingPolicy === 'omit';
        if (itemBirth) {
          emit(
            'birth',
            formatBirthItemText(itemBirth, item, fmt?.birthDateFormat),
          );
        } else if (!omitMissing && missingVitals?.birthMissing) {
          emit('birth', missingVitals.birthMissing);
        } else if (
          !omitMissing &&
          missingVitals?.combinedMissing &&
          !hasBirth &&
          !combinedMissingInserted
        ) {
          emit('death', missingVitals.combinedMissing);
          combinedMissingInserted = true;
        }
        break;
      }
      case 'birth_place': {
        const bp = formatPlaceByItemFormat(
          person,
          vitals.birthEv,
          'birth',
          item.format,
        );
        if (bp) {
          emit('birth', applyBiographyAffixes(bp, item.prefix, item.suffix));
        }
        break;
      }
      case 'education':
        if (lifeFacts.education) {
          emit(
            'life',
            applyBiographyAffixes(
              lifeFacts.education,
              item.prefix,
              item.suffix,
            ),
          );
        }
        break;
      case 'career':
        if (lifeFacts.career) {
          emit(
            'life',
            applyBiographyAffixes(lifeFacts.career, item.prefix, item.suffix),
          );
        }
        break;
      case 'residence':
        if (lifeFacts.residence) {
          emit(
            'life',
            applyBiographyAffixes(
              lifeFacts.residence,
              item.prefix,
              item.suffix,
            ),
          );
        }
        break;
      case 'other_facts':
        if (lifeFacts.other_facts) {
          emit(
            'life',
            applyBiographyAffixes(
              lifeFacts.other_facts,
              item.prefix,
              item.suffix,
            ),
          );
        }
        break;
      case 'death_date':
        if (!person.isLiving) {
          const itemDeath = formatVitalDateByItemFormat(
            vitals.deathEv,
            person.deathYear,
            'death',
            false,
            item.format,
          );
          const omitMissing = item.format?.missingPolicy === 'omit';
          if (itemDeath) {
            emit(
              'death',
              formatDeathItemText(itemDeath, item, fmt?.deathDateFormat),
            );
          } else if (!omitMissing && missingVitals?.deathMissing) {
            emit('death', missingVitals.deathMissing);
          } else if (
            !omitMissing &&
            missingVitals?.combinedMissing &&
            !combinedMissingInserted
          ) {
            emit('death', missingVitals.combinedMissing);
            combinedMissingInserted = true;
          }
          if (vitals.deathPlace) {
            emit(
              'death',
              itemDeath
                ? `卒地${vitals.deathPlace}`
                : `卒于${vitals.deathPlace}`,
            );
          }
        }
        break;
      case 'age':
        if (!person.isLiving) {
          const itemAge = computeUnifiedAge(
            vitals.birthEv,
            vitals.deathEv,
            person.birthYear,
            person.deathYear,
            item.format?.ageConvention ?? fmt?.ageConvention ?? 'virtual',
          );
          if (itemAge !== null) {
            emit(
              'death',
              applyBiographyAffixes(
                String(itemAge),
                item.prefix ?? '享年',
                item.suffix ?? '岁',
              ),
            );
          }
        }
        break;
      case 'posthumous':
        for (const v of aliases.posthumous) {
          emit('death', applyBiographyAffixes(v, item.prefix, item.suffix));
        }
        break;
      case 'burial_place':
        if (!person.isLiving) {
          const itemBurial = formatPlaceByItemFormat(
            person,
            vitals.burialEv,
            'burial',
            item.format,
          );
          if (vitals.burialDate || itemBurial) {
            emit(
              'death',
              applyBiographyAffixes(
                [vitals.burialDate, itemBurial].filter(Boolean).join(''),
                item.prefix,
                item.suffix,
              ),
            );
          } else if (missingVitals?.burialMissing) {
            emit('death', missingVitals.burialMissing);
          }
        }
        break;
      case 'spouses':
        if (!identity.isSpouse) {
          const spouses = topology.getSpouses(person.id);
          const spouseRunEntries = buildSpouseRunEntriesWithTemplate(
            person,
            spouses,
            topology,
            vitals.burialPlace,
            resolvedTemplate,
            fmt,
            item,
          );
          spouseRunEntries.forEach((spRuns, spIdx) => {
            pushRuns(
              'spouses',
              spRuns,
              {
                newline: spIdx === 0 ? Boolean(item.newline) : false,
                space: spIdx === 0 ? Boolean(item.space) : false,
                nextSeparator:
                  spIdx === spouseRunEntries.length - 1
                    ? (item.separator ?? 'auto')
                    : 'auto',
                forceNewSentence: true,
              },
              true,
            );
          });
        }
        break;
      case 'children':
        if (!identity.isSpouse) {
          const childSentence = buildChildrenSentence(
            person,
            identity.effectiveSurname,
            topology,
            item.format?.childrenPunctuation ?? fmt?.childrenPunctuation,
          );
          if (childSentence) {
            const affixed = applyBiographyAffixes(
              childSentence,
              item.prefix,
              item.suffix,
            );
            pushRuns(
              'children',
              [{ text: affixed, bold: Boolean(item.bold) }],
              {
                newline: Boolean(item.newline),
                space: Boolean(item.space),
                nextSeparator: item.separator ?? 'auto',
                forceNewSentence: true,
              },
              true,
            );
          }
        }
        break;
    }
  }

  if (
    !person.isLiving &&
    missingVitals?.combinedMissing &&
    !combinedMissingInserted &&
    (birthDateEnabled || deathDateEnabled || burialEnabled)
  ) {
    pushRuns(
      'death',
      [{ text: missingVitals.combinedMissing, bold: false }],
      { forceNewSentence: true },
      true,
    );
  }

  if (
    shouldOmitEmptyBiography(
      substantiveCount > 0,
      fmt?.emptyBiographyPolicy,
      person.sex,
    )
  ) {
    return [];
  }

  if (runs.length === 0) return [];
  const lastText = runs[runs.length - 1]?.text ?? '';
  if (
    lastText &&
    !TRAILING_PUNCT_RE.test(lastText) &&
    !lastText.endsWith('\n') &&
    fmt?.biographyPunctuation !== 'space' &&
    fmt?.biographyPunctuation !== 'punctuation_no_period'
  ) {
    runs.push({ text: '。', bold: false });
  }
  return mergeAdjacentRuns(runs);
}
