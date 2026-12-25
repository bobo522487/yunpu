import type { BookBiographyField } from '@yunpu/shared';
import type { PersonDto } from '../api';
import { formatOrderedSpouseTitle } from './biographyChronology';
import { resolveBiographyTemplate } from './biographyTemplate';
import {
  BIOGRAPHY_MANUAL_KEY,
  type BiographyFormatOptions,
  type BiographyTextRun,
  buildChildrenSentence,
  buildLifeFactsSentence,
  buildRankText,
  extractPersonVitalSnapshot,
  formatBirthPhrase,
  formatDeathPhrase,
  formatHeaderAliases,
  formatSpouseFullName,
  type GenerateBiographyOptions,
  isBiographyManuallyEdited,
  joinWithPunctuationStyle,
  resolveMissingVitalClauses,
  resolvePersonIdentityContext,
  shouldOmitEmptyBiography,
  tryFormatMinorBiographyText,
  withBiographyManualFlag,
} from './biography/facts';
import { generateTemplateBiographyRuns } from './biography/templateRenderer';
import {
  createTopologyLookups,
  type LineageGraphIndex,
  type ReadModelTopologyLookups,
} from './lineageGraphIndex';

/**
 * 人物行传自动生成门面协调器（ADR-0120 / ADR-0121 / P3-2B）：
 * 整合内部 `biography/facts`（契约、标点矩阵与事实提取）与 `biography/templateRenderer`
 * （模板与配偶富文本渲染），保留原有全部公开导出契约。
 */

export {
  BIOGRAPHY_MANUAL_KEY,
  type BiographyFormatOptions,
  type BiographyTextRun,
  type GenerateBiographyOptions,
  isBiographyManuallyEdited,
  withBiographyManualFlag,
};

function resolveConfiguredTemplate(options?: GenerateBiographyOptions) {
  if (!options?.format?.template) return null;
  return resolveBiographyTemplate(
    options.format.template,
    options.format.fields,
    options.format.lineageStyle,
  );
}

function buildSpouseSentences(
  person: PersonDto,
  spouses: PersonDto[],
  topology: ReadModelTopologyLookups,
  _personBurialPlace: string,
  fmt?: BiographyFormatOptions,
): string[] {
  if (spouses.length === 0) return [];

  const items = spouses.map((sp, index) => {
    const rawRel = topology.getRankLabel(sp.id)?.trim() || '';
    const rel = formatOrderedSpouseTitle({
      personSex: person.sex,
      spouseSex: sp.sex,
      index,
      manualLabel: rawRel,
    });
    const fullName = formatSpouseFullName(sp);
    const vitals = extractPersonVitalSnapshot(
      sp,
      fmt?.ageConvention ?? 'virtual',
      fmt?.biographyPunctuation,
    );

    const detailParts: string[] = [];
    if (vitals.birthFormatted) {
      detailParts.push(
        formatBirthPhrase(vitals.birthFormatted, fmt?.birthDateFormat),
      );
    }
    if (vitals.birthPlace) detailParts.push(`出生地${vitals.birthPlace}`);
    if (vitals.deathFormatted) {
      detailParts.push(
        formatDeathPhrase(vitals.deathFormatted, fmt?.deathDateFormat),
      );
    }
    if (vitals.burialPlace) {
      detailParts.push(`葬${vitals.burialPlace}`);
    }

    return { rel, fullName, detailParts };
  });

  // 多个无生卒葬信息的配偶收拢为一句，避免机械重复
  const allDataless = items.every((item) => item.detailParts.length === 0);
  if (items.length > 1 && allDataless) {
    return [items.map((item) => `${item.rel}${item.fullName}`).join('、')];
  }

  const clauseSep =
    fmt?.biographyPunctuation === 'space'
      ? ' '
      : fmt?.biographyPunctuation === 'none'
        ? ''
        : '，';
  return items.map((item) => {
    const head = `${item.rel}${item.fullName}`;
    return item.detailParts.length > 0
      ? `${head}${clauseSep}${item.detailParts.join(clauseSep)}`
      : head;
  });
}

/**
 * 生成带加粗/换行富文本片段的人物行传（供谱书预览与 PDF 渲染使用，ADR-0121）。
 */
