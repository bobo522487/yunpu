import type {
  BookBiographyItemConfig,
  BookBiographySeparator,
} from '@yunpu/shared';
import type { PersonDto } from '../../api';
import {
  computeUnifiedAge,
  formatOrderedSpouseTitle,
} from '../biographyChronology';
import {
  applyBiographyAffixes,
  selectBiographyProfile,
  unescapeBiographyAffix,
  type ResolvedBiographyTemplate,
} from '../biographyTemplate';
import {
  createTopologyLookups,
  type LineageGraphIndex,
  type ReadModelTopologyLookups,
} from '../lineageGraphIndex';
import {
  type BiographyFormatOptions,
  type BiographyTextRun,
  buildCategorizedLifeFacts,
  buildChildrenSentence,
  buildRankText,
  EULER_CHILDREN_SLOT_TOKEN,
  extractAliasBuckets,
  extractPersonVitalSnapshot,
  formatBirthItemText,
  formatDeathItemText,
  formatPlaceByItemFormat,
  formatSpouseFullName,
  formatVitalDateByItemFormat,
  type GenerateBiographyOptions,
  mergeAdjacentRuns,
  resolveMissingVitalClauses,
  resolvePersonIdentityContext,
  shouldOmitEmptyBiography,
  TRAILING_PUNCT_RE,
  tryFormatMinorBiographyText,
} from './facts';

type SegmentGroup =
  | 'header'
  | 'birth'
  | 'life'
  | 'death'
  | 'spouses'
  | 'children';

interface PushRunsOptions {
  newline?: boolean;
  space?: boolean;
  nextSeparator?: BookBiographySeparator;
  forceNewSentence?: boolean;
  ignorePrevSeparator?: boolean;
  leadingNewlineWhenEmpty?: boolean;
}

interface BiographyRunComposerOptions {
  punctuation: BiographyFormatOptions['biographyPunctuation'];
  preserveLeadingNewlineWhenEmpty?: boolean;
  usePrevSeparatorOnlyOnFirstOfItem?: boolean;
}

/**
 * 统一的模板行传并句与标点状态机：
 * 主人物与配偶详情共用同一套分隔符、换行、空格、标点与收尾句号规则。
 */
class BiographyRunComposer {
  private readonly punctuation: BiographyFormatOptions['biographyPunctuation'];
  private readonly preserveLeadingNewlineWhenEmpty: boolean;
  private readonly usePrevSeparatorOnlyOnFirstOfItem: boolean;
  private readonly runs: BiographyTextRun[] = [];
  private prevGroup: SegmentGroup | null = null;
  private prevEndedWithPunct = false;
  private prevSeparator: BookBiographySeparator = 'auto';
  private substantiveCount = 0;

  constructor(options: BiographyRunComposerOptions) {
    this.punctuation = options.punctuation;
    this.preserveLeadingNewlineWhenEmpty = Boolean(
      options.preserveLeadingNewlineWhenEmpty,
    );
    this.usePrevSeparatorOnlyOnFirstOfItem = Boolean(
      options.usePrevSeparatorOnlyOnFirstOfItem,
    );
  }

  getSubstantiveCount(): number {
    return this.substantiveCount;
  }

  pushRuns(
    group: SegmentGroup,
    itemRuns: BiographyTextRun[],
    opts: PushRunsOptions = {},
    isSubstantive = true,
  ): void {
    const cleaned = mergeAdjacentRuns(
      itemRuns.filter((r) => r.text.length > 0),
    );
    if (cleaned.length === 0) return;

    if (this.prevGroup !== null) {
      const sep = opts.ignorePrevSeparator ? 'auto' : this.prevSeparator;
      if (sep === 'newline' || opts.newline) {
        this.runs.push({ text: '\n', bold: false });
      } else if (sep === 'space' || opts.space) {
        this.runs.push({ text: ' ', bold: false });
      } else if (sep === 'none') {
        // 紧贴无分隔
      } else if (!this.prevEndedWithPunct) {
        if (this.punctuation === 'space') {
          this.runs.push({ text: ' ', bold: false });
        } else if (this.punctuation === 'none') {
          // 无断句符号
        } else {
          const isGroupBreak = Boolean(opts.forceNewSentence);
          const sepChar =
            this.punctuation === 'punctuation_no_period'
              ? '，'
              : isGroupBreak
                ? '。'
                : '，';
          this.runs.push({ text: sepChar, bold: false });
        }
      }
    } else if (opts.leadingNewlineWhenEmpty) {
      // 首条配偶详情前带 `\n`，留给上层在配偶名后直接换新行
      this.runs.push({ text: '\n', bold: false });
    }

    this.runs.push(...cleaned);
    this.prevGroup = group;
    const lastText = cleaned[cleaned.length - 1]?.text ?? '';
    this.prevEndedWithPunct = TRAILING_PUNCT_RE.test(lastText);
    this.prevSeparator = opts.nextSeparator ?? 'auto';
    if (isSubstantive) this.substantiveCount += 1;
  }

