import type { TreeItem } from '../../../components/common/Tree/types';
import { selectBiographyProfile } from '../../lineage/domain/biographyTemplate';
import type { PersonDto } from '../../lineage/api';
import {
  getPrimaryParentId,
  resolveAttachedSpouseAnchorId,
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
import { resolveChartPersons, sliceLineagePersons } from './bookCompilerHelpers';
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
  const sliced = sliceLineagePersons(chartPersons, leaf, chartGraphIndex);
  sliced.forEach((p) => uniqueMemberIds.add(p.id));

  const personById = new Map(chartPersons.map((p) => [p.id, p]));
  const resolveParentId = (p: PersonDto): string | null =>
    chartGraphIndex.personById.has(p.id)
      ? getPrimaryParentId(chartGraphIndex, p.id)
      : null;
  const isAttachedSpouse = (p: PersonDto): boolean =>
    Boolean(resolveAttachedSpouseAnchorId(chartGraphIndex, p.id));

  const childrenMap = new Map<
    string,
    Array<{ id: string; name: string; sex?: PersonDto['sex'] }>
  >();
  for (const p of sliced) {
    const parentId = resolveParentId(p);
    if (parentId && !isAttachedSpouse(p)) {
      const arr = childrenMap.get(parentId) || [];
      arr.push({ id: p.id, name: getPersonGivenName(p), sex: p.sex });
      childrenMap.set(parentId, arr);
    }
  }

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
      const summary = !resolvedLayout.showBiography
        ? ''
        : manualBio || (generatedRuns ?? []).map((r) => r.text).join('');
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
        generation: getPersonGeneration(p.id, chartGraphIndex),
        rank: rank || undefined,
        fatherName: father ? getPersonGivenName(father) : undefined,
        spousesText: formatBookSpousesText(spouses),
        spouseFallbackPrefix:
          spouses.length > 0
            ? resolveSpouseFallbackPrefix(spouses, p.sex)
            : undefined,
        summaryText: summary,
        summaryRuns:
          generatedRuns && generatedRuns.length > 0 ? generatedRuns : undefined,
        highlightNames: collectBiographyHighlightNames({
          selfName: given,
          fatherName: father ? getPersonGivenName(father) : undefined,
          spouses,
          childrenNames: kids.map((c) => c.name),
        }),
        childrenNames: kids.map((c) => c.name),
        avatarUrl:
          resolvedLayout.photoDisplayMode !== 'none'
            ? (p.avatarKey ?? undefined)
            : undefined,
      };
    })
    .filter((e): e is NonNullable<typeof e> => e !== null);

  const effectiveIndexEnabled =
    resolvedLayout.showIndexTable && leaf.indexConfig.enabled;
  const indexRowsPerPage = layout.lineageStyle === 'modern_double' ? 60 : 18;
  const indexPagesCount =
    effectiveIndexEnabled && sliced.length > 0
      ? Math.max(1, Math.ceil(sliced.length / indexRowsPerPage))
      : 0;
  const isHorizontalDiaoxian =
    layout.lineageStyle === 'modern_double' ||
    resolvedLayout.lineageTreeStyle === 'horizontal';
  const rawTreePersons: NonNullable<CompiledPage['treePersons']> = [];
  if (leaf.diaoxianConfig.enabled) {
    // ADR-0123 v2: 吊线图不增加配偶连线与独立节点，在主脉族人名下以结构化文字展示配偶（称谓词取自行传设置「配偶信息」前拼接词）
    for (const p of sliced) {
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
        generation: getPersonGeneration(p.id, chartGraphIndex),
        fatherId: resolveParentId(p),
        rank: readModel.getRankLabel(p.id) || undefined,
        briefBio: buildCompactBriefBio(p),
        spousesText: formatBookSpousesText(spouses),
        spouses: spouseEntries.length > 0 ? spouseEntries : undefined,
      });
    }
  }
  const maxDiaoxianRowsPerPage = layout.paperSize === 'k16_185x260' ? 14 : 16;
  const horizontalDiaoxianWindows =
    leaf.diaoxianConfig.enabled && isHorizontalDiaoxian
      ? buildHorizontalDiaoxianWindows(
          rawTreePersons,
          resolvedLayout.lineageTreeGenerations || 9,
          maxDiaoxianRowsPerPage,
        )
      : [];
  const diaoxianPagesCount =
    leaf.diaoxianConfig.enabled && sliced.length > 0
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
    true,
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
      entry.childrenRefs = kidObjs.map((c) => ({
        name: c.name,
        sex: c.sex,
        pageRef: shixiPageByPersonId.get(c.id),
      }));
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
          generation: getPersonGeneration(p.id, chartGraphIndex),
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
  if (leaf.diaoxianConfig.enabled) {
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
              shixiPageRef: shixiPageByPersonId.get(tp.id),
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
          const minGen = sliced.reduce(
            (acc, p) => Math.min(acc, getPersonGeneration(p.id, chartGraphIndex)),
            Number.POSITIVE_INFINITY,
          );
          const maxGen = Number.isFinite(minGen)
            ? minGen + resolvedLayout.lineageTreeGenerations - 1
            : Number.POSITIVE_INFINITY;
          return sliced
            .filter((p) => getPersonGeneration(p.id, chartGraphIndex) <= maxGen)
            .slice(0, 48);
        })().map((p) => {
          const spouses = readModel.getSpouses(p.id);
          const profile = selectBiographyProfile(
            resolvedLayout.biographyTemplate,
            false,
            p.sex,
          );
          const spousePrefixCfg = profile.find((it) => it.key === 'spouses')?.prefix;
          const spouseItems = buildDiaoxianSpouseItems(spouses, {
            configuredPrefix: spousePrefixCfg,
            subjectSex: p.sex,
            getRoleLabel: (spouseId) => readModel.getRankLabel(spouseId),
          });
          return {
            id: p.id,
            name: getPersonGivenName(p),
            sex: p.sex,
            generation: getPersonGeneration(p.id, chartGraphIndex),
            fatherId: resolveParentId(p),
            rank: readModel.getRankLabel(p.id) || undefined,
            briefBio: buildCompactBriefBio(p),
            spousesText: formatBookSpousesText(spouses),
            spouses: spouseItems.length > 0 ? spouseItems : undefined,
            shixiPageRef: shixiPageByPersonId.get(p.id),
          };
        }),
      });
    }
  }

  // 3. 谱系表（按物理高度分页，杜绝预览与 PDF 底部截断）
  if (leaf.shixiConfig.enabled) {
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


function buildCompactBriefBio(p: {
  birthYear?: number | null;
  deathYear?: number | null;
  extras?: Record<string, unknown> | null;
}): string | undefined {
  const parts: string[] = [];
  const zi = typeof p.extras?.zi === 'string' ? p.extras.zi.trim() : '';
  const hao = typeof p.extras?.hao === 'string' ? p.extras.hao.trim() : '';
  if (zi) parts.push(`字${zi}`);
  else if (hao) parts.push(`号${hao}`);
  if (typeof p.birthYear === 'number') parts.push(`生${p.birthYear}`);
  if (typeof p.deathYear === 'number') parts.push(`卒${p.deathYear}`);
  return parts.length > 0 ? `（${parts.join(' ')}）` : undefined;
}