export function generatePersonBiographyRuns(
  person: PersonDto,
  allPersons: PersonDto[],
  graphIndex: LineageGraphIndex,
  options?: GenerateBiographyOptions,
): BiographyTextRun[] {
  const resolvedTemplate = resolveConfiguredTemplate(options);
  if (resolvedTemplate && options) {
    return generateTemplateBiographyRuns(
      person,
      allPersons,
      graphIndex,
      options,
      resolvedTemplate,
    );
  }
  const plain = generatePersonBiography(person, allPersons, graphIndex, options);
  return plain ? [{ text: plain, bold: false }] : [];
}

/**
 * 根据修谱最佳实践规范（ADR-0120）自动生成人物行传纯文本：
 * - 固定要素主序：父 → 名 → 字/号 → 生 → 卒（含享年、谥号） → 葬 → 配 → 子女 → 特殊情形。
 * - 三段纪年 + 时间前置（生/殁） + 已故人物缺项直标「失考」。
 * - 内置脱敏：不输出手机号/身份证号/邮箱/详细门牌；在世未成年人（<18岁）仅输出身份头+出生年份且不标失考。
 * - 严禁空括号，严禁自动推断「无嗣」。
 */
export function generatePersonBiography(
  person: PersonDto,
  allPersons: PersonDto[],
  graphIndex: LineageGraphIndex,
  options?: GenerateBiographyOptions,
): string {
  const resolvedTemplate = resolveConfiguredTemplate(options);
  if (resolvedTemplate && options) {
    return generateTemplateBiographyRuns(
      person,
      allPersons,
      graphIndex,
      options,
      resolvedTemplate,
    )
      .map((r) => r.text)
      .join('');
  }

  const clanSurname = options?.clanSurname?.trim() || '';
  const topology =
    options?.lookups ?? createTopologyLookups(allPersons, graphIndex);
  const personById = new Map(allPersons.map((p) => [p.id, p]));
  const identity = resolvePersonIdentityContext(person, graphIndex, clanSurname);

  const fmt = options?.format;
  const fieldSet = fmt?.fields ? new Set<BookBiographyField>(fmt.fields) : null;
  const hasField = (f: BookBiographyField) => !fieldSet || fieldSet.has(f);
  const clauseSep =
    fmt?.biographyPunctuation === 'space'
      ? ' '
      : fmt?.biographyPunctuation === 'none'
        ? ''
        : '，';

  const rankText = hasField('rank')
    ? buildRankText(
        person,
        identity.isSpouse,
        identity.effectiveSurname,
        identity.generation,
        graphIndex,
        personById,
        topology,
      )
    : '';
  const headBase = fmt?.omitHeaderIdentity
    ? rankText
    : [identity.genLabel, rankText, identity.nameLabel]
        .filter(Boolean)
        .join(' ');

  const { headerAliases, titleAliases, posthumousAliases } = hasField('aliases')
    ? formatHeaderAliases(person)
    : { headerAliases: [], titleAliases: [], posthumousAliases: [] };

  const headerParts: string[] = [headBase, ...headerAliases];
  const headerSentence = headerParts.filter(Boolean).join(clauseSep);

  // 未成年人（在世且 < 18 岁）脱敏保护：仅保留身份头 + 出生年份，绝不输出「失考」
  const referenceYear = options?.referenceYear ?? new Date().getFullYear();
  const minorText = tryFormatMinorBiographyText(
    person,
    headerSentence,
    identity.birthYear,
    referenceYear,
    fmt?.birthDateFormat,
  );
  if (minorText !== null) {
    return minorText;
  }

  const mainClauses: string[] = [];
  if (headerSentence) mainClauses.push(headerSentence);

  const vitals = extractPersonVitalSnapshot(
    person,
    fmt?.ageConvention ?? 'virtual',
    fmt?.biographyPunctuation,
  );
  const birthFormatted = hasField('birth_date') ? vitals.birthFormatted : null;
  const birthPlace = hasField('birth_place') ? vitals.birthPlace : '';
  const birthParts: string[] = [];
  if (birthFormatted) {
    birthParts.push(formatBirthPhrase(birthFormatted, fmt?.birthDateFormat));
  }
  if (birthPlace) birthParts.push(`出生地${birthPlace}`);

  const deathFormatted = hasField('death_date') ? vitals.deathFormatted : null;
  const deathPlace = hasField('death_date') ? vitals.deathPlace : '';

  const lifeSentence = hasField('life_facts')
    ? buildLifeFactsSentence(person, fmt?.biographyPunctuation)
    : '';

  if (person.isLiving) {
    if (birthParts.length > 0) {
      mainClauses.push(birthParts.join(clauseSep));
    }
    if (lifeSentence) {
      mainClauses.push(lifeSentence);
    }
    if (titleAliases.length > 0) {
      mainClauses.push(titleAliases.join(clauseSep));
    }
  } else {
    const hasBirthInfo = birthParts.length > 0;
    const hasDeathInfo = Boolean(deathFormatted || deathPlace);
    const hasPrimaryBurial = Boolean(vitals.burialDate || vitals.burialPlace);
    const hasCremation = Boolean(vitals.cremationText);
    const hasReburial = Boolean(vitals.reburialText);
    const hasBurialInfo = Boolean(
      hasField('burial_place') &&
        (hasPrimaryBurial || hasCremation || hasReburial),
    );
    const missing = resolveMissingVitalClauses(
      hasBirthInfo,
      hasDeathInfo,
      hasBurialInfo,
    );

    if (hasBirthInfo) {
      mainClauses.push(birthParts.join(clauseSep));
    } else if (missing.birthMissing) {
      mainClauses.push(missing.birthMissing);
    }
    if (lifeSentence) {
      mainClauses.push(lifeSentence);
    }
    if (titleAliases.length > 0) {
      mainClauses.push(titleAliases.join(clauseSep));
    }

    const deathParts: string[] = [];
    if (missing.combinedMissing) {
      deathParts.push(missing.combinedMissing);
    } else {
      if (deathFormatted) {
        deathParts.push(formatDeathPhrase(deathFormatted, fmt?.deathDateFormat));
      } else if (missing.deathMissing) {
        deathParts.push(missing.deathMissing);
      }
      if (deathPlace) {
        deathParts.push(
          deathFormatted ? `卒地${deathPlace}` : `卒于${deathPlace}`,
        );
      }
    }

    if (hasField('age') && vitals.derivedAge !== null) {
      deathParts.push(`享年${vitals.derivedAge}岁`);
    }
    if (posthumousAliases.length > 0) {
      deathParts.push(...posthumousAliases);
    }

    if (hasBurialInfo) {
      if (hasPrimaryBurial) {
        deathParts.push(
          `葬${[vitals.burialDate, vitals.burialPlace].filter(Boolean).join('')}`,
        );
      }
      if (hasCremation) {
        deathParts.push(`火葬于${vitals.cremationText}`);
      }
      if (hasReburial) {
        deathParts.push(`迁葬于${vitals.reburialText}`);
      }
    } else if (missing.burialMissing) {
      deathParts.push(missing.burialMissing);
    }

    if (deathParts.length > 0) {
      mainClauses.push(deathParts.join(clauseSep));
    }
  }

  const sentences: string[] = [];
  if (mainClauses.length > 0) {
    sentences.push(mainClauses.join(clauseSep));
  }

  // ④ 配偶（成套称谓：配/继配/三配…；适/再适/三适…）
  let extraSentenceCount = 0;
  if (!identity.isSpouse && hasField('spouses')) {
    const spouses = topology.getSpouses(person.id);
    const spouseSentences = buildSpouseSentences(
      person,
      spouses,
      topology,
      vitals.burialPlace,
      fmt,
    );
    sentences.push(...spouseSentences);
    extraSentenceCount += spouseSentences.length;
  }

  // ⑤ 子女（永不自动推断「无嗣」）
  if (!identity.isSpouse && hasField('children')) {
    const childSentence = buildChildrenSentence(
      person,
      identity.effectiveSurname,
      topology,
      fmt?.childrenPunctuation,
    );
    if (childSentence) {
      sentences.push(childSentence);
      extraSentenceCount += 1;
    }
  }

  const hasSubstantiveContent =
    mainClauses.length > (headerSentence ? 1 : 0) || extraSentenceCount > 0;
  if (
    shouldOmitEmptyBiography(
      hasSubstantiveContent,
      fmt?.emptyBiographyPolicy,
      person.sex,
    )
  ) {
    return '';
  }

  if (sentences.length === 0) return '';
  return joinWithPunctuationStyle(
    sentences,
    fmt?.biographyPunctuation,
    '。',
    '。',
  );
}