  pushItemText(
    group: SegmentGroup,
    text: string,
    item: BookBiographyItemConfig,
    isFirstOfItem: boolean,
    isSubstantive = true,
  ): void {
    const leadingNl = text.match(/^\n+/)?.[0] ?? '';
    const trailingNl = text.match(/\n+$/)?.[0] ?? '';
    const body = text.slice(leadingNl.length, text.length - trailingNl.length);
    const hasTrailingSpace = /[ \u3000]+$/.test(body);
    const clean = body.trim();
    if (!clean) return;
    const baseSep = item.separator ?? 'auto';
    this.pushRuns(
      group,
      [{ text: clean, bold: Boolean(item.bold) }],
      {
        newline:
          leadingNl.length > 0 || (isFirstOfItem ? Boolean(item.newline) : false),
        space: isFirstOfItem ? Boolean(item.space) : false,
        nextSeparator:
          trailingNl.length > 0
            ? 'newline'
            : baseSep === 'auto' && hasTrailingSpace
              ? 'space'
              : baseSep,
        ignorePrevSeparator:
          this.usePrevSeparatorOnlyOnFirstOfItem && !isFirstOfItem,
        leadingNewlineWhenEmpty:
          this.preserveLeadingNewlineWhenEmpty && leadingNl.length > 0,
      },
      isSubstantive,
    );
  }

  toRuns(options?: {
    appendTrailingPeriod?: boolean;
    childrenPunctuation?: BiographyFormatOptions['childrenPunctuation'];
  }): BiographyTextRun[] {
    if (this.runs.length === 0) return [];
    if (options?.appendTrailingPeriod) {
      const lastText = this.runs[this.runs.length - 1]?.text ?? '';
      const childrenPunctuation = options.childrenPunctuation;
      const omitTrailingPeriodForChildren =
        this.prevGroup === 'children' &&
        (childrenPunctuation === 'space' ||
          childrenPunctuation === 'punctuation_no_period' ||
          childrenPunctuation === 'none');
      if (
        lastText &&
        !TRAILING_PUNCT_RE.test(lastText) &&
        !lastText.endsWith('\n') &&
        !lastText.endsWith(EULER_CHILDREN_SLOT_TOKEN) &&
        this.punctuation !== 'space' &&
        this.punctuation !== 'punctuation_no_period' &&
        this.punctuation !== 'none' &&
        !omitTrailingPeriodForChildren
      ) {
        this.runs.push({ text: '。', bold: false });
      }
    }
    return mergeAdjacentRuns(this.runs);
  }
}

interface MissingVitalsTracker {
  missingVitals: ReturnType<typeof resolveMissingVitalClauses> | null;
  hasBirth: boolean;
  combinedMissingInserted: boolean;
  dispositionMissingInserted: boolean;
}

interface CommonPersonFieldContext {
  person: PersonDto;
  aliases: ReturnType<typeof extractAliasBuckets>;
  lifeFacts: ReturnType<typeof buildCategorizedLifeFacts>;
  vitals: ReturnType<typeof extractPersonVitalSnapshot>;
  commonNameItem: BookBiographyItemConfig | undefined;
  fmt: BiographyFormatOptions | undefined;
  missingTracker?: MissingVitalsTracker;
}

type FieldEmitter = (
  group: SegmentGroup,
  text: string,
  isSubstantive?: boolean,
) => void;

