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
  applyBiographyAffixes,
  selectBiographyProfile,
  type ResolvedBiographyTemplate,
} from './biographyTemplate';
import {
  type BiographyFormatOptions,
  type BiographyTextRun,
  DEFAULT_LIFE_FACTS_BUDGET,
  formatBirthPhrase,
  formatDeathPhrase,
  formatSpouseFullName,
  type GenerateBiographyOptions,
  mergeAdjacentRuns,
  resolveMissingVitalClauses,
  shouldOmitEmptyBiography,
  TRAILING_PUNCT_RE,
} from './biographyTypes';
import {
  createTopologyLookups,
  type LineageGraphIndex,
  type ReadModelTopologyLookups,
} from './lineageGraphIndex';

/**
 * 人物模板行传富文本片段渲染器（P3-2B / ADR-0121）：
 * 支持词条级前/后缀、换行、空格与加粗片段生成。
 */

function formatBirthItemText(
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

function formatDeathItemText(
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
    prevSeparator =
      baseSep === 'auto' && hasTrailingSpace ? 'space' : baseSep;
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

function buildSpouseRunEntriesWithTemplate(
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

  // 未成年人（在世且 < 18 岁）隐私脱敏不变量：不受模板配置覆盖，不输出「失考」
  const minorHead = [identity.genLabel, rankText, identity.nameLabel]
    .filter(Boolean)
    .join(' ');
  const minorText = tryFormatMinorBiographyText(
    person,
    minorHead,
    identity.birthYear,
    referenceYear,
    options.format?.birthDateFormat,
  );
  if (minorText !== null) {
    return [{ text: minorText, bold: false }];
  }

  const fmt = options.format;
  const lifeBudget = options.lifeFactsBudget ?? DEFAULT_LIFE_FACTS_BUDGET;
  const profileItems = selectBiographyProfile(
    resolvedTemplate,
    identity.isSpouse,
    person.sex,
  );

  const firstItem = profileItems[0];
  const rankFirstInHeader =
    Boolean(rankText) && firstItem?.key === 'rank' && firstItem?.enabled;

  const aliases = extractAliasBuckets(person);
  const lifeFacts = buildCategorizedLifeFacts(person, lifeBudget);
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
    if (identity.genLabel) headRuns.push({ text: `${identity.genLabel} `, bold: false });
    headRuns.push({ text: rankAffixed, bold: Boolean(firstItem.bold) });
    if (identity.nameLabel) headRuns.push({ text: ` ${identity.nameLabel}`, bold: false });
    pushRuns(
      'header',
      headRuns,
      { nextSeparator: firstItem.separator ?? 'auto' },
      false,
    );
  } else {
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
            lifeBudget,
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
