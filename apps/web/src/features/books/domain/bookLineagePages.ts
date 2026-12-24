import { formatLifespan } from '@yunpu/genealogy-core';
import type { TreeItem } from '../../../components/common/Tree/types';
import { selectBiographyProfile } from '../../lineage/domain/biographyTemplate';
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
  appendNoHeirNoteIfNeeded,
  buildBookLineagePlan,
  shouldAppendNoHeirNote,
} from './bookLineageOrdering';
import type { ResolvedBookLayoutOptions } from './bookLayoutPresets';
import {
  buildDiaoxianSpouseItems,
  formatBookSpousesText,
  resolveSpouseFallbackPrefix,
} from './bookSpouseFormat';
import { paginateLineageTableEntries } from './bookTypesettingEngine';
import { buildHorizontalDiaoxianWindows } from './diaoxianLayout';

/**
 * 谱书谱系节点编译器（P4-3C）：
 * 统一编排族丁检索表、横/竖吊线图窗口与跨页双向引用，以及按物理高度分页的谱系表。
 */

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
}

/** 编译单个谱系目录节点（检索表 → 吊线图 → 谱系表），返回新增字数。 */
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
  const plan = buildBookLineagePlan({
    allPersons: chartPersons,
    node: leaf,
    graphIndex: chartGraphIndex,
    lineageEntryOrder: resolvedLayout.lineageEntryOrder,
    childrenOrderPolicy: resolvedLayout.childrenOrderPolicy,
  });
  const sliced = plan.orderedPersons;
  const treeOrderedPersons = plan.dfsPersons;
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

  const eyebrow = leaf.eyebrowTitle || volumeTitle || '谱系';
  const totalTitle = leaf.totalTitle || book.bookName;

  const readModel = createLineageReadModel(
    chartPersons,
    chartGraphIndex,
    projectSurname,
    projectId,
  );

  const entries: CompiledLineageEntry[] = sliced
    .map((p) => {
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
      const generatedRuns =
        !resolvedLayout.showBiography || manualBio
          ? undefined
          : generatePersonBiographyRuns(p, chartPersons, chartGraphIndex, {
              clanSurname: projectSurname,
              format: {
                fields: resolvedLayout.biographyFields,
                template: resolvedLayout.biographyTemplate,
                lineageStyle: layout.lineageStyle,
                childrenPunctuation: resolvedLayout.childrenPunctuation,
                emptyBiographyPolicy: resolvedLayout.emptyBiographyPolicy,
                omitHeaderIdentity: true,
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
        return null;
      }
      const given = getPersonGivenName(p);
      addedWords += given.length + summary.length;
      return {
        id: p.id,
        name: given,
        surname: p.surname ?? undefined,
        aliasesText,
        generation: resolveGen(p.id),
        rank: rank || undefined,
        fatherName: father ? getPersonGivenName(father) : undefined,
        spousesText: formatBookSpousesText(spouses),
        spouseFallbackPrefix:
          spouses.length > 0
            ? resolveSpouseFallbackPrefix(spouses, p.sex)
            : undefined,
        branchHeader: plan.branchHeaderByPersonId.get(p.id),
        summaryText: summary,
        summaryRuns:
          effectiveRuns && effectiveRuns.length > 0 ? effectiveRuns : undefined,
        highlightNames: collectBiographyHighlightNames({
          selfName: given,
          fatherName: father ? getPersonGivenName(father) : undefined,
          spouses,
          childrenNames: kids.map((c) => c.name),
        }),
        childrenNames: kids.map((c) => c.name),
        childrenRefs:
          kids.length > 0
            ? kids.map((c) => ({
                name: c.name,
                sex: c.sex,
                ...(c.annotation ? { annotation: c.annotation } : {}),
              }))
            : undefined,
        avatarUrl:
          resolvedLayout.photoDisplayMode !== 'none'
            ? (p.avatarKey ?? undefined)
            : undefined,
      };
    })
    .filter((e): e is NonNullable<typeof e> => e !== null);

  const effectiveIndexEnabled =
    resolvedLayout.showIndexTable && leaf.indexConfig.enabled;
  const effectiveDiaoxianEnabled =
    resolvedLayout.showDiaoxian && leaf.diaoxianConfig.enabled;
  const effectiveShixiEnabled =
    resolvedLayout.showShixi && leaf.shixiConfig.enabled;
  const indexRowsPerPage = layout.lineageStyle === 'modern_double' ? 60 : 18;
  const indexPagesCount =
    effectiveIndexEnabled && sliced.length > 0
      ? Math.max(1, Math.ceil(sliced.length / indexRowsPerPage))
      : 0;
  const isHorizontalDiaoxian =
    layout.lineageStyle === 'modern_double' ||
    resolvedLayout.lineageTreeStyle === 'horizontal';
  const rawTreePersons: NonNullable<CompiledPage['treePersons']> = [];
  const dualHeirTargetByNodeId = new Map<string, string>();
  if (effectiveDiaoxianEnabled) {
    // ADR-0123 v2 + ADR-0141: 吊线图按主脉房派树与同父排行展开，兼祧次房保留挂线节点并指向主房行传页码
    for (const p of treeOrderedPersons) {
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
      rawTreePersons.push({
        id: p.id,
        name: getPersonGivenName(p),
        sex: p.sex,
        generation: resolveGen(p.id),
        fatherId: resolveParentId(p),
        rank: readModel.getRankLabel(p.id) || undefined,
        briefBio: formatCompactDiaoxianLifespan(p),
        spousesText: formatBookSpousesText(spouses),
        spouses: spouseEntries.length > 0 ? spouseEntries : undefined,
      });

      const secondaryDualHeirs = (childrenMap.get(p.id) || []).filter(
        (c) => c.isSecondary && c.kinshipKind === 'dual_heir',
      );
      for (const heir of secondaryDualHeirs) {
        const refNodeId = `${p.id}::dual::${heir.id}`;
        dualHeirTargetByNodeId.set(refNodeId, heir.id);
        rawTreePersons.push({
          id: refNodeId,
          name: `${heir.name}（兼祧）`,
          sex: heir.sex,
          generation: resolveGen(p.id) + 1,
          fatherId: p.id,
          rank: '兼祧',
        });
      }
    }
  }
  const maxDiaoxianRowsPerPage = layout.paperSize === 'k16_185x260' ? 14 : 16;
  const horizontalDiaoxianWindows =
    effectiveDiaoxianEnabled && isHorizontalDiaoxian
      ? buildHorizontalDiaoxianWindows(
          rawTreePersons,
          resolvedLayout.lineageTreeGenerations || 9,
          maxDiaoxianRowsPerPage,
        )
      : [];
  const diaoxianPagesCount =
    effectiveDiaoxianEnabled && sliced.length > 0
      ? isHorizontalDiaoxian
        ? Math.max(1, horizontalDiaoxianWindows.length)
        : 1
      : 0;

  const firstShixiPageNo =
    pages.length + 1 + indexPagesCount + diaoxianPagesCount;
  const shixiPageChunks = paginateLineageTableEntries(
    entries,
    layout,
    resolvedLayout.showBiography,
    resolvedLayout.headerStyle === 'none',
  );
  const shixiPageByPersonId = new Map<string, number>();
  shixiPageChunks.forEach((chunk, pageIdx) => {
    for (const entry of chunk) {
      shixiPageByPersonId.set(entry.id, firstShixiPageNo + pageIdx);
    }
  });
  for (const entry of entries) {
    const person = personById.get(entry.id);
    const pid = person ? resolveParentId(person) : null;
    if (pid) {
      entry.fatherPageRef = shixiPageByPersonId.get(pid);
    }
    const kidObjs = childrenMap.get(entry.id) || [];
    if (kidObjs.length > 0) {
      entry.childrenRefs = kidObjs.map((c) => {
        const refPage = shixiPageByPersonId.get(c.id);
        let annotation = c.annotation;
        if (c.isSecondary && c.kinshipKind === 'dual_heir' && refPage) {
          annotation = `兼祧，见第${refPage}页`;
        }
        return {
          name: c.name,
          sex: c.sex,
          pageRef: refPage,
          ...(annotation ? { annotation } : {}),
        };
      });
    }
  }

  // 1. 族丁检索表
  if (effectiveIndexEnabled) {
    const rowsPerPage = indexRowsPerPage;
    const totalIdxPages = Math.max(1, Math.ceil(sliced.length / rowsPerPage));
    for (let i = 0; i < totalIdxPages; i++) {
      const pageNo = pages.length + 1;
      if (i === 0 && sectionCode !== 'preface') {
        tocEntries.push({
          title: `${leaf.eyebrowTitle || totalTitle} · ${leaf.indexConfig.tocTitle || '族丁检索表'}`,
          sectionLabel: chapterTitle || volumeTitle,
          pageNo,
          level: 2,
        });
      }
      const sliceRows = sliced
        .slice(i * rowsPerPage, (i + 1) * rowsPerPage)
        .map((p) => ({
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

      pages.push({
        pageNo,
        sourceNodeId: leaf.id,
        type: 'lineage_index',
        sectionCode: 'lineage',
        headerTitle: book.headerName || book.bookName,
        eyebrowTitle: eyebrow,
        hallName: book.hallName || '',
        chapterTitle,
        banxinTitle: leaf.indexConfig.tocTitle || totalTitle,
        title: leaf.indexConfig.tocTitle || '族丁检索表',
        indexRows: sliceRows,
      });
    }
  }

  // 2. 吊线图
  if (effectiveDiaoxianEnabled) {
    if (isHorizontalDiaoxian && horizontalDiaoxianWindows.length > 0) {
      const firstDiaoxianPageNo = pages.length + 1;
      const pageByWindowAndPerson = new Map<string, number>();
      horizontalDiaoxianWindows.forEach((win, wIdx) => {
        const pNo = firstDiaoxianPageNo + wIdx;
        for (const tp of win.persons) {
          const key = `${win.startGen}:${tp.id}`;
          if (!pageByWindowAndPerson.has(key)) {
            pageByWindowAndPerson.set(key, pNo);
          }
        }
      });

      horizontalDiaoxianWindows.forEach((win, wIdx) => {
        const pageNo = pages.length + 1;
        if (wIdx === 0 && sectionCode !== 'preface') {
          tocEntries.push({
            title: `${leaf.eyebrowTitle || totalTitle} · ${leaf.diaoxianConfig.tocTitle || '吊线图'}`,
            sectionLabel: chapterTitle || volumeTitle,
            pageNo,
            level: 2,
          });
        }
        const prevStartGen =
          win.startGen -
          Math.max(1, (resolvedLayout.lineageTreeGenerations || 9) - 1);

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
          title:
            wIdx === 0
              ? `${totalTitle} · ${leaf.diaoxianConfig.tocTitle || '吊线图'}`
              : '',
          treePersons: win.persons.map((tp) => {
            const forwardRef =
              tp.generation === win.endGen
                ? pageByWindowAndPerson.get(`${win.endGen}:${tp.id}`)
                : undefined;
            const backwardRef =
              win.isHorizontalContinuation && tp.generation === win.startGen
                ? pageByWindowAndPerson.get(`${prevStartGen}:${tp.id}`)
                : undefined;
            return {
              ...tp,
              shixiPageRef: shixiPageByPersonId.get(dualHeirTargetByNodeId.get(tp.id) ?? tp.id),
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
    } else {
      const pageNo = pages.length + 1;
      if (sectionCode !== 'preface') {
        tocEntries.push({
          title: `${leaf.eyebrowTitle || totalTitle} · ${leaf.diaoxianConfig.tocTitle || '吊线图'}`,
          sectionLabel: chapterTitle || volumeTitle,
          pageNo,
          level: 2,
        });
      }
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
        title: `${totalTitle} · ${leaf.diaoxianConfig.tocTitle || '吊线图'}`,
        treePersons: (() => {
          const minGen = rawTreePersons.reduce(
            (acc, tp) => Math.min(acc, tp.generation),
            Number.POSITIVE_INFINITY,
          );
          const maxGen = Number.isFinite(minGen)
            ? minGen + resolvedLayout.lineageTreeGenerations - 1
            : Number.POSITIVE_INFINITY;
          return rawTreePersons
            .filter((tp) => tp.generation <= maxGen)
            .slice(0, 48)
            .map((tp) => ({
              ...tp,
              shixiPageRef: shixiPageByPersonId.get(
                dualHeirTargetByNodeId.get(tp.id) ?? tp.id,
              ),
            }));
        })(),
      });
    }
  }

  // 3. 谱系表（按物理高度分页，杜绝预览与 PDF 底部截断）
  if (effectiveShixiEnabled) {
    for (let i = 0; i < shixiPageChunks.length; i++) {
      const pageNo = pages.length + 1;
      if (i === 0 && sectionCode !== 'preface') {
        tocEntries.push({
          title: `${leaf.eyebrowTitle || totalTitle} · ${leaf.shixiConfig.tocTitle || '谱系表'}`,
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
        title: `${totalTitle} · ${leaf.shixiConfig.tocTitle || '谱系表'}`,
        lineageEntries: shixiPageChunks[i],
        lineageStyle: layout.lineageStyle,
      });
    }
  }

  return addedWords;
}


/**
 * 横排吊线图样式三名下生卒年龄（ADR-0124 Rev 2）：
 * 与谱系卡片同源调用 formatLifespan（已故按虚岁、在世按周岁），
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