function resolveOtherNamesPrefix(
  item: BookBiographyItemConfig,
  commonNameItem: BookBiographyItemConfig | undefined,
  commonNamesCount: number,
): string {
  const ownPrefix = item.prefix?.trim() ?? '';
  if (ownPrefix) return ownPrefix;
  if (commonNamesCount === 0 && commonNameItem?.enabled) {
    return commonNameItem.prefix?.trim() ?? '';
  }
  return '';
}

/**
 * 渲染主人物与配偶共享的 17 项基础行传词条。
 * 返回 true 表示已处理该词条；返回 false 交由调用方处理角色专属词条。
 */
function emitCommonPersonField(
  item: BookBiographyItemConfig,
  ctx: CommonPersonFieldContext,
  emit: FieldEmitter,
): boolean {
  const { person, aliases, lifeFacts, vitals, commonNameItem, fmt, missingTracker } =
    ctx;

  const emitDispositionMissing = () => {
    if (
      missingTracker?.missingVitals?.burialMissing &&
      !missingTracker.dispositionMissingInserted
    ) {
      emit('death', missingTracker.missingVitals.burialMissing);
      missingTracker.dispositionMissingInserted = true;
    }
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
      return true;
    case 'hao':
      for (const v of aliases.hao) {
        emit(
          'header',
          applyBiographyAffixes(v, item.prefix, item.suffix),
          false,
        );
      }
      return true;
    case 'title':
      for (const v of aliases.titles) {
        emit(
          'header',
          applyBiographyAffixes(v, item.prefix, item.suffix),
          false,
        );
      }
      return true;
    case 'common_name':
      if (aliases.commonNames.length > 0) {
        emit(
          'header',
          applyBiographyAffixes(
            aliases.commonNames.join('、'),
            item.prefix,
            item.suffix,
          ),
          false,
        );
      }
      return true;
    case 'other_names':
      if (aliases.otherNames.length > 0) {
        emit(
          'header',
          applyBiographyAffixes(
            aliases.otherNames.join('、'),
            resolveOtherNamesPrefix(
              item,
              commonNameItem,
              aliases.commonNames.length,
            ),
            item.suffix,
          ),
          false,
        );
      }
      return true;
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
      } else if (!omitMissing && missingTracker?.missingVitals?.birthMissing) {
        emit('birth', missingTracker.missingVitals.birthMissing);
      } else if (
        !omitMissing &&
        missingTracker?.missingVitals?.combinedMissing &&
        !missingTracker.hasBirth &&
        !missingTracker.combinedMissingInserted
      ) {
        emit('death', missingTracker.missingVitals.combinedMissing);
        missingTracker.combinedMissingInserted = true;
      }
      return true;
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
      return true;
    }
    case 'education':
      if (lifeFacts.education) {
        emit(
          'life',
          applyBiographyAffixes(lifeFacts.education, item.prefix, item.suffix),
        );
      }
      return true;
    case 'career':
      if (lifeFacts.career) {
        emit(
          'life',
          applyBiographyAffixes(lifeFacts.career, item.prefix, item.suffix),
        );
      }
      return true;
    case 'residence':
      if (lifeFacts.residence) {
        emit(
          'life',
          applyBiographyAffixes(lifeFacts.residence, item.prefix, item.suffix),
        );
      }
      return true;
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
      return true;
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
        } else if (!omitMissing && missingTracker?.missingVitals?.deathMissing) {
          emit('death', missingTracker.missingVitals.deathMissing);
        } else if (
          !omitMissing &&
          missingTracker?.missingVitals?.combinedMissing &&
          !missingTracker.combinedMissingInserted
        ) {
          emit('death', missingTracker.missingVitals.combinedMissing);
          missingTracker.combinedMissingInserted = true;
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
      return true;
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
      return true;
    case 'posthumous':
      for (const t of aliases.templeNames) {
        emit('death', t);
      }
      for (const v of aliases.posthumous) {
        emit('death', applyBiographyAffixes(v, item.prefix, item.suffix));
      }
      return true;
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
        } else {
          emitDispositionMissing();
        }
      }
      return true;
    case 'cremation':
      if (!person.isLiving) {
        if (vitals.cremationText) {
          emit(
            'death',
            applyBiographyAffixes(
              vitals.cremationText,
              item.prefix,
              item.suffix,
            ),
          );
        } else {
          emitDispositionMissing();
        }
      }
      return true;
    case 'reburial':
      if (!person.isLiving) {
        if (vitals.reburialText) {
          emit(
            'death',
            applyBiographyAffixes(
              vitals.reburialText,
              item.prefix,
              item.suffix,
            ),
          );
        } else {
          emitDispositionMissing();
        }
      }
      return true;
    default:
      return false;
  }
}

