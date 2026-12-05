import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
  GitFork,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { FormSelect } from '@/components/ui/form-select';
import type { TreeItem } from '../../../components/common/Tree/types';
import type { ArticleDocument } from '../../articles/types';
import type { PersonDto } from '../../lineage/api';
import {
  getChildren,
  getParents,
  resolveAttachedSpouseAnchorId,
  type LineageGraphIndex,
} from '../../lineage/domain/lineageGraphIndex';
import { getPersonGeneration } from '../../lineage/utils/personDisplay';
import type { BookRecord, CatalogSectionCode } from '../types';

export type AssetPickerTab = 'lineage' | 'article';

export interface AssetPickerSelectionMode {
  kind: 'replace_lineage_start' | 'replace_lineage_end' | 'replace_article';
  nodeId: string;
  label: string;
}

export interface BookAssetPickerPanelProps {
  projectId: string;
  book: BookRecord;
  activeSection: CatalogSectionCode;
  activeSectionLabel: string;
  activeTab: AssetPickerTab;
  onTabChange: (tab: AssetPickerTab) => void;
  selectionMode: AssetPickerSelectionMode | null;
  onCancelSelectionMode: () => void;
  lineageTree: TreeItem[];
  personsByChart: Record<string, PersonDto[]>;
  graphIndexByChart: Record<string, LineageGraphIndex>;
  articleTree?: TreeItem[];
  articlesByKey: Record<string, ArticleDocument>;
  onPickLineageMember: (payload: {
    chartId: string;
    chartName: string;
    person: PersonDto;
    generation: number;
  }) => void;
  onPickArticle: (article: {
    sourceArticleId: string;
    sourceTitle: string;
  }) => void;
  onPickArticleFolder?: (payload: {
    folderId: string;
    folderName: string;
    articles: Array<{ sourceArticleId: string; sourceTitle: string }>;
  }) => void;
}

interface FlatChartOption {
  id: string;
  name: string;
}

function collectCharts(items: TreeItem[], acc: FlatChartOption[] = []): FlatChartOption[] {
  for (const item of items) {
    if (item.type === 'chart') {
      acc.push({
        id: String(item.id),
        name: String(item.data?.name ?? '未命名谱系'),
      });
    }
    if (item.children?.length) {
      collectCharts(item.children, acc);
    }
  }
  return acc;
}

function collectFolderArticles(
  items: TreeItem[] | undefined,
  resolveDoc: (id: string) => ArticleDocument | undefined,
  acc: Array<{ sourceArticleId: string; sourceTitle: string }> = [],
): Array<{ sourceArticleId: string; sourceTitle: string }> {
  if (!items) return acc;
  for (const item of items) {
    if (item.type === 'folder') {
      collectFolderArticles(item.children, resolveDoc, acc);
    } else {
      const id = String(item.id);
      const doc = resolveDoc(id);
      const title = doc?.title ?? String(item.data?.name ?? '未命名谱文');
      acc.push({ sourceArticleId: id, sourceTitle: title });
    }
  }
  return acc;
}

function filterArticleTree(
  items: TreeItem[],
  keyword: string,
  resolveDoc: (id: string) => ArticleDocument | undefined,
): TreeItem[] {
  const kw = keyword.trim().toLowerCase();
  if (!kw) return items;
  const out: TreeItem[] = [];
  for (const item of items) {
    if (item.type === 'folder') {
      const folderName = String(item.data?.name ?? '').toLowerCase();
      if (folderName.includes(kw)) {
        out.push(item);
      } else {
        const filteredChildren = filterArticleTree(
          item.children ?? [],
          keyword,
          resolveDoc,
        );
        if (filteredChildren.length > 0) {
          out.push({ ...item, children: filteredChildren });
        }
      }
    } else {
      const id = String(item.id);
      const title = (
        resolveDoc(id)?.title ?? String(item.data?.name ?? '')
      ).toLowerCase();
      if (title.includes(kw)) {
        out.push(item);
      }
    }
  }
  return out;
}

