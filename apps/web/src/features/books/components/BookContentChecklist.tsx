import React, { useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  ChevronDown,
  ChevronRight,
  FilePlus,
  FileText,
  GitFork,
  Plus,
  RefreshCw,
  Settings2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import type { TreeItem } from '../../../components/common/Tree/types';
import type { ArticleDocument } from '../../articles/types';
import ConfirmDialog from '../../dashboard/components/ConfirmDialog';
import type { PersonDto } from '../../lineage/api';
import type { LineageGraphIndex } from '../../lineage/domain/lineageGraphIndex';
import type { BookArticleAuditIssue } from '../domain/bookArticleAudit';
import { countFamilyBookableAssets } from '../domain/bookAutoAssemble';
import {
  getCatalogVolumes,
  SECTION_META,
  type BookCatalogCommand,
} from '../domain/bookCatalog';
import type {
  BookRecord,
  CatalogLeafNode,
  CatalogLineageNode,
  CatalogNode,
  CatalogSectionCode,
  CatalogVolume,
  CompiledPage,
} from '../types';
import { AddArticleModal } from './AddArticleModal';
import { AddLineageModal } from './AddLineageModal';
import { LineageSettingsModal } from './LineageSettingsModal';

export interface BookContentChecklistProps {
  projectId: string;
  book: BookRecord;
  auditIssues?: BookArticleAuditIssue[];
  compiledPages?: CompiledPage[];
  pageRanges: Record<string, { start: number; end: number }>;
  physicalPageRanges?: Record<string, { start: number; end: number }>;
  activePreviewPages?: number[];
  lineageTree: TreeItem[];
  personsByChart: Record<string, PersonDto[]>;
  graphIndexByChart: Record<string, LineageGraphIndex>;
  articleTree: TreeItem[];
  articlesByKey: Record<string, ArticleDocument>;
  dispatchCatalogCommand: (
    bookId: string,
    command: BookCatalogCommand,
  ) => { blockedReason?: string };
  onSyncAllFamilyContent: () => void;
  onJumpToPage: (pageNo: number) => void;
}

function getLeafTitle(node: CatalogLeafNode): string {
  if (node.nodeType === 'article') {
    return node.displayTitle || node.sourceTitle || '未命名谱文';
  }
  if (node.nodeType === 'lineage') {
    return node.totalTitle || node.eyebrowTitle || node.chartName || '未命名谱系';
  }
  return node.displayTitle || '系统页';
}

function formatPageRange(range?: { start: number; end: number }): string {
  if (!range) return '';
  return range.start === range.end
    ? `P.${range.start}`
    : `P.${range.start}-${range.end}`;
}

/**
 * 极简谱书内容清单（ADR-0173）：
 * - 替代原「目录工作台 + 右侧常驻素材池」双栏盲排；
 * - 一键同步全族谱系与谱文，点击任意条目联动右侧翻书预览跳页；
 * - 保留添加、上下排序、世系范围高级设置与移出能力。
 */
export const BookContentChecklist: React.FC<BookContentChecklistProps> = ({
  projectId,
  book,
  auditIssues = [],
  compiledPages = [],
  pageRanges,
  physicalPageRanges,
  activePreviewPages = [],
  lineageTree,
  personsByChart,
  graphIndexByChart,
  articleTree,
  articlesByKey,
  dispatchCatalogCommand,
  onSyncAllFamilyContent,
  onJumpToPage,
}) => {
  const volumes = useMemo(
    () => getCatalogVolumes(book.sections),
    [book.sections],
  );
  const familyCounts = useMemo(
    () => countFamilyBookableAssets({ articleTree, lineageTree }),
    [articleTree, lineageTree],
  );
  const issueByArticleId = useMemo(
    () => new Map(auditIssues.map((i) => [i.sourceArticleId, i])),
    [auditIssues],
  );

  const [collapsedSections, setCollapsedSections] = useState<
    Record<string, boolean>
  >({});
  const [articleModalTarget, setArticleModalTarget] =
    useState<CatalogVolume | null>(null);
  const [lineageModalTarget, setLineageModalTarget] =
    useState<CatalogVolume | null>(null);
  const [settingsNode, setSettingsNode] = useState<CatalogLineageNode | null>(
    null,
  );
  const [pendingDelete, setPendingDelete] = useState<{
    id: string;
    title: string;
  } | null>(null);

  const activePageSet = useMemo(
    () => new Set(activePreviewPages),
    [activePreviewPages],
  );

  const { frontBindingItems, backBindingItems } = useMemo(() => {
    const frontLabels: Partial<Record<CompiledPage['type'], string>> = {
      cover: '封一（封面）',
      cover_inside: '封二（封面内页）',
      title_page: '扉页（正面）',
      copyright: '扉页反面（牌记）',
    };
    const backLabels: Partial<Record<CompiledPage['type'], string>> = {
      back_cover_inside: '封三（封底内页）',
      back_cover: '封四（封底）',
    };
    const front: Array<{ key: string; label: string; physicalPage: number }> = [];
    const back: Array<{ key: string; label: string; physicalPage: number }> = [];
    compiledPages.forEach((page, idx) => {
      const physicalPage = idx + 1;
      const frontLabel = frontLabels[page.type];
      if (frontLabel) {
        front.push({
          key: `${page.type}-${physicalPage}`,
          label: frontLabel,
          physicalPage,
        });
      }
      const backLabel = backLabels[page.type];
      if (backLabel) {
        back.push({
          key: `${page.type}-${physicalPage}`,
          label: backLabel,
          physicalPage,
        });
      }
    });
    return { frontBindingItems: front, backBindingItems: back };
  }, [compiledPages]);

  const totalItems = useMemo(
    () =>
      volumes.reduce(
        (sum, v) =>
          sum +
          v.items.reduce(
            (s, n) => s + (n.nodeType === 'chapter' ? n.children.length : 1),
            0,
          ),
        0,
      ),
    [volumes],
  );

  const runCommand = (command: BookCatalogCommand) => {
    const res = dispatchCatalogCommand(book.id, command);
    if (res?.blockedReason) {
      toast.warning(res.blockedReason);
    }
  };

  const toggleSection = (id: string) => {
    setCollapsedSections((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const defaultBodyVolume =
    volumes.find((v) => v.id === 'body') ?? volumes[0] ?? null;
  const defaultLineageVolume =
    volumes.find((v) => v.id === 'lineage') ?? volumes[0] ?? null;

  const renderLeafRow = (
    _volumeId: string,
    node: CatalogLeafNode,
    index: number,
    total: number,
    _parentChapterId?: string,
  ) => {
    const title = getLeafTitle(node);
    const displayRange = pageRanges[node.id];
    const jumpRange = physicalPageRanges?.[node.id] ?? displayRange;
    const pageLabel = formatPageRange(displayRange);
    const isActivePage =
      Boolean(jumpRange) &&
      activePreviewPages.some(
        (pNo) => pNo >= jumpRange.start && pNo <= jumpRange.end,
      );
    const articleIssue =
      node.nodeType === 'article'
        ? issueByArticleId.get(node.sourceArticleId)
        : undefined;

    return (
      <div
        key={node.id}
        data-testid={`book-checklist-item-${node.id}`}
        className={`group flex items-center gap-2 rounded-lg border px-2.5 py-2 transition-colors ${
          isActivePage
            ? 'border-primary/40 bg-primary/5'
            : 'border-transparent hover:border-border/80 hover:bg-muted/45'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            if (jumpRange) onJumpToPage(jumpRange.start);
          }}
          disabled={!jumpRange}
          title={
            jumpRange
              ? `点击跳转到第 ${displayRange?.start ?? jumpRange.start} 页预览`
              : title
          }
          className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
        >
          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-background border border-border/70 text-primary">
            {node.nodeType === 'lineage' ? (
              <GitFork size={13} />
            ) : node.nodeType === 'system' ? (
              <Sparkles size={13} />
            ) : (
              <FileText size={13} />
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-medium text-foreground">
              {title}
            </span>
            {articleIssue && (
              <span className="block truncate text-[12px] text-amber-700 dark:text-amber-300">
                原谱文已删除，请移除或重新关联
              </span>
            )}
          </span>
          {pageLabel && (
            <span className="shrink-0 rounded bg-muted/80 px-1.5 py-0.5 text-[12px] font-mono tabular-nums text-muted-foreground">
              {pageLabel}
            </span>
          )}
        </button>

        {/* 悬停/聚焦显示的轻量操作 */}
        <div className="flex items-center gap-0.5 shrink-0 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
          <button
            type="button"
            disabled={index === 0}
            aria-label="上移"
            title="上移"
            onClick={() =>
              runCommand({
                type: 'move_node',
                nodeId: node.id,
                direction: 'up',
              })
            }
            className="h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:bg-background hover:text-foreground disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowUp size={12} />
          </button>
          <button
            type="button"
            disabled={index === total - 1}
            aria-label="下移"
            title="下移"
            onClick={() =>
              runCommand({
                type: 'move_node',
                nodeId: node.id,
                direction: 'down',
              })
            }
            className="h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:bg-background hover:text-foreground disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowDown size={12} />
          </button>
          {node.nodeType === 'lineage' && (
            <button
              type="button"
              aria-label="世系范围设置"
              title="世系范围设置"
              onClick={() => setSettingsNode(node)}
              className="h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:bg-background hover:text-foreground cursor-pointer"
            >
              <Settings2 size={12} />
            </button>
          )}
          <button
            type="button"
            aria-label={`移出「${title}」`}
            title="从本谱书移出（不影响原内容）"
            onClick={() => setPendingDelete({ id: node.id, title })}
            className="h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer"
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>
    );
  };

  return (
    <aside
      data-testid="book-content-checklist"
      className="flex flex-col h-full min-h-0 bg-background border-r border-border/80"
    >
      {/* 清单顶栏：标题 + 一键同步 + 快速添加 */}
      <div className="px-3.5 py-2.5 border-b border-border/70 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[13px] font-semibold text-foreground truncate">
            谱书内容
          </span>
          <span className="rounded-full bg-muted px-1.5 py-0.5 text-[12px] font-medium text-muted-foreground tabular-nums">
            {totalItems}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="book-sync-all-content-btn"
            onClick={onSyncAllFamilyContent}
            title="把家族里新增的谱文与谱系自动收入目录"
            className="h-7 px-2 text-[12px] gap-1"
          >
            <RefreshCw size={12} />
            <span>同步全族</span>
          </Button>
          {defaultBodyVolume && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="book-quick-add-article-btn"
              onClick={() => setArticleModalTarget(defaultBodyVolume)}
              title="添加谱文到目录"
              className="h-7 px-2 text-[12px] gap-1 text-muted-foreground hover:text-foreground"
            >
              <FilePlus size={12} />
              <span>谱文</span>
            </Button>
          )}
          {defaultLineageVolume && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="book-quick-add-lineage-btn"
              onClick={() => setLineageModalTarget(defaultLineageVolume)}
              title="添加谱系到目录"
              className="h-7 px-2 text-[12px] gap-1 text-muted-foreground hover:text-foreground"
            >
              <GitFork size={12} />
              <span>谱系</span>
            </Button>
          )}
        </div>
      </div>

      {/* 主体：空状态引导 或 四段极简清单 */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-3">
        {/* 固定装帧页：封一、封二、扉页正面、扉页反面（牌记）（ADR-0176） */}
        {frontBindingItems.length > 0 && (
          <section
            data-testid="book-checklist-front-matter"
            className="rounded-xl border border-border/70 bg-card/60 overflow-hidden"
          >
            <div className="px-2.5 py-2 flex items-center justify-between gap-2 bg-[var(--surface-subtle)]/60">
              <button
                type="button"
                onClick={() => toggleSection('__front_matter__')}
                className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer"
              >
                {collapsedSections.__front_matter__ ? (
                  <ChevronRight
                    size={14}
                    className="text-muted-foreground shrink-0"
                  />
                ) : (
                  <ChevronDown
                    size={14}
                    className="text-muted-foreground shrink-0"
                  />
                )}
                <span className="text-[12px] font-semibold text-foreground">
                  封面与扉页
                </span>
                <span className="text-[12px] text-muted-foreground tabular-nums">
                  ({frontBindingItems.length})
                </span>
              </button>
              <Link
                to="/projects/$projectId/books/$bookId/settings"
                params={{ projectId, bookId: book.id }}
                className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[12px] font-medium text-primary hover:bg-primary/10 transition-colors shrink-0"
              >
                <span>改样式</span>
              </Link>
            </div>
            {!collapsedSections.__front_matter__ && (
              <div className="p-1.5 space-y-0.5">
                {frontBindingItems.map((item) => {
                  const isActive = activePageSet.has(item.physicalPage);
                  return (
                    <button
                      key={item.key}
                      type="button"
                      data-testid={`book-checklist-binding-${item.key}`}
                      onClick={() => onJumpToPage(item.physicalPage)}
                      className={`w-full flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                        isActive
                          ? 'border-primary/40 bg-primary/5'
                          : 'border-transparent hover:border-border/80 hover:bg-muted/45'
                      }`}
                    >
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-background border border-border/70 text-primary">
                        <BookOpen size={13} />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">
                        {item.label}
                      </span>
                      <span className="shrink-0 rounded bg-muted/80 px-1.5 py-0.5 text-[12px] font-mono tabular-nums text-muted-foreground">
                        第{item.physicalPage}页
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {totalItems === 0 ? (
          <div
            data-testid="book-checklist-empty-guide"
            className="rounded-xl border border-dashed border-border bg-[var(--surface-subtle)]/70 p-4 text-center space-y-3 my-4"
          >
            <div className="w-10 h-10 mx-auto rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <BookOpen size={18} />
            </div>
            {familyCounts.totalCount > 0 ? (
              <>
                <div className="space-y-1">
                  <p className="text-[14px] font-semibold text-foreground">
                    一键装入全族内容
                  </p>
                  <p className="text-[12px] text-muted-foreground leading-relaxed">
                    检测到家族已有 {familyCounts.articleCount} 篇谱文、
                    {familyCounts.chartCount} 个谱系，点一下立刻排成完整谱书。
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  data-testid="book-empty-auto-assemble-btn"
                  onClick={onSyncAllFamilyContent}
                  className="yp-touch-target gap-1.5"
                >
                  <Sparkles size={14} />
                  <span>一键自动成书</span>
                </Button>
              </>
            ) : (
              <>
                <div className="space-y-1">
                  <p className="text-[14px] font-semibold text-foreground">
                    先录入族人或谱文，再自动成书
                  </p>
                  <p className="text-[12px] text-muted-foreground leading-relaxed">
                    当前家族还没有录入谱系和谱文。录好后回到这里，点一下就能生成精美家谱。
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <Link
                    to="/projects/$projectId/lineage"
                    params={{ projectId }}
                    className="yp-touch-target inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-[12px] font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
                  >
                    <GitFork size={13} />
                    <span>去录入谱系</span>
                  </Link>
                  <Link
                    to="/projects/$projectId/articles"
                    params={{ projectId }}
                    className="yp-touch-target inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-[12px] font-medium text-foreground hover:bg-accent transition-colors"
                  >
                    <FilePlus size={13} />
                    <span>去写第一篇谱文</span>
                  </Link>
                </div>
              </>
            )}
          </div>
        ) : (
          volumes.map((volume) => {
            const isCollapsed = Boolean(collapsedSections[volume.id]);
            const isLineageSection = volume.id === 'lineage';
            const sectionLabel =
              SECTION_META[volume.id as CatalogSectionCode]?.title ??
              volume.title;
            const itemCount = volume.items.reduce(
              (s, n) => s + (n.nodeType === 'chapter' ? n.children.length : 1),
              0,
            );

            return (
              <section
                key={volume.id}
                data-testid={`book-checklist-section-${volume.id}`}
                className="rounded-xl border border-border/70 bg-card/60 overflow-hidden"
              >
                <div className="px-2.5 py-2 flex items-center justify-between gap-2 bg-[var(--surface-subtle)]/60">
                  <button
                    type="button"
                    onClick={() => toggleSection(volume.id)}
                    className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer"
                  >
                    {isCollapsed ? (
                      <ChevronRight
                        size={14}
                        className="text-muted-foreground shrink-0"
                      />
                    ) : (
                      <ChevronDown
                        size={14}
                        className="text-muted-foreground shrink-0"
                      />
                    )}
                    <span className="text-[12px] font-semibold text-foreground">
                      {sectionLabel}
                    </span>
                    <span className="text-[12px] text-muted-foreground tabular-nums">
                      ({itemCount})
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      isLineageSection
                        ? setLineageModalTarget(volume)
                        : setArticleModalTarget(volume)
                    }
                    title={`向「${sectionLabel}」添加${isLineageSection ? '谱系' : '谱文'}`}
                    className="h-6 px-1.5 rounded text-[12px] text-muted-foreground hover:bg-background hover:text-foreground inline-flex items-center gap-0.5 cursor-pointer transition-colors"
                  >
                    <Plus size={12} />
                    <span>添加</span>
                  </button>
                </div>

                {!isCollapsed && (
                  <div className="p-1.5 space-y-0.5">
                    {volume.items.length === 0 ? (
                      <p className="px-2 py-2 text-[12px] text-muted-foreground/75">
                        暂无内容，点击右上角「添加」收录
                      </p>
                    ) : (
                      volume.items.map((node: CatalogNode, idx: number) => {
                        if (node.nodeType === 'chapter') {
                          return (
                            <div
                              key={node.id}
                              className="rounded-lg bg-muted/25 p-1.5 space-y-0.5"
                            >
                              <div className="px-2 py-1 text-[12px] font-medium text-muted-foreground">
                                {node.title}
                              </div>
                              {node.children.map((child, childIdx) =>
                                renderLeafRow(
                                  volume.id,
                                  child,
                                  childIdx,
                                  node.children.length,
                                  node.id,
                                ),
                              )}
                            </div>
                          );
                        }
                        return renderLeafRow(
                          volume.id,
                          node,
                          idx,
                          volume.items.length,
                        );
                      })
                    )}
                  </div>
                )}
              </section>
            );
          })
        )}

        {/* 固定装帧页：封三、封四（ADR-0176） */}
        {backBindingItems.length > 0 && (
          <section
            data-testid="book-checklist-back-matter"
            className="rounded-xl border border-border/70 bg-card/60 overflow-hidden"
          >
            <div className="px-2.5 py-2 flex items-center justify-between gap-2 bg-[var(--surface-subtle)]/60">
              <button
                type="button"
                onClick={() => toggleSection('__back_matter__')}
                className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer"
              >
                {collapsedSections.__back_matter__ ? (
                  <ChevronRight
                    size={14}
                    className="text-muted-foreground shrink-0"
                  />
                ) : (
                  <ChevronDown
                    size={14}
                    className="text-muted-foreground shrink-0"
                  />
                )}
                <span className="text-[12px] font-semibold text-foreground">
                  封底
                </span>
                <span className="text-[12px] text-muted-foreground tabular-nums">
                  ({backBindingItems.length})
                </span>
              </button>
            </div>
            {!collapsedSections.__back_matter__ && (
              <div className="p-1.5 space-y-0.5">
                {backBindingItems.map((item) => {
                  const isActive = activePageSet.has(item.physicalPage);
                  return (
                    <button
                      key={item.key}
                      type="button"
                      data-testid={`book-checklist-binding-${item.key}`}
                      onClick={() => onJumpToPage(item.physicalPage)}
                      className={`w-full flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                        isActive
                          ? 'border-primary/40 bg-primary/5'
                          : 'border-transparent hover:border-border/80 hover:bg-muted/45'
                      }`}
                    >
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-background border border-border/70 text-primary">
                        <BookOpen size={13} />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">
                        {item.label}
                      </span>
                      <span className="shrink-0 rounded bg-muted/80 px-1.5 py-0.5 text-[12px] font-mono tabular-nums text-muted-foreground">
                        第{item.physicalPage}页
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        <p className="px-1 pt-1 text-[12px] text-muted-foreground/80">
          提示：点击任意条目即可在右侧翻到对应书页，也可按键盘 ← / → 翻页。
        </p>
      </div>

      {/* 添加谱文弹窗 */}
      <AddArticleModal
        open={Boolean(articleModalTarget)}
        projectId={projectId}
        targetSectionTitle={articleModalTarget?.title ?? '正文'}
        book={book}
        articleTree={articleTree}
        articlesByKey={articlesByKey}
        onClose={() => setArticleModalTarget(null)}
        onConfirm={(selectedArticles) => {
          if (!articleModalTarget || selectedArticles.length === 0) return;
          runCommand({
            type: 'add_articles',
            volumeId: articleModalTarget.id,
            articles: selectedArticles,
          });
          setArticleModalTarget(null);
        }}
      />

      {/* 添加谱系弹窗 */}
      <AddLineageModal
        open={Boolean(lineageModalTarget)}
        projectId={projectId}
        lineageTree={lineageTree}
        personsByChart={personsByChart}
        graphIndexByChart={graphIndexByChart}
        onClose={() => setLineageModalTarget(null)}
        onConfirm={(payload) => {
          if (!lineageModalTarget) return;
          runCommand({
            type: 'add_lineage_ref',
            volumeId: lineageModalTarget.id,
            payload,
          });
          setLineageModalTarget(null);
        }}
      />

      {/* 高级：世系起止范围设置弹窗 */}
      <LineageSettingsModal
        open={Boolean(settingsNode)}
        node={settingsNode}
        onClose={() => setSettingsNode(null)}
        onSave={(updates) => {
          if (!settingsNode) return;
          runCommand({
            type: 'update_lineage_ref',
            nodeId: settingsNode.id,
            updates,
          });
          setSettingsNode(null);
        }}
      />

      {/* 移出确认弹窗 */}
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={`移出「${pendingDelete?.title ?? ''}」`}
        description="仅从本谱书目录移出，不会删除原谱文或谱系数据。"
        confirmLabel="确认移出"
        danger
        onConfirm={() => {
          if (pendingDelete) {
            runCommand({ type: 'remove_node', nodeId: pendingDelete.id });
          }
          setPendingDelete(null);
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </aside>
  );
};