function renderSpouseDetailRuns(
  spouse: PersonDto,
  items: readonly BookBiographyItemConfig[],
  fmt: BiographyFormatOptions | undefined,
): BiographyTextRun[] {
  const aliases = extractAliasBuckets(spouse);
  const lifeFacts = buildCategorizedLifeFacts(spouse, fmt?.biographyPunctuation);
  const vitals = extractPersonVitalSnapshot(
    spouse,
    fmt?.ageConvention ?? 'virtual',
    fmt?.biographyPunctuation,
  );
  const commonNameItem = items.find((i) => i.key === 'common_name');
  const composer = new BiographyRunComposer({
    punctuation: fmt?.biographyPunctuation,
    preserveLeadingNewlineWhenEmpty: true,
    usePrevSeparatorOnlyOnFirstOfItem: true,
  });
  const fieldCtx: CommonPersonFieldContext = {
    person: spouse,
    aliases,
    lifeFacts,
    vitals,
    commonNameItem,
    fmt,
  };

  for (const item of items) {
    if (!item.enabled) continue;
    let emittedInItem = 0;
    const emit: FieldEmitter = (group, text, isSubstantive = true) => {
      if (!text.trim()) return;
      composer.pushItemText(
        group,
        text,
        item,
        emittedInItem === 0,
        isSubstantive,
      );
      emittedInItem += 1;
    };
    emitCommonPersonField(item, fieldCtx, emit);
  }
  return composer.toRuns();
}