interface MemberTreeRowProps {
  person: PersonDto;
  depth: number;
  graphIndex: LineageGraphIndex;
  personById: ReadonlyMap<string, PersonDto>;
  expandedIds: ReadonlySet<string>;
  onToggleExpand: (personId: string) => void;
  actionLabel: string;
  onPick: (person: PersonDto, generation: number) => void;
}

const MemberTreeRow: React.FC<MemberTreeRowProps> = ({
  person,
  depth,
  graphIndex,
  personById,
  expandedIds,
  onToggleExpand,
  actionLabel,
  onPick,
}) => {
  const generation = getPersonGeneration(person.id, graphIndex);
  const childPersons = getChildren(graphIndex, person.id)
    .map((edge) => personById.get(edge.childId))
    .filter((p): p is PersonDto => Boolean(p))
    .filter((p) => !resolveAttachedSpouseAnchorId(graphIndex, p.id));

  const hasChildren = childPersons.length > 0;
  const isExpanded = expandedIds.has(person.id);

  return (
    <div>
      <div
        className="group flex items-center gap-1.5 py-1.5 pr-2 rounded-md hover:bg-[var(--surface-hover)] transition-colors"
        style={{ paddingLeft: `${8 + depth * 16}px` }}
      >
        <button
          type="button"
          onClick={() => hasChildren && onToggleExpand(person.id)}
          aria-label={isExpanded ? '收起子代' : '展开子代'}
          className={`w-4 h-4 flex items-center justify-center shrink-0 rounded text-muted-foreground ${
            hasChildren
              ? 'hover:text-foreground cursor-pointer'
              : 'opacity-0 pointer-events-none'
          }`}
        >
          {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </button>

        <span className="truncate text-[13px] text-foreground flex-1 min-w-0">
          {person.displayName}
        </span>

        <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
          [{generation}世]
        </span>

        <button
          type="button"
          onClick={() => onPick(person, generation)}
          className="ml-1 h-6 px-2 rounded text-[11px] font-medium text-primary bg-primary/10 hover:bg-primary hover:text-primary-foreground transition-colors cursor-pointer shrink-0 inline-flex items-center gap-0.5"
        >
          <Plus size={11} />
          <span>{actionLabel}</span>
        </button>
      </div>

      {hasChildren && isExpanded && (
        <div>
          {childPersons.map((child) => (
            <MemberTreeRow
              key={child.id}
              person={child}
              depth={depth + 1}
              graphIndex={graphIndex}
              personById={personById}
              expandedIds={expandedIds}
              onToggleExpand={onToggleExpand}
              actionLabel={actionLabel}
              onPick={onPick}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export const BookAssetPickerPanel: React.FC<BookAssetPickerPanelProps> = ({
  projectId,
  book,
  activeSection,
  activeSectionLabel,
  activeTab,
  onTabChange,
  selectionMode,
  onCancelSelectionMode,
  lineageTree,
  personsByChart,
  graphIndexByChart,
  articleTree,
  articlesByKey,
  onPickLineageMember,
  onPickArticle,
  onPickArticleFolder,
}) => {
  const chartOptions = useMemo(() => collectCharts(lineageTree), [lineageTree]);
  const [selectedChartId, setSelectedChartId] = useState<string>('');
  const [generationFilter, setGenerationFilter] = useState<string>('all');
  const [memberKeyword, setMemberKeyword] = useState('');
  const [articleKeyword, setArticleKeyword] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [collapsedArticleFolders, setCollapsedArticleFolders] = useState<
    Record<string, boolean>
  >({});

  const effectiveChartId = useMemo(() => {
    if (selectedChartId && chartOptions.some((c) => c.id === selectedChartId)) {
      return selectedChartId;
    }
    return chartOptions[0]?.id ?? '';
  }, [selectedChartId, chartOptions]);

  const activeChart = useMemo(
    () => chartOptions.find((c) => c.id === effectiveChartId) ?? null,
    [chartOptions, effectiveChartId],
  );

  const chartKey = `${projectId}::${effectiveChartId}`;
  const chartPersons = useMemo(
    () => personsByChart[chartKey] ?? personsByChart[effectiveChartId] ?? [],
    [personsByChart, chartKey, effectiveChartId],
  );
  const chartGraphIndex =
    graphIndexByChart[chartKey] ?? graphIndexByChart[effectiveChartId];

  const mainPersons = useMemo(() => {
    if (!chartGraphIndex) return chartPersons;
    return chartPersons.filter(
      (p) => !resolveAttachedSpouseAnchorId(chartGraphIndex, p.id),
    );
  }, [chartPersons, chartGraphIndex]);

  const personById = useMemo(
    () => new Map(chartPersons.map((p) => [p.id, p])),
    [chartPersons],
  );

  const rootPersons = useMemo(() => {
    if (!chartGraphIndex) return mainPersons;
    const roots = mainPersons.filter(
      (p) => getParents(chartGraphIndex, p.id).length === 0,
    );
    return roots.length > 0 ? roots : mainPersons.slice(0, 1);
  }, [mainPersons, chartGraphIndex]);

  // 默认展开当前谱系根节点，方便一眼看到前两代
  useEffect(() => {
    if (rootPersons.length === 0) return;
    setExpandedIds(new Set(rootPersons.map((p) => p.id)));
  }, [effectiveChartId, rootPersons]);

  const generationOptions = useMemo(() => {
    if (!chartGraphIndex || mainPersons.length === 0) {
      return [{ value: 'all', label: '全部世代' }];
    }
    const gens = new Set<number>();
    for (const p of mainPersons) {
      gens.add(getPersonGeneration(p.id, chartGraphIndex));
    }
    const sorted = Array.from(gens).sort((a, b) => a - b);
    return [
      { value: 'all', label: '全部世代' },
      ...sorted.map((g) => ({ value: String(g), label: `第 ${g} 世` })),
    ];
  }, [mainPersons, chartGraphIndex]);

  const isFilteredListMode =
    generationFilter !== 'all' || memberKeyword.trim().length > 0;

  const filteredMembers = useMemo(() => {
    if (!chartGraphIndex) return [];
    const kw = memberKeyword.trim().toLowerCase();
    const targetGen =
      generationFilter === 'all' ? null : Number(generationFilter);
    return mainPersons
      .filter((p) => {
        if (targetGen !== null && getPersonGeneration(p.id, chartGraphIndex) !== targetGen) {
          return false;
        }
        if (kw && !p.displayName.toLowerCase().includes(kw)) {
          return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          getPersonGeneration(a.id, chartGraphIndex) -
          getPersonGeneration(b.id, chartGraphIndex),
      );
  }, [mainPersons, chartGraphIndex, memberKeyword, generationFilter]);

  const referencedArticleIds = useMemo(() => {
    const ids = new Set<string>();
    const codes: CatalogSectionCode[] = ['preface', 'body', 'lineage', 'appendix'];
    for (const code of codes) {
      for (const node of book.sections[code].items) {
        if (node.nodeType === 'article') {
          ids.add(node.sourceArticleId);
        } else if (node.nodeType === 'chapter') {
          for (const child of node.children) {
            if (child.nodeType === 'article') ids.add(child.sourceArticleId);
          }
        }
      }
    }
    return ids;
  }, [book.sections]);

  const projectArticles = useMemo(() => {
    const prefix = `${projectId}::`;
    const list: ArticleDocument[] = [];
    for (const [key, doc] of Object.entries(articlesByKey)) {
      if (key.startsWith(prefix) || !key.includes('::')) {
        list.push(doc);
      }
    }
    const kw = articleKeyword.trim().toLowerCase();
    return list
      .filter((doc) => !kw || doc.title.toLowerCase().includes(kw))
      .sort((a, b) => a.title.localeCompare(b.title, 'zh-CN'));
  }, [articlesByKey, projectId, articleKeyword]);

  const resolveArticleDoc = useMemo(() => {
    const prefix = `${projectId}::`;
    return (articleId: string): ArticleDocument | undefined =>
      articlesByKey[`${prefix}${articleId}`] ?? articlesByKey[articleId];
  }, [articlesByKey, projectId]);

  const effectiveArticleTree = useMemo(() => {
    if (articleTree && articleTree.length > 0) {
      return filterArticleTree(articleTree, articleKeyword, resolveArticleDoc);
    }
    return projectArticles.map<TreeItem>((doc) => ({
      id: doc.id,
      type: 'article',
      children: [],
      data: { name: doc.title },
    }));
  }, [articleTree, articleKeyword, resolveArticleDoc, projectArticles]);

  const toggleArticleFolder = (folderId: string) => {
    setCollapsedArticleFolders((prev) => ({
      ...prev,
      [folderId]: !prev[folderId],
    }));
  };

  const toggleExpand = (personId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(personId)) {
        next.delete(personId);
      } else {
        next.add(personId);
      }
      return next;
    });
  };

  const memberActionLabel =
    selectionMode?.kind === 'replace_lineage_start' ||
    selectionMode?.kind === 'replace_lineage_end'
      ? '选定'
      : '加入';

  const articleActionLabel =
    selectionMode?.kind === 'replace_article' ? '替换' : '加入';

  return (
    <aside
      aria-label="谱书素材池"
      className="w-[320px] shrink-0 border-l border-border bg-card flex flex-col min-h-0 select-none"
    >
      {/* 双 Tab 头部：谱系分支 | 谱文 */}
      <div className="flex border-b border-border shrink-0">
        <button
          type="button"
          onClick={() => onTabChange('lineage')}
          aria-pressed={activeTab === 'lineage'}
          className={`flex-1 py-2.5 text-[13px] font-medium border-b-2 transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 ${
            activeTab === 'lineage'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <GitFork size={14} />
          <span>谱系分支</span>
        </button>
        <button
          type="button"
          onClick={() => onTabChange('article')}
          aria-pressed={activeTab === 'article'}
          className={`flex-1 py-2.5 text-[13px] font-medium border-b-2 transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 ${
            activeTab === 'article'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <FileText size={14} />
          <span>谱文</span>
        </button>
      </div>

      {/* 目标提示条 */}
      {selectionMode ? (
        <div className="px-3 py-2 bg-primary/10 border-b border-primary/20 flex items-center justify-between gap-2 text-[12px] shrink-0">
          <span className="text-primary font-medium truncate">
            {selectionMode.label}
          </span>
          <button
            type="button"
            onClick={onCancelSelectionMode}
            className="text-muted-foreground hover:text-foreground cursor-pointer shrink-0 inline-flex items-center gap-0.5"
          >
            <X size={12} />
            <span>取消</span>
          </button>
        </div>
      ) : (
        <div className="px-3 py-2 bg-[var(--surface-subtle)] border-b border-border/70 flex items-center justify-between text-[12px] text-muted-foreground shrink-0">
          <span>
            点击加入至：
            <strong className="font-medium text-foreground ml-0.5">
              {activeTab === 'lineage' && activeSection !== 'lineage'
                ? '谱系目录'
                : activeSectionLabel}
            </strong>
          </span>
        </div>
      )}

      {/* Tab 1：谱系分支树 */}
      {activeTab === 'lineage' ? (
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="p-3 space-y-2 border-b border-border/70 shrink-0">
            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-7">
                <FormSelect
                  size="sm"
                  value={effectiveChartId}
                  onValueChange={(val) => {
                    setSelectedChartId(val);
                    setGenerationFilter('all');
                  }}
                  className="w-full bg-background"
                  options={
                    chartOptions.length > 0
                      ? chartOptions.map((c) => ({ value: c.id, label: c.name }))
                      : [{ value: '', label: '暂无谱系' }]
                  }
                />
              </div>
              <div className="col-span-5">
                <FormSelect
                  size="sm"
                  value={generationFilter}
                  onValueChange={setGenerationFilter}
                  className="w-full bg-background"
                  options={generationOptions}
                />
              </div>
            </div>

            <div className="relative">
              <Search
                size={13}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <input
                type="text"
                value={memberKeyword}
                onChange={(e) => setMemberKeyword(e.target.value)}
                placeholder="搜索族人姓名"
                aria-label="搜索族人姓名"
                className="w-full h-8 pl-7 pr-7 rounded-md border border-border bg-background text-[12px] text-foreground placeholder:text-muted-foreground/75 focus:outline-none focus:border-primary/60 focus:ring-2 focus:ring-primary/15 transition-colors"
              />
              {memberKeyword && (
                <button
                  type="button"
                  onClick={() => setMemberKeyword('')}
                  aria-label="清空族人搜索"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-0.5">
            {!activeChart || !chartGraphIndex || mainPersons.length === 0 ? (
              <div className="py-12 text-center text-[12px] text-muted-foreground">
                当前谱系暂无可选族人
              </div>
            ) : isFilteredListMode ? (
              filteredMembers.length === 0 ? (
                <div className="py-10 text-center text-[12px] text-muted-foreground">
                  未找到匹配的族人
                </div>
              ) : (
                filteredMembers.map((person) => {
                  const gen = getPersonGeneration(person.id, chartGraphIndex);
                  return (
                    <div
                      key={person.id}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--surface-hover)] transition-colors"
                    >
                      <span className="truncate text-[13px] text-foreground flex-1 min-w-0">
                        {person.displayName}
                      </span>
                      <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                        [{gen}世]
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onPickLineageMember({
                            chartId: activeChart.id,
                            chartName: activeChart.name,
                            person,
                            generation: gen,
                          })
                        }
                        className="h-6 px-2 rounded text-[11px] font-medium text-primary bg-primary/10 hover:bg-primary hover:text-primary-foreground transition-colors cursor-pointer shrink-0 inline-flex items-center gap-0.5"
                      >
                        <Plus size={11} />
                        <span>{memberActionLabel}</span>
                      </button>
                    </div>
                  );
                })
              )
            ) : (
              rootPersons.map((root) => (
                <MemberTreeRow
                  key={root.id}
                  person={root}
                  depth={0}
                  graphIndex={chartGraphIndex}
                  personById={personById}
                  expandedIds={expandedIds}
                  onToggleExpand={toggleExpand}
                  actionLabel={memberActionLabel}
                  onPick={(person, generation) =>
                    onPickLineageMember({
                      chartId: activeChart.id,
                      chartName: activeChart.name,
                      person,
                      generation,
                    })
                  }
                />
              ))
            )}
          </div>
        </div>
      ) : (
        /* Tab 2：谱文（含文件夹树） */
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="p-3 border-b border-border/70 shrink-0">
            <div className="relative">
              <Search
                size={13}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <input
                type="text"
                value={articleKeyword}
                onChange={(e) => setArticleKeyword(e.target.value)}
                placeholder="搜索谱文或文件夹"
                aria-label="搜索谱文或文件夹"
                className="w-full h-8 pl-7 pr-7 rounded-md border border-border bg-background text-[12px] text-foreground placeholder:text-muted-foreground/75 focus:outline-none focus:border-primary/60 focus:ring-2 focus:ring-primary/15 transition-colors"
              />
              {articleKeyword && (
                <button
                  type="button"
                  onClick={() => setArticleKeyword('')}
                  aria-label="清空谱文搜索"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1">
            {effectiveArticleTree.length === 0 ? (
              <div className="py-12 text-center text-[12px] text-muted-foreground">
                {articleKeyword.trim()
                  ? '未找到匹配的谱文或文件夹'
                  : '当前家族暂无谱文，可先前往「谱文」模块撰写'}
              </div>
            ) : (
              (() => {
                const renderArticleTreeNodes = (
                  items: TreeItem[],
                  depth = 0,
                ): React.ReactNode =>
                  items.map((item) => {
                    const id = String(item.id);
                    if (item.type === 'folder') {
                      const folderName = String(item.data?.name ?? '未命名文件夹');
                      const isSearching = articleKeyword.trim().length > 0;
                      const isCollapsed = !isSearching && Boolean(collapsedArticleFolders[id]);
                      const folderArticles = collectFolderArticles(
                        item.children,
                        resolveArticleDoc,
                      );
                      const canAddFolder =
                        selectionMode?.kind !== 'replace_article' &&
                        Boolean(onPickArticleFolder);

                      return (
                        <div key={`folder-${id}`} className="space-y-0.5">
                          <div
                            className="flex items-center gap-1.5 py-1.5 pr-2 rounded-md border border-transparent hover:border-border/70 hover:bg-[var(--surface-hover)] transition-colors"
                            style={{ paddingLeft: `${8 + depth * 14}px` }}
                          >
                            <button
                              type="button"
                              onClick={() => toggleArticleFolder(id)}
                              aria-label={isCollapsed ? '展开文件夹' : '收起文件夹'}
                              className="w-4 h-4 flex items-center justify-center shrink-0 rounded text-muted-foreground hover:text-foreground cursor-pointer"
                            >
                              {isCollapsed ? (
                                <ChevronRight size={13} />
                              ) : (
                                <ChevronDown size={13} />
                              )}
                            </button>
                            {isCollapsed ? (
                              <Folder
                                size={14}
                                className="text-amber-600/80 dark:text-amber-400/80 shrink-0"
                              />
                            ) : (
                              <FolderOpen
                                size={14}
                                className="text-amber-600/80 dark:text-amber-400/80 shrink-0"
                              />
                            )}
                            <button
                              type="button"
                              onClick={() => toggleArticleFolder(id)}
                              className="flex-1 min-w-0 text-left cursor-pointer"
                            >
                              <div
                                className="text-[12.5px] font-medium text-foreground truncate"
                                title={folderName}
                              >
                                {folderName}
                              </div>
                            </button>
                            <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                              {folderArticles.length} 篇
                            </span>
                            {canAddFolder && (
                              <button
                                type="button"
                                onClick={() =>
                                  onPickArticleFolder?.({
                                    folderId: id,
                                    folderName,
                                    articles: folderArticles,
                                  })
                                }
                                title="作为编章加入当前分节，并带入夹内全部谱文"
                                className="h-6 px-2 rounded text-[11px] font-medium text-primary bg-primary/10 hover:bg-primary hover:text-primary-foreground transition-colors cursor-pointer shrink-0 inline-flex items-center gap-0.5"
                              >
                                <Plus size={11} />
                                <span>整夹</span>
                              </button>
                            )}
                          </div>
                          {!isCollapsed && (
                            <div className="space-y-0.5">
                              {item.children && item.children.length > 0 ? (
                                renderArticleTreeNodes(item.children, depth + 1)
                              ) : (
                                <div
                                  className="py-1 text-[11px] text-muted-foreground/75"
                                  style={{ paddingLeft: `${28 + depth * 14}px` }}
                                >
                                  空文件夹
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    }

                    const doc = resolveArticleDoc(id);
                    const title = doc?.title ?? String(item.data?.name ?? '未命名谱文');
                    const wordCount = doc?.wordCount ?? 0;
                    const isReferenced = referencedArticleIds.has(id);

                    return (
                      <div
                        key={`art-${id}`}
                        className="flex items-center gap-2 py-1.5 pr-2 rounded-md border border-transparent hover:border-border/80 hover:bg-[var(--surface-hover)] transition-colors"
                        style={{ paddingLeft: `${10 + depth * 14}px` }}
                      >
                        <FileText
                          size={14}
                          className="text-muted-foreground shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <div
                            className="text-[13px] text-foreground truncate"
                            title={title}
                          >
                            {title}
                          </div>
                          <div className="text-[11px] text-muted-foreground flex items-center gap-2 tabular-nums">
                            <span>{wordCount} 字</span>
                            {isReferenced && (
                              <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                                <Check size={10} /> 已入册
                              </span>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onPickArticle({
                              sourceArticleId: id,
                              sourceTitle: title,
                            })
                          }
                          className="h-6 px-2 rounded text-[11px] font-medium text-primary bg-primary/10 hover:bg-primary hover:text-primary-foreground transition-colors cursor-pointer shrink-0 inline-flex items-center gap-0.5"
                        >
                          <Plus size={11} />
                          <span>{articleActionLabel}</span>
                        </button>
                      </div>
                    );
                  });

                return renderArticleTreeNodes(effectiveArticleTree, 0);
              })()
            )}
          </div>
        </div>
      )}
    </aside>
  );
};
