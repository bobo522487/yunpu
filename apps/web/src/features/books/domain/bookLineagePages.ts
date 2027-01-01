import { formatLifespan } from '@yunpu/genealogy-core';
import type { TreeItem } from '../../../components/common/Tree/types';
import {
  CHILD_PAGE_TOKEN_CLOSE,
  CHILD_PAGE_TOKEN_OPEN,
} from '../../lineage/domain/biography/facts';
import {
  selectBiographyProfile,
  unescapeBiographyAffix,
} from '../../lineage/domain/biographyTemplate';
import type { PersonDto } from '../../lineage/api';
import {
  getChildren,
  getPrimaryParentId,
  type LineageGraphIndex,
} from '../../lineage/domain/lineageGraphIndex';
import { createLineageReadModel } from '../../lineage/domain/lineageReadModel';
import {
  generatePersonBiographyRuns,
  isBiographyManuallyEdited,
} from '../../lineage/domain/personBiographyGenerator';
import {
  getPersonAvatarUrl,
  getPersonGeneration,
  getPersonGivenName,
} from '../../lineage/utils/personDisplay';
import type {
  BookLayoutConfig,
  BookRecord,
  CatalogLineageNode,
  CatalogSectionCode,
  CompiledLineageEntry,
  CompiledPage,
  CompiledTocEntry,
} from '../types';
import { collectBiographyHighlightNames } from './bookBiographyHighlight';
import { resolveChartPersons } from './bookCompilerHelpers';
import {
  computeIndexRowsPerPage,
  sortIndexRowsByGeneration,
} from './bookIndexLayout';
import { resolveBookLayoutOptions, type ResolvedBookLayoutOptions } from './bookLayoutPresets';
import { sortIndexRowsGlobally } from './chineseIndexGrouper';
import {
  appendNoHeirNoteIfNeeded,
  shouldAppendNoHeirNote,
} from './bookLineageOrdering';
import { resolveChildPageRunsTemplate } from './bookPageNumbering';
import { buildCanonicalLineageGraph } from './canonicalLineageGraph';
import {
  buildEulerRegisterPages,
  isReadingStartPageInSpread,
} from './eulerRegisterLayout';
import { getLineageStyleStrategy } from './lineageStyleStrategy';
import {
  buildDiaoxianSpouseItems,
  formatBookSpousesText,
  resolveSpouseFallbackPrefix,
} from './bookSpouseFormat';
import { paginateLineageTableEntries } from './bookTypesettingEngine';
import {
  buildEulerVerticalDiaoxianWindows,
  buildHorizontalDiaoxianWindows,
  buildVerticalDiaoxianWindows,
  resolveDiaoxianVariantSpec,
  stripClanSurnameForChart,
} from './diaoxianLayout';

/**
 * 谱书世系节点编译器（P4-3C）：
 * 统一编排族丁检索表、横/竖吊线图窗口与跨页双向引用，以及按物理高度分页的世系表。
 */

export function resolveBookPortraitUrl(
  projectId: string,
  person: Pick<PersonDto, 'avatarKey'>,
): string | undefined {
  const raw = person.avatarKey?.trim();
  if (!raw) return undefined;
  if (
    raw.startsWith('http://') ||
    raw.startsWith('https://') ||
    raw.startsWith('data:') ||
    raw.startsWith('/')
  ) {
    return raw;
  }
  return getPersonAvatarUrl(projectId, person);
}

export interface AppendLineagePagesParams {
  projectId: string;
  book: BookRecord;
  layout: BookLayoutConfig;
  resolvedLayout: ResolvedBookLayoutOptions;
  lineageTree: TreeItem[];
  personsByChart: Record<string, PersonDto[]>;
  graphIndexByChart: Record<string, LineageGraphIndex>;
  projectSurname?: string;
  pages: CompiledPage[];
  tocEntries: CompiledTocEntry[];
  uniqueMemberIds: Set<string>;
  sectionCode: CatalogSectionCode;
  volumeTitle: string;
  chapterTitle?: string;
  leaf: CatalogLineageNode;
  /**
   * 整书编译器传入时，将本世系族人索引行收集至此数组，
   * 交由整书编译器在「正文」与「世系」之间统一编排全书级「索引」段（ADR-0186）。
   * 单世系切片预览不传此字段，保持原有内联生成行为。
   */
  deferredIndexRows?: NonNullable<CompiledPage['indexRows']>;
  /**
   * 整书编译时由前序延迟插入页（全书索引、多页目录）带来的页索引偏移量，
   * 用于确保世系图与世系表的对开左右页奇偶判定与最终成书严格一致。
   */
  pageIndexOffset?: number;
}