function buildSpouseRunEntriesWithTemplate(
  person: PersonDto,
  spouses: PersonDto[],
  topology: ReadModelTopologyLookups,
  resolvedTemplate: ResolvedBiographyTemplate,
  fmt: BiographyFormatOptions | undefined,
  spouseItem: BookBiographyItemConfig,
): BiographyTextRun[][] {
  if (spouses.length === 0) return [];

  const hasExplicitPrefix = spouseItem.prefix !== undefined;
  const rawExpandedPrefix = unescapeBiographyAffix(spouseItem.prefix);
  const configuredPrefix = rawExpandedPrefix.replace(/^\n+|\n+$/g, '').trim();
  const rawExpandedSuffix = unescapeBiographyAffix(spouseItem.suffix);
  const cleanSuffix = rawExpandedSuffix.replace(/^\n+|\n+$/g, '');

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
    const detailRuns = renderSpouseDetailRuns(sp, spProfile, fmt);
    return { rel, fullName, detailRuns };
  });

  const itemBold = Boolean(spouseItem.bold);
  const allDataless = entries.every((entry) => entry.detailRuns.length === 0);
  if (entries.length > 1 && allDataless) {
    const combined = applyBiographyAffixes(
      entries.map((entry) => `${entry.rel}${entry.fullName}`).join('、'),
      undefined,
      cleanSuffix,
    );
    return [[{ text: combined, bold: itemBold }]];
  }

  return entries.map((entry) => {
    const head = applyBiographyAffixes(
      `${entry.rel}${entry.fullName}`,
      undefined,
      entry.detailRuns.length === 0 ? cleanSuffix : undefined,
    );
    if (entry.detailRuns.length === 0) {
      return [{ text: head, bold: itemBold }];
    }
    const runs: BiographyTextRun[] = [{ text: head, bold: itemBold }];
    const firstDetailText = entry.detailRuns[0]?.text ?? '';
    if (!firstDetailText.startsWith('\n') && !firstDetailText.startsWith(' ')) {
      if (fmt?.biographyPunctuation === 'space') {
        runs.push({ text: ' ', bold: false });
      } else if (fmt?.biographyPunctuation === 'none') {
        // 无断句符号
      } else {
        runs.push({ text: '，', bold: false });
      }
    }
    for (const r of entry.detailRuns) {
      runs.push({ text: r.text, bold: Boolean(r.bold || itemBold) });
    }
    if (cleanSuffix.trim()) {
      const last = runs[runs.length - 1];
      if (last) {
        last.text = applyBiographyAffixes(
          last.text,
          undefined,
          cleanSuffix,
        );
      }
    }
    return mergeAdjacentRuns(runs);
  });
}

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
  const lifeFacts = buildCategorizedLifeFacts(person, fmt?.biographyPunctuation);
  const vitals = extractPersonVitalSnapshot(
    person,
    fmt?.ageConvention ?? 'virtual',
    fmt?.biographyPunctuation,
  );

  const hasBirth = Boolean(vitals.birthFormatted || vitals.birthPlace);
  const hasDeath = Boolean(vitals.deathFormatted || vitals.deathPlace);
  const hasDisposition = Boolean(
    vitals.burialDate ||
      vitals.burialPlace ||
      vitals.cremationText ||
      vitals.reburialText,
  );
  const missingVitals = !person.isLiving
    ? resolveMissingVitalClauses(hasBirth, hasDeath, hasDisposition)
    : null;

  const birthDateEnabled = profileItems.some(
    (i) => i.key === 'birth_date' && i.enabled,
  );
  const deathDateEnabled = profileItems.some(
    (i) => i.key === 'death_date' && i.enabled,
  );
  const dispositionEnabled = profileItems.some(
    (i) =>
      (i.key === 'burial_place' ||
        i.key === 'cremation' ||
        i.key === 'reburial') &&
      i.enabled,
  );
  const commonNameItem = profileItems.find((i) => i.key === 'common_name');

  const composer = new BiographyRunComposer({
    punctuation: fmt?.biographyPunctuation,
  });
  const missingTracker: MissingVitalsTracker = {
    missingVitals,
    hasBirth,
    combinedMissingInserted: false,
    dispositionMissingInserted: false,
  };
  const fieldCtx: CommonPersonFieldContext = {
    person,
    aliases,
    lifeFacts,
    vitals,
    commonNameItem,
    fmt,
    missingTracker,
  };

  if (rankFirstInHeader && firstItem) {
    const rawRankAffixed = applyBiographyAffixes(
      rankText,
      firstItem.prefix,
      firstItem.suffix,
    );
    const rankTrailingNl = rawRankAffixed.match(/\n+$/)?.[0] ?? '';
    const rankAffixed = rawRankAffixed.replace(/^\n+|\n+$/g, '');
    const headRuns: BiographyTextRun[] = [];
    if (!omitHeaderIdentity && identity.genLabel) {
      headRuns.push({ text: `${identity.genLabel} `, bold: false });
    }
    headRuns.push({ text: rankAffixed, bold: Boolean(firstItem.bold) });
    if (!omitHeaderIdentity && identity.nameLabel) {
      headRuns.push({ text: ` ${identity.nameLabel}`, bold: false });
    }
    composer.pushRuns(
      'header',
      headRuns,
      {
        nextSeparator:
          rankTrailingNl.length > 0
            ? 'newline'
            : (firstItem.separator ?? 'auto'),
      },
      false,
    );
  } else if (!omitHeaderIdentity) {
    const headBase = [identity.genLabel, identity.nameLabel]
      .filter(Boolean)
      .join(' ');
    if (headBase) {
      composer.pushRuns('header', [{ text: headBase, bold: false }], {}, false);
    }
  }

  for (const item of profileItems) {
    if (!item.enabled) continue;
    let emittedInItem = 0;
    const emit: FieldEmitter = (group, text, isSubstantive = true) => {
      if (!text.trim()) return;
      composer.pushItemText(
        group,
        text,
        item,
        emittedInItem === 0,
        isSubstantive,
      );
      emittedInItem += 1;
    };

    if (emitCommonPersonField(item, fieldCtx, emit)) {
      continue;
    }

    switch (item.key) {
      case 'generation_word': {
        const genWord = person.generationWord?.trim();
        if (genWord) {
          emit(
            'header',
            applyBiographyAffixes(genWord, item.prefix, item.suffix),
            false,
          );
        }
        break;
      }
      case 'rank':
        if (rankText && !rankFirstInHeader) {
          emit(
            'header',
            applyBiographyAffixes(rankText, item.prefix, item.suffix),
            false,
          );
        }
        break;
      case 'spouses':
        if (!identity.isSpouse) {
          const spouses = topology.getSpouses(person.id);
          const spouseStartsWithNewline = /^\n/.test(
            unescapeBiographyAffix(item.prefix),
          );
          const spouseEndsWithNewline = /\n$/.test(
            unescapeBiographyAffix(item.suffix),
          );
          const spouseRunEntries = buildSpouseRunEntriesWithTemplate(
            person,
            spouses,
            topology,
            resolvedTemplate,
            fmt,
            item,
          );
          spouseRunEntries.forEach((spRuns, spIdx) => {
            composer.pushRuns(
              'spouses',
              spRuns,
              {
                newline:
                  spouseStartsWithNewline ||
                  (spIdx === 0 ? Boolean(item.newline) : false),
                space: spIdx === 0 ? Boolean(item.space) : false,
                nextSeparator:
                  spIdx === spouseRunEntries.length - 1
                    ? spouseEndsWithNewline
                      ? 'newline'
                      : (item.separator ?? 'auto')
                    : 'auto',
                forceNewSentence: !spouseStartsWithNewline,
              },
              true,
            );
          });
        }
        break;
      case 'children':
        if (!identity.isSpouse) {
          const expandedPrefix = unescapeBiographyAffix(item.prefix);
          const expandedSuffix = unescapeBiographyAffix(item.suffix);
          const startsWithNewline = /^\n/.test(expandedPrefix);
          const endsWithNewline = /\n$/.test(expandedSuffix);
          const cleanPrefix = expandedPrefix.replace(/^\n+|\n+$/g, '');
          const cleanSuffix = expandedSuffix.replace(/^\n+|\n+$/g, '');

          if (fmt?.eulerStructuredChildren) {
            if (topology.getChildren(person.id).length > 0) {
              composer.pushRuns(
                'children',
                [{ text: EULER_CHILDREN_SLOT_TOKEN, bold: false }],
                {
                  newline: Boolean(item.newline) || startsWithNewline,
                  space: Boolean(item.space),
                  nextSeparator: endsWithNewline
                    ? 'newline'
                    : (item.separator ?? 'auto'),
                  forceNewSentence: !startsWithNewline,
                },
                true,
              );
            }
            break;
          }

          const hasPageVar = cleanSuffix.includes('$page');
          const childSentence = buildChildrenSentence(
            person,
            identity.effectiveSurname,
            topology,
            fmt?.childrenPunctuation ?? item.format?.childrenPunctuation,
            hasPageVar
              ? {
                  childPageById: fmt?.childPageById,
                  childPageTokenById: fmt?.childPageTokenById,
                  childSuffixTemplate: cleanSuffix,
                }
              : undefined,
          );
          if (childSentence) {
            const affixed = applyBiographyAffixes(
              childSentence,
              cleanPrefix,
              hasPageVar ? '' : cleanSuffix,
            );
            composer.pushRuns(
              'children',
              [{ text: affixed, bold: Boolean(item.bold) }],
              {
                newline: Boolean(item.newline) || startsWithNewline,
                space: Boolean(item.space),
                nextSeparator: endsWithNewline
                  ? 'newline'
                  : (item.separator ?? 'auto'),
                forceNewSentence: !startsWithNewline,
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
    !missingTracker.combinedMissingInserted &&
    (birthDateEnabled || deathDateEnabled || dispositionEnabled)
  ) {
    composer.pushRuns(
      'death',
      [{ text: missingVitals.combinedMissing, bold: false }],
      { forceNewSentence: true },
      true,
    );
  }

  if (
    shouldOmitEmptyBiography(
      composer.getSubstantiveCount() > 0,
      fmt?.emptyBiographyPolicy,
      person.sex,
    )
  ) {
    return [];
  }

  return composer.toRuns({
    appendTrailingPeriod: true,
    childrenPunctuation: fmt?.childrenPunctuation,
  });
}