/** 编译单个世系目录节点（检索表 → 世系图 → 世系表），返回新增字数。 */
export function appendLineagePages(params: AppendLineagePagesParams): number {
  const {
    projectId,
    book,
    layout,
    resolvedLayout,
    lineageTree,
    personsByChart,
    graphIndexByChart,
    projectSurname,
    pages,
    tocEntries,
    uniqueMemberIds,
    sectionCode,
    volumeTitle,
    chapterTitle,
    leaf,
    deferredIndexRows,
    pageIndexOffset = 0,
  } = params;

  const { persons: chartPersons } = resolveChartPersons(
    projectId,
    leaf.chartId,
    lineageTree,
    personsByChart,
    projectSurname,
  );
  const chartGraphIndex =
    graphIndexByChart[`${projectId}::${leaf.chartId}`] ??
    graphIndexByChart[leaf.chartId];
  if (!chartGraphIndex) return 0;

  let addedWords = 0;
  const strategy = getLineageStyleStrategy(layout.lineageStyle);
  const earlyRegisterVariant = strategy.resolveRegisterLayout(
    resolvedLayout.registerDirection,
    resolvedLayout.headerStyle,
    resolvedLayout.registerStyle,
  );
  const earlyIsEulerRegister =
    earlyRegisterVariant === 'euler_vertical_grid';
  const canonicalGraph = buildCanonicalLineageGraph({
    allPersons: chartPersons,
    node: leaf,
    graphIndex: chartGraphIndex,
    lineageEntryOrder: resolvedLayout.lineageEntryOrder,
    childrenOrderPolicy: resolvedLayout.childrenOrderPolicy,
    chartMemberScope: resolvedLayout.chartMemberScope,
  });
  const plan = canonicalGraph.plan;
  const sliced = canonicalGraph.registerPersons;
  sliced.forEach((p) => uniqueMemberIds.add(p.id));

  const personById = new Map(chartPersons.map((p) => [p.id, p]));
  const resolveParentId = (p: PersonDto): string | null =>
    chartGraphIndex.personById.has(p.id)
      ? getPrimaryParentId(chartGraphIndex, p.id)
      : null;
  const childrenMap = plan.childrenRefsByParentId;
  const resolveGen = (id: string): number =>
    plan.resolvedGenByPersonId.get(id) ??
    getPersonGeneration(id, chartGraphIndex);

  const eyebrow = leaf.eyebrowTitle || volumeTitle || '世系';
  const totalTitle = leaf.totalTitle || book.bookName;

  const readModel = createLineageReadModel(
    chartPersons,
    chartGraphIndex,
    projectSurname,
    projectId,
  );

  const emitIndependentSpouseRows =
    earlyRegisterVariant === 'modern_horizontal_table';
  const mainBioFields = emitIndependentSpouseRows
    ? resolvedLayout.biographyFields.filter((f) => f !== 'spouses')
    : resolvedLayout.biographyFields;
  const spouseBioFields = resolvedLayout.biographyFields.filter(
    (f) => f !== 'spouses' && f !== 'rank',
  );
  const minRegisterGen =
    sliced.length > 0
      ? Math.min(...sliced.map((p) => resolveGen(p.id)))
      : 1;
  const spousePersonByEntryId = new Map<string, PersonDto>();
  const spouseChildrenByEntryId = new Map<
    string,
    NonNullable<ReturnType<typeof childrenMap.get>>
  >();

  const entries: CompiledLineageEntry[] = [];
  for (const p of sliced) {
    const parentId = resolveParentId(p);
    const father = parentId ? personById.get(parentId) : undefined;
    const kids = childrenMap.get(p.id) || [];
    const spouses = readModel.getSpouses(p.id);
    const rank = readModel.getRankLabel(p.id);
    const aliasesText = readModel.getAliasesText(p.id) || undefined;
    const useManualBio =
      !resolvedLayout.biographyTemplate.overrideManualBiography &&
      isBiographyManuallyEdited(p) &&
      Boolean(p.biography?.trim());
    const manualBio = useManualBio ? p.biography!.trim() : '';
    const personProfile = selectBiographyProfile(
      resolvedLayout.biographyTemplate,
      false,
      p.sex,
    );
    const childrenItemCfg = personProfile.find((i) => i.key === 'children');
    const childLeadPrefix =
      unescapeBiographyAffix(childrenItemCfg?.prefix)
        .replace(/^\n+|\n+$/g, '')
        .trim() || '生';
    const childSuffixTemplate = unescapeBiographyAffix(
      childrenItemCfg?.suffix,
    )
      .replace(/^\n+|\n+$/g, '')
      .trim();
    const generatedRuns =
      !resolvedLayout.showBiography || manualBio
        ? undefined
        : generatePersonBiographyRuns(p, chartPersons, chartGraphIndex, {
            clanSurname: projectSurname,
            format: {
              fields: mainBioFields,
              template: resolvedLayout.biographyTemplate,
              lineageStyle: layout.lineageStyle,
              biographyPunctuation: resolvedLayout.biographyPunctuation,
              childrenPunctuation: resolvedLayout.childrenPunctuation,
              emptyBiographyPolicy: resolvedLayout.emptyBiographyPolicy,
              omitHeaderIdentity: true,
              eulerStructuredChildren: earlyIsEulerRegister,
            },
          });
    const rawSummary = !resolvedLayout.showBiography
      ? ''
      : manualBio || (generatedRuns ?? []).map((r) => r.text).join('');
    const hasAnyChildInGraph =
      getChildren(chartGraphIndex, p.id).length > 0 || kids.length > 0;
    const addNoHeir =
      resolvedLayout.showBiography &&
      shouldAppendNoHeirNote({
        person: p,
        hasAnyChild: hasAnyChildInGraph,
        useManualBio,
        summaryText: rawSummary,
      });
    const summary = appendNoHeirNoteIfNeeded(rawSummary, addNoHeir);
    const effectiveRuns =
      addNoHeir && generatedRuns && generatedRuns.length > 0
        ? [
            ...generatedRuns,
            {
              text: /[。！？；;]$/.test(rawSummary.trim())
                ? '无传。'
                : '，无传。',
              bold: false,
            },
          ]
        : generatedRuns;
    if (
      resolvedLayout.showBiography &&
      !summary &&
      (resolvedLayout.emptyBiographyPolicy === 'none' ||
        (resolvedLayout.emptyBiographyPolicy === 'male_only' &&
          p.sex === 'female') ||
        (resolvedLayout.emptyBiographyPolicy === 'female_only' &&
          p.sex !== 'female'))
    ) {
      continue;
    }
    const given = getPersonGivenName(p);
    const personGen = resolveGen(p.id);
    addedWords += given.length + summary.length;
    entries.push({
      id: p.id,
      name: given,
      surname: p.surname ?? undefined,
      aliasesText,
      generation: personGen,
      rank: rank || undefined,
      identityLabel:
        emitIndependentSpouseRows && !father && personGen === minRegisterGen
          ? '始祖'
          : undefined,
      fatherName: father ? getPersonGivenName(father) : undefined,
      spousesText:
        emitIndependentSpouseRows && spouses.length > 0
          ? undefined
          : formatBookSpousesText(spouses),
      spouseFallbackPrefix:
        !emitIndependentSpouseRows && spouses.length > 0
          ? resolveSpouseFallbackPrefix(spouses, p.sex)
          : undefined,
      branchHeader: plan.branchHeaderByPersonId.get(p.id),
      summaryText: summary,
      summaryRuns:
        effectiveRuns && effectiveRuns.length > 0 ? effectiveRuns : undefined,
      highlightNames: collectBiographyHighlightNames({
        selfName: given,
        fatherName: father ? getPersonGivenName(father) : undefined,
        spouses: emitIndependentSpouseRows ? [] : spouses,
        childrenNames: kids.map((c) => c.name),
      }),
      childrenNames: kids.map((c) => c.name),
      childrenRefs:
        kids.length > 0
          ? kids.map((c) => ({
              id: c.id,
              name: c.name,
              sex: c.sex,
              ...(c.annotation ? { annotation: c.annotation } : {}),
            }))
          : undefined,
      ...(earlyIsEulerRegister && kids.length > 0
        ? {
            eulerChildrenConfig: {
              leadPrefix: childLeadPrefix,
              suffixTemplate: childSuffixTemplate,
            },
          }
        : {}),
      avatarUrl:
        resolvedLayout.photoDisplayMode !== 'none'
          ? resolveBookPortraitUrl(projectId, p)
          : undefined,
    });

    if (emitIndependentSpouseRows && spouses.length > 0) {
      spouses.forEach((sp, spIdx) => {
        const spEntryId = `${p.id}::spouse::${sp.id}`;
        const spRole =
          readModel.getRankLabel(sp.id) ||
          (p.sex === 'female'
            ? spIdx === 0
              ? '夫'
              : '继夫'
            : spIdx === 0
              ? '配'
              : '继配');
        const spGraphKids = getChildren(chartGraphIndex, sp.id);
        const spKidIds = new Set(spGraphKids.map((c) => c.childId));
        const spKids =
          spKidIds.size > 0
            ? kids.filter((k) => spKidIds.has(k.id))
            : [];
        const spUseManualBio =
          !resolvedLayout.biographyTemplate.overrideManualBiography &&
          isBiographyManuallyEdited(sp) &&
          Boolean(sp.biography?.trim());
        const spManualBio = spUseManualBio ? sp.biography!.trim() : '';
        const spGeneratedRuns =
          !resolvedLayout.showBiography || spManualBio
            ? undefined
            : generatePersonBiographyRuns(sp, chartPersons, chartGraphIndex, {
                clanSurname: projectSurname,
                format: {
                  fields: spouseBioFields,
                  template: resolvedLayout.biographyTemplate,
                  lineageStyle: layout.lineageStyle,
                  biographyPunctuation: resolvedLayout.biographyPunctuation,
                  childrenPunctuation: resolvedLayout.childrenPunctuation,
                  emptyBiographyPolicy: resolvedLayout.emptyBiographyPolicy,
                  omitHeaderIdentity: true,
                },
              });
        const spSummary = !resolvedLayout.showBiography
          ? ''
          : spManualBio || (spGeneratedRuns ?? []).map((r) => r.text).join('');
        const spDisplayName = sp.displayName.trim() || getPersonGivenName(sp);
        addedWords += spDisplayName.length + spSummary.length;
        spousePersonByEntryId.set(spEntryId, sp);
        spouseChildrenByEntryId.set(spEntryId, spKids);
        entries.push({
          id: spEntryId,
          name: spDisplayName,
          surname: sp.surname ?? undefined,
          generation: personGen,
          isSpouseRow: true,
          identityLabel: spRole,
          summaryText: spSummary,
          summaryRuns:
            spGeneratedRuns && spGeneratedRuns.length > 0
              ? spGeneratedRuns
              : undefined,
          highlightNames: collectBiographyHighlightNames({
            selfName: spDisplayName,
            spouses: [],
            childrenNames: spKids.map((c) => c.name),
          }),
          childrenNames: spKids.map((c) => c.name),
          childrenRefs:
            spKids.length > 0
              ? spKids.map((c) => ({
                  id: c.id,
                  name: c.name,
                  sex: c.sex,
                  ...(c.annotation ? { annotation: c.annotation } : {}),
                }))
              : undefined,
          avatarUrl:
            resolvedLayout.photoDisplayMode !== 'none'
              ? resolveBookPortraitUrl(projectId, sp)
              : undefined,
        });
      });
    }
  }

  const bookIndexEnabled =
    strategy.forceIndexTable || resolvedLayout.showIndexTable;
  const effectiveIndexEnabled =
    strategy.forceIndexTable ||
    (resolvedLayout.showIndexTable && leaf.indexConfig.enabled);
  const emitInlineIndex = !deferredIndexRows && effectiveIndexEnabled;
  const effectiveDiaoxianEnabled =
    strategy.hasChart &&
    resolvedLayout.showDiaoxian &&
    leaf.diaoxianConfig.enabled;
  const effectiveShixiEnabled =
    resolvedLayout.showShixi && leaf.shixiConfig.enabled;
  const resolvedIndexLayout = resolveBookLayoutOptions(layout);
  const indexRowsPerPage = computeIndexRowsPerPage(
    resolvedIndexLayout.indexTableStyle,
    resolvedIndexLayout.indexTableColumns,
  );
  const indexPagesCount =
    emitInlineIndex && sliced.length > 0
      ? Math.max(1, Math.ceil(sliced.length / indexRowsPerPage))
      : 0;
  const isHorizontalDiaoxian =
    resolvedLayout.lineageTreeStyle === 'horizontal';
  const isEulerVerticalChart =
    resolvedLayout.chartGeometry === 'euler_grid' && !isHorizontalDiaoxian;
  const startsWithCover = pages[0]?.type === 'cover';
  const hasRealInsideCover = pages[1]?.type === 'cover_inside';
  const firstDiaoxianPageIndex = pages.length + indexPagesCount + pageIndexOffset;
  const entrySummaryById = new Map(entries.map((e) => [e.id, e.summaryText]));
  const rawTreePersons: NonNullable<CompiledPage['treePersons']> = [];
  const refTargetByNodeId = canonicalGraph.refTargetByNodeId;
  if (effectiveDiaoxianEnabled) {
    // ADR-0182: 统一消费前置规整层节点（含失考占位、出嗣/兼祧虚线注记、养继词与可选欧式格内简传）
    for (const cNode of canonicalGraph.chartNodes) {
      if (cNode.isMissingPlaceholder) {
        rawTreePersons.push({
          id: cNode.id,
          name: '失考',
          generation: cNode.generation,
          fatherId: cNode.fatherId,
          isMissingPlaceholder: true,
          ...(cNode.generationWord
            ? { generationWord: cNode.generationWord }
            : {}),
        });
        continue;
      }
      if (cNode.isDualHeirRef || cNode.isAdoptedOutRef) {
        rawTreePersons.push({
          id: cNode.id,
          name: isEulerVerticalChart
            ? stripClanSurnameForChart(cNode.name, projectSurname)
            : cNode.name,
          sex: cNode.sex,
          generation: cNode.generation,
          fatherId: cNode.fatherId,
          ...(cNode.isDualHeirRef ? { isDualHeirRef: true } : {}),
          ...(cNode.isAdoptedOutRef ? { isAdoptedOutRef: true } : {}),
          ...(!isEulerVerticalChart && cNode.kinshipNote
            ? { kinshipNote: cNode.kinshipNote }
            : {}),
          rank: cNode.isDualHeirRef ? '兼祧' : '出嗣',
          ...(cNode.generationWord
            ? { generationWord: cNode.generationWord }
            : {}),
        });
        continue;
      }
      const p = cNode.person;
      if (!p) continue;
      const spouses = readModel.getSpouses(p.id);
      const profile = selectBiographyProfile(
        resolvedLayout.biographyTemplate,
        false,
        p.sex,
      );
      const spouseItemCfg = profile.find((i) => i.key === 'spouses');
      const spouseEntries = buildDiaoxianSpouseItems(spouses, {
        configuredPrefix: spouseItemCfg?.prefix,
        subjectSex: p.sex,
        getRoleLabel: (spId) => readModel.getRankLabel(spId),
      });
      const fullSummary = entrySummaryById.get(p.id) ?? '';
      const rawInlineBrief =
        !isEulerVerticalChart &&
        strategy.supportsEulerInlineBrief &&
        resolvedLayout.eulerChartMode === 'inline_brief' &&
        fullSummary
          ? fullSummary.replace(/\s+/g, ' ').trim()
          : '';
      const inlineBriefBio = rawInlineBrief
        ? rawInlineBrief.length > 26
          ? `${rawInlineBrief.slice(0, 24)}…`
          : rawInlineBrief
        : undefined;
      rawTreePersons.push({
        id: cNode.id,
        name: isEulerVerticalChart
          ? stripClanSurnameForChart(cNode.name, projectSurname)
          : cNode.name,
        sex: cNode.sex,
        generation: cNode.generation,
        fatherId: cNode.fatherId,
        rank: readModel.getRankLabel(p.id) || undefined,
        briefBio: formatCompactDiaoxianLifespan(p),
        spousesText: formatBookSpousesText(spouses),
        spouses: spouseEntries.length > 0 ? spouseEntries : undefined,
        ...(!isEulerVerticalChart && cNode.kinshipNote
          ? { kinshipNote: cNode.kinshipNote }
          : {}),
        ...(inlineBriefBio ? { inlineBriefBio } : {}),
        ...(cNode.generationWord
          ? { generationWord: cNode.generationWord }
          : {}),
      });
    }
  }
  const budget = strategy.resolveChartPageBudget(
    layout.paperSize,
    resolvedLayout.eulerChartMode,
    resolvedLayout.chartGeometry,
  );
  const resolveTreeShowTierPlaques = (
    windowPageIdx: number,
    globalOffset: number,
  ): boolean => {
    if (windowPageIdx === 0) return true;
    return isReadingStartPageInSpread(
      firstDiaoxianPageIndex + globalOffset,
      startsWithCover,
      hasRealInsideCover,
    );
  };
  const diaoxianWindows = effectiveDiaoxianEnabled
    ? isHorizontalDiaoxian
      ? buildHorizontalDiaoxianWindows(
          rawTreePersons,
          resolvedLayout.lineageTreeGenerations || 6,
          budget.maxUnitsPerPage,
        )
      : isEulerVerticalChart
        ? buildEulerVerticalDiaoxianWindows({
            persons: rawTreePersons,
            genCount: resolvedLayout.lineageTreeGenerations || 5,
            colsWithPlaque: budget.maxLeavesPerPage,
            colsWithoutPlaque: budget.maxLeavesPerPage + 2,
            showSpouse: resolvedLayout.showTreeSpouse,
            resolveShowTierPlaques: resolveTreeShowTierPlaques,
          })
        : buildVerticalDiaoxianWindows(
            rawTreePersons,
            resolvedLayout.lineageTreeGenerations || 5,
            budget.maxUnitsPerPage,
            resolveDiaoxianVariantSpec('vertical', resolvedLayout.lineageTreeVariant)
              .verticalMode,
            {
              showSpouse: resolvedLayout.showTreeSpouse,
              maxLeavesPerPage: budget.maxLeavesPerPage,
              resolveShowTierPlaques: resolveTreeShowTierPlaques,
            },
          )
    : [];
  const diaoxianPagesCount =
    effectiveDiaoxianEnabled && sliced.length > 0
      ? Math.max(1, diaoxianWindows.length)
      : 0;
  const chartPageByPersonId = new Map<string, number>();
  if (effectiveDiaoxianEnabled && diaoxianWindows.length > 0) {
    const firstChartPageNo = pages.length + 1 + indexPagesCount;
    diaoxianWindows.forEach((win, wIdx) => {
      const pNo = firstChartPageNo + wIdx;
      for (const tp of win.persons) {
        if (!chartPageByPersonId.has(tp.id)) {
          chartPageByPersonId.set(tp.id, pNo);
        }
      }
    });
  }

  const registerVariant = strategy.resolveRegisterLayout(
    resolvedLayout.registerDirection,
    resolvedLayout.headerStyle,
    resolvedLayout.registerStyle,
  );
  const firstShixiPageNo =
    pages.length + 1 + indexPagesCount + diaoxianPagesCount;
  const firstShixiPageIndex =
    pages.length + indexPagesCount + diaoxianPagesCount + pageIndexOffset;
  const isEulerGridRegister =
    effectiveShixiEnabled &&
    (registerVariant === 'euler_vertical_grid' ||
      registerVariant === 'euler_horizontal_grid');

  let eulerBuiltPages: ReturnType<typeof buildEulerRegisterPages>['pages'] = [];
  const shixiPageByPersonId = new Map<string, number>();
  let shixiPageChunks: CompiledLineageEntry[][];

  let didUpdateHorizontalEulerEntry = false;
  const runEulerGridBuild = () => {
    const parentByPersonId = new Map<string, string | null>();
    for (const p of sliced) {
      parentByPersonId.set(p.id, resolveParentId(p));
    }
    const orderedChildIdsByParentId = new Map<string, string[]>();
    for (const [pid, refs] of childrenMap.entries()) {
      const primaryIds = refs.filter((r) => !r.isSecondary).map((r) => r.id);
      if (primaryIds.length > 0) {
        orderedChildIdsByParentId.set(pid, primaryIds);
      }
    }
    return buildEulerRegisterPages({
      entries,
      parentByPersonId,
      orderedChildIdsByParentId,
      layout,
      showBiography: resolvedLayout.showBiography,
      photoDisplayMode: resolvedLayout.photoDisplayMode,
      firstPageNo: firstShixiPageNo,
      firstPageIndex: firstShixiPageIndex,
      startsWithCover: pages[0]?.type === 'cover',
      hasRealInsideCover: pages[1]?.type === 'cover_inside',
      hasPageTitle: resolvedLayout.headerStyle === 'none',
      rootAncestorName: sliced[0] ? getPersonGivenName(sliced[0]) : undefined,
      baseTitle: totalTitle,
      direction:
        registerVariant === 'euler_horizontal_grid' ? 'horizontal' : 'vertical',
    });
  };

  if (isEulerGridRegister) {
    const eulerResult = runEulerGridBuild();
    eulerBuiltPages = eulerResult.pages;
    shixiPageChunks = eulerBuiltPages.map((p) => p.entries);
    for (const [pid, pNo] of eulerResult.primaryPageByPersonId.entries()) {
      shixiPageByPersonId.set(pid, pNo);
    }
  } else {
    shixiPageChunks = paginateLineageTableEntries(
      entries,
      layout,
      resolvedLayout.showBiography,
      resolvedLayout.headerStyle === 'none',
    );
    shixiPageChunks.forEach((chunk, pageIdx) => {
      for (const entry of chunk) {
        if (!entry.isSpouseRow) {
          shixiPageByPersonId.set(entry.id, firstShixiPageNo + pageIdx);
        }
      }
    });
  }
  for (const entry of entries) {
    const isSpouse = Boolean(entry.isSpouseRow);
    const person = isSpouse
      ? spousePersonByEntryId.get(entry.id)
      : personById.get(entry.id);
    if (!isSpouse) {
      const pid = person ? resolveParentId(person) : null;
      if (pid) {
        entry.fatherPageRef = shixiPageByPersonId.get(pid);
      }
      const chartRef = chartPageByPersonId.get(entry.id);
      if (chartRef !== undefined) {
        entry.chartPageRef = chartRef;
      }
    }
    const kidObjs = isSpouse
      ? (spouseChildrenByEntryId.get(entry.id) ?? [])
      : (childrenMap.get(entry.id) || []);
    if (kidObjs.length > 0) {
      entry.childrenRefs = kidObjs.map((c) => {
        const refPage = shixiPageByPersonId.get(c.id);
        let annotation = c.annotation;
        if (c.isSecondary && c.kinshipKind === 'dual_heir' && refPage) {
          annotation = `兼祧，见第${refPage}页`;
        }
        return {
          id: c.id,
          name: c.name,
          sex: c.sex,
          pageRef: refPage,
          ...(annotation ? { annotation } : {}),
        };
      });
      // 非竖排欧式子列（流式行传 + 现代三列表格 + 横排五世分格）：若子女后缀包含 `$page`，待全书页码落定后用最终页码重渲染一次
      if (!earlyIsEulerRegister && resolvedLayout.showBiography && person) {
        const useManualBio =
          !resolvedLayout.biographyTemplate.overrideManualBiography &&
          isBiographyManuallyEdited(person) &&
          Boolean(person.biography?.trim());
        const profile = selectBiographyProfile(
          resolvedLayout.biographyTemplate,
          isSpouse,
          person.sex,
        );
        const childrenCfg = profile.find((i) => i.key === 'children');
        if (!useManualBio && childrenCfg?.enabled && childrenCfg.suffix?.includes('$page')) {
          const childPageTokenById = new Map<string, string>();
          for (const kid of kidObjs) {
            if (shixiPageByPersonId.has(kid.id)) {
              childPageTokenById.set(
                kid.id,
                `${CHILD_PAGE_TOKEN_OPEN}${kid.id}${CHILD_PAGE_TOKEN_CLOSE}`,
              );
            }
          }
          const tokenRuns = generatePersonBiographyRuns(
            person,
            chartPersons,
            chartGraphIndex,
            {
              clanSurname: projectSurname,
              format: {
                fields: isSpouse ? spouseBioFields : mainBioFields,
                template: resolvedLayout.biographyTemplate,
                lineageStyle: layout.lineageStyle,
                biographyPunctuation: resolvedLayout.biographyPunctuation,
                childrenPunctuation: resolvedLayout.childrenPunctuation,
                emptyBiographyPolicy: resolvedLayout.emptyBiographyPolicy,
                omitHeaderIdentity: true,
                childPageById: shixiPageByPersonId,
                childPageTokenById,
              },
            },
          );
          const resolvedRuns = resolveChildPageRunsTemplate(
            { suffixTemplate: childrenCfg.suffix, runs: tokenRuns },
            entry.childrenRefs,
          );
          const hasAnyChildInGraph =
            getChildren(chartGraphIndex, person.id).length > 0 || kidObjs.length > 0;
          const rawSummary = resolvedRuns.map((r) => r.text).join('');
          const addNoHeir = shouldAppendNoHeirNote({
            person,
            hasAnyChild: hasAnyChildInGraph,
            useManualBio: false,
            summaryText: rawSummary,
          });
          const noHeirSuffix = /[。！？；;]$/.test(rawSummary.trim())
            ? '无传。'
            : '，无传。';
          const finalTokenRuns = addNoHeir
            ? [...tokenRuns, { text: noHeirSuffix, bold: false }]
            : tokenRuns;
          entry.childPageRunsTemplate = {
            suffixTemplate: childrenCfg.suffix,
            runs: finalTokenRuns,
          };
          const nextSummary = appendNoHeirNoteIfNeeded(rawSummary, addNoHeir);
          if (nextSummary !== entry.summaryText) {
            didUpdateHorizontalEulerEntry = true;
          }
          entry.summaryText = nextSummary;
          entry.summaryRuns = addNoHeir
            ? [...resolvedRuns, { text: noHeirSuffix, bold: false }]
            : resolvedRuns;
        }
      }
    }
  }

  // 横排五世分格：若 `$page` 子女页码回填更新了摘要，按最新文本重建分格页以保证 `horizontalLines` 同步
  if (
    effectiveShixiEnabled &&
    registerVariant === 'euler_horizontal_grid' &&
    didUpdateHorizontalEulerEntry
  ) {
    const rebuilt = runEulerGridBuild();
    eulerBuiltPages = rebuilt.pages;
    shixiPageChunks = eulerBuiltPages.map((p) => p.entries);
    shixiPageByPersonId.clear();
    for (const [pid, pNo] of rebuilt.primaryPageByPersonId.entries()) {
      shixiPageByPersonId.set(pid, pNo);
    }
  }

  // 1. 族丁检索表：整书编译时收集至全书统一「索引」段；切片预览时按原有方式内联输出
  if (deferredIndexRows && bookIndexEnabled && sliced.length > 0) {
    const fallbackRefPage = effectiveShixiEnabled
      ? firstShixiPageNo
      : pages.length + 1;
    for (const p of sliced) {
      const pid = resolveParentId(p);
      const parent = pid ? personById.get(pid) : undefined;
      deferredIndexRows.push({
        name: getPersonGivenName(p),
        generation: resolveGen(p.id),
        fatherName: (parent ? getPersonGivenName(parent) : undefined) || '—',
        pageRef: shixiPageByPersonId.get(p.id) ?? fallbackRefPage,
      });
    }
  } else if (emitInlineIndex) {
    const rowsPerPage = indexRowsPerPage;
    const rawInlineRows = sliced.map((p) => ({
      name: getPersonGivenName(p),
      generation: resolveGen(p.id),
      fatherName:
        (() => {
          const pid = resolveParentId(p);
          const parent = pid ? personById.get(pid) : undefined;
          return parent ? getPersonGivenName(parent) : undefined;
        })() || '—',
      pageRef: shixiPageByPersonId.get(p.id) ?? firstShixiPageNo,
    }));
    const allInlineRows =
      resolvedIndexLayout.indexTableStyle === 'vertical'
        ? sortIndexRowsByGeneration(rawInlineRows)
        : sortIndexRowsGlobally(rawInlineRows);
    const totalIdxPages = Math.max(1, Math.ceil(allInlineRows.length / rowsPerPage));
    for (let i = 0; i < totalIdxPages; i++) {
      const pageNo = pages.length + 1;
      if (i === 0 && sectionCode !== 'preface' && leaf.inToc !== false) {
        tocEntries.push({
          title: `${leaf.eyebrowTitle || totalTitle} · 检索表`,
          sectionLabel: chapterTitle || volumeTitle,
          pageNo,
          level: 2,
        });
      }
      const sliceRows = allInlineRows.slice(
        i * rowsPerPage,
        (i + 1) * rowsPerPage,
      );

      pages.push({
        pageNo,
        sourceNodeId: leaf.id,
        type: 'lineage_index',
        sectionCode: 'lineage',
        headerTitle: book.headerName || book.bookName,
        eyebrowTitle: eyebrow,
        hallName: book.hallName || '',
        chapterTitle,
        banxinTitle: '检索表',
        title: '检索表',
        indexRows: sliceRows,
      });
    }
  }

  // 2. 吊线图
  if (effectiveDiaoxianEnabled && diaoxianWindows.length > 0) {
    const firstDiaoxianPageNo = pages.length + 1;
    const pageByWindowAndPerson = new Map<string, number>();
    diaoxianWindows.forEach((win, wIdx) => {
      const pNo = firstDiaoxianPageNo + wIdx;
      for (const tp of win.persons) {
        const key = `${win.startGen}:${tp.id}`;
        if (!pageByWindowAndPerson.has(key)) {
          pageByWindowAndPerson.set(key, pNo);
        }
      }
    });

    diaoxianWindows.forEach((win, wIdx) => {
      const pageNo = pages.length + 1;
      if (wIdx === 0 && sectionCode !== 'preface' && leaf.inToc !== false) {
        tocEntries.push({
          title: `${leaf.eyebrowTitle || totalTitle} · 世系图`,
          sectionLabel: chapterTitle || volumeTitle,
          pageNo,
          level: 2,
        });
      }
      const prevStartGen =
        win.startGen -
        Math.max(
          1,
          (resolvedLayout.lineageTreeGenerations ||
            (isHorizontalDiaoxian ? 9 : 5)) - 1,
        );

      const vertWin = isHorizontalDiaoxian
        ? undefined
        : (win as Extract<typeof win, { isWidthSplitContinuation: boolean }>);

      pages.push({
        pageNo,
        sourceNodeId: leaf.id,
        type: 'lineage_tree',
        sectionCode: 'lineage',
        headerTitle: book.headerName || book.bookName,
        eyebrowTitle: eyebrow,
        hallName: book.hallName || '',
        chapterTitle,
        banxinTitle: totalTitle,
        lineageStyle: layout.lineageStyle,
        chartGeometry: resolvedLayout.chartGeometry,
        eulerChartMode: resolvedLayout.eulerChartMode,
        ...(vertWin?.generations ? { treeGenerations: vertWin.generations } : {}),
        ...(vertWin?.crossPageBuses
          ? { treeCrossPageBuses: vertWin.crossPageBuses }
          : {}),
        ...(vertWin?.showTierPlaques !== undefined
          ? { showTierPlaques: vertWin.showTierPlaques }
          : {}),
        title: wIdx === 0 ? `${totalTitle} · 世系图` : '',
        treePersons: win.persons.map((tp) => {
          const targetPersonId = refTargetByNodeId.get(tp.id) ?? tp.id;
          const targetPage = tp.isMissingPlaceholder
            ? undefined
            : shixiPageByPersonId.get(targetPersonId);
          const forwardRef =
            !tp.isMissingPlaceholder && tp.generation === win.endGen
              ? pageByWindowAndPerson.get(`${win.endGen}:${tp.id}`)
              : undefined;
          const backwardRef =
            !tp.isMissingPlaceholder &&
            win.isHorizontalContinuation &&
            tp.generation === win.startGen
              ? pageByWindowAndPerson.get(`${prevStartGen}:${tp.id}`)
              : undefined;
          const resolvedKinshipNote =
            !isEulerVerticalChart &&
            (tp.isDualHeirRef || tp.isAdoptedOutRef) &&
            tp.kinshipNote &&
            targetPage
              ? `${tp.kinshipNote}·见${targetPage}页`
              : isEulerVerticalChart
                ? undefined
                : tp.kinshipNote;
          return {
            ...tp,
            ...(targetPage ? { shixiPageRef: targetPage } : {}),
            ...(resolvedKinshipNote
              ? { kinshipNote: resolvedKinshipNote }
              : {}),
            ...(forwardRef && forwardRef !== pageNo
              ? { continuationPageRef: forwardRef }
              : {}),
            ...(backwardRef && backwardRef !== pageNo
              ? { continuationFromPageRef: backwardRef }
              : {}),
          };
        }),
      });
    });
  }

  // 3. 世系表（按物理高度分页，杜绝预览与 PDF 底部截断）
  if (effectiveShixiEnabled) {
    for (let i = 0; i < shixiPageChunks.length; i++) {
      const pageNo = pages.length + 1;
      if (i === 0 && sectionCode !== 'preface' && leaf.inToc !== false) {
        tocEntries.push({
          title: `${leaf.eyebrowTitle || totalTitle} · 世系表`,
          sectionLabel: chapterTitle || volumeTitle,
          pageNo,
          level: 2,
        });
      }
      pages.push({
        pageNo,
        sourceNodeId: leaf.id,
        type: 'lineage_table',
        sectionCode: 'lineage',
        headerTitle: book.headerName || book.bookName,
        eyebrowTitle: eyebrow,
        hallName: book.hallName || '',
        chapterTitle,
        banxinTitle: totalTitle,
        title: `${totalTitle} · 世系表`,
        lineageEntries: shixiPageChunks[i],
        ...(isEulerGridRegister && eulerBuiltPages[i]
          ? { eulerGridPage: eulerBuiltPages[i].eulerGridPage }
          : {}),
        lineageStyle: layout.lineageStyle,
      });
    }
  }

  return addedWords;
}


/**
 * 横排吊线图样式三名下生卒年龄（ADR-0124 Rev 2）：
 * 与世系卡片同源调用 formatLifespan（已故按虚岁、在世按周岁），
 * 仅收紧连字符与「卒」字旁空格以适配 5–6 世窄列完整显示。
 */
export function formatCompactDiaoxianLifespan(
  p: {
    birthYear?: number | null;
    deathYear?: number | null;
    isLiving?: boolean | null;
  },
  referenceYear?: number,
): string | undefined {
  const raw = formatLifespan({ birthYear: p.birthYear, deathYear: p.deathYear, isLiving: p.isLiving ?? undefined }, referenceYear);
  if (!raw) return undefined;
  const compact = raw.replace(/\s*-\s*/g, '-').replace(/^卒\s+/, '卒');
  return compact || undefined;
}
