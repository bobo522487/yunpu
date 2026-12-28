import React, { useEffect, useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import {
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  FilePlus,
  FileText,
  GitFork,
  Layers,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  INSPECTOR_INPUT_CLASS,
  InspectorHeaderBar,
  InspectorPropertyRow,
  InspectorSection,
  InspectorSwitchRow,
} from '@/components/ui/inspector-primitives';
import {
  BookInspectorDrillProvider,
  useBookInspectorDrill,
} from './BookInspectorDrillContext';
import type { TreeItem } from '../../../components/common/Tree/types';
import type { ArticleDocument } from '../../articles/types';
import type { PersonDto } from '../../lineage/api';
import { type BookCatalogCommand } from '../domain/bookCatalog';
import {
  resolveBookInspectorState,
  resolveInspectorEscapeAction,
} from '../domain/bookInspectorModel';
import {
  resolveLineageNodeOutputState,
  type BookWorkspaceTarget,
} from '../domain/bookWorkspaceSelection';
import type {
  ArticleLayoutOverride,
  BookLayoutConfig,
  BookRecord,
  CatalogArticleNode,
  CatalogChapterNode,
  CatalogLineageNode,
  CompiledPage,
  FixedBookPageKey,
  FrontMatterFieldTypography,
  LineageSubTableConfig,
} from '../types';
import {
  ARTICLE_FONT_SIZE_DELTA_MAX,
  ARTICLE_FONT_SIZE_DELTA_MIN,
  ARTICLE_FONT_SIZE_DELTA_STEP,
  ARTICLE_LINE_HEIGHT_DELTA_MAX,
  ARTICLE_LINE_HEIGHT_DELTA_MIN,
  ARTICLE_LINE_HEIGHT_DELTA_STEP,
  hasActiveArticleLayoutOverride,
  normalizeArticleLayoutOverride,
} from '../domain/bookArticleLayoutOverride';
import { BookCanvasComponentInspector } from './BookCanvasComponentInspector';
import { BookCanvasPageInspector } from './BookCanvasPageInspector';
import { BookPageCommonPropertySections } from './BookPageCommonPropertySections';
import { BookPageComponentList } from './BookPageComponentList';
import { BookInlineFamilyLayoutInspector } from './BookInlineFamilyLayoutInspector';
import { BookSettingsPage } from './BookSettingsPage';

export interface BookContextualEditPaneProps {
  projectId: string;
  familyName: string;
  hallName: string;
  book: BookRecord;
  books?: readonly BookRecord[];
  layout: BookLayoutConfig;
  compiledPages?: readonly CompiledPage[];
  target: BookWorkspaceTarget;
  articlesByKey: Record<string, ArticleDocument>;
  lineageTree?: readonly TreeItem[];
  personsByChart?: Record<string, PersonDto[]>;
  generationWords?: readonly string[];
  canWrite: boolean;
  canEditFamilyLayout?: boolean;
  dispatchCatalogCommand: (
    bookId: string,
    command: BookCatalogCommand,
  ) => { blockedReason?: string };
  onSelectTarget: (target: BookWorkspaceTarget, physicalPage?: number) => void;
  onRequestAddArticle: (volumeId: string, chapter?: CatalogChapterNode) => void;
  onRequestAddCanvasWidget?: (nodeId: string) => void;
  selectedComponentId?: string | null;
  onSelectComponent?: (componentId: string) => void;
  onClearComponentSelection?: () => void;
  onRemoveFixedPage?: (pageKey: FixedBookPageKey) => void;
  onCommitComponentText?: (componentId: string, nextValue: string) => void;
  onToggleComponentVisibility?: (componentId: string, visible: boolean) => void;
  onUpdateComponentStyle?: (
    componentId: string,
    patch: Partial<FrontMatterFieldTypography> | null,
  ) => void;
}

interface InspectorBottomPaneConfig {
  count: number;
  content: React.ReactNode;
}

const InspectorPaneShell: React.FC<{
  section: string;
  title: string;
  scopeBadge?: string;
  testId?: string;
  hideHeader?: boolean;
  bottomComponentList?: InspectorBottomPaneConfig;
  children: React.ReactNode;
}> = ({
  section,
  title,
  scopeBadge,
  testId,
  hideHeader = false,
  bottomComponentList,
  children,
}) => {
  const drill = useBookInspectorDrill();
  const activeDrill = drill?.activeDrill;
  const [componentListOpen, setComponentListOpen] = useState(true);

  return (
    <div
      data-testid={testId}
      className="flex-1 h-full flex flex-col min-w-0 min-h-0 overflow-hidden bg-white dark:bg-background border-l border-[#E7E7E9] dark:border-border"
    >
      <div
        data-testid="book-inspector-upper-pane"
        className="flex-1 min-h-0 flex flex-col overflow-hidden"
      >
        {(!hideHeader || Boolean(activeDrill)) && (
          <InspectorHeaderBar
            testId="book-contextual-edit-header"
            section={section}
            title={activeDrill ? activeDrill.title : title}
            badge={scopeBadge}
            backLabel={activeDrill ? title : undefined}
            onBack={activeDrill ? drill.closeDrill : undefined}
          />
        )}
        {activeDrill ? (
          <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 pb-16 bg-white dark:bg-background">
            {activeDrill.render(drill.closeDrill)}
          </div>
        ) : (
          children
        )}
      </div>

      {!activeDrill && bottomComponentList && bottomComponentList.count > 0 && (
        <div
          data-testid="book-inspector-component-list-pane"
          className={`shrink-0 border-t border-border/80 bg-white dark:bg-background flex flex-col min-h-0 ${
            componentListOpen ? 'max-h-[42%]' : ''
          }`}
        >
          <button
            type="button"
            aria-expanded={componentListOpen}
            data-testid="book-inspector-component-list-toggle"
            onClick={() => setComponentListOpen((open) => !open)}
            className="shrink-0 h-9 px-3.5 flex items-center justify-between gap-2 bg-[var(--surface-subtle)]/60 hover:bg-[var(--surface-subtle)] border-b border-border/60 text-left transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Layers size={13} className="text-muted-foreground" aria-hidden="true" />
              <span>组件清单</span>
              <span className="rounded-full bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
                {bottomComponentList.count}
              </span>
            </span>
            {componentListOpen ? (
              <ChevronDown size={14} className="text-muted-foreground" aria-hidden="true" />
            ) : (
              <ChevronUp size={14} className="text-muted-foreground" aria-hidden="true" />
            )}
          </button>
          {componentListOpen && bottomComponentList.content}
        </div>
      )}
    </div>
  );
};

const InlineArticleInspectorPanel: React.FC<{
  projectId: string;
  book: BookRecord;
  node: CatalogArticleNode;
  volumeTitle: string;
  chapterTitle?: string;
  articleDoc: ArticleDocument;
  pageRangeLabel: string;
  disabled: boolean;
  onUpdateNode: (updates: {
    displayTitle?: string;
    inToc?: boolean;
    pageBreakBefore?: boolean;
    layoutOverride?: ArticleLayoutOverride | null;
  }) => void;
  onRemoveNode: () => void;
}> = ({
  projectId,
  book,
  node,
  volumeTitle,
  chapterTitle,
  articleDoc,
  pageRangeLabel,
  disabled,
  onUpdateNode,
  onRemoveNode,
}) => {
  const [displayTitle, setDisplayTitle] = useState(
    node.displayTitle || articleDoc.title || node.sourceTitle || '',
  );

  useEffect(() => {
    setDisplayTitle(
      node.displayTitle || articleDoc.title || node.sourceTitle || '',
    );
  }, [node.id, node.displayTitle, articleDoc.title, node.sourceTitle]);

  const wordCount = articleDoc.wordCount ?? 0;

  const commitDisplayTitle = () => {
    const trimmed = displayTitle.trim();
    const fallback = articleDoc.title || node.sourceTitle || '未命名谱文';
    const nextValue = trimmed || fallback;
    setDisplayTitle(nextValue);
    if (nextValue !== node.displayTitle) {
      onUpdateNode({ displayTitle: nextValue });
    }
  };

  return (
    <div
      data-testid="book-context-article-inspector"
      className="flex-1 h-full overflow-y-auto bg-white dark:bg-background"
    >
      <div className="px-4 py-4 pb-16 flex flex-col gap-5">
        {/* 元信息摘要 */}
        <InspectorSection title="谱文摘要">
          <InspectorPropertyRow label="来源谱文">
            <div className="text-[13px] font-medium text-[#1F293A] dark:text-foreground truncate">
              {articleDoc.title}
            </div>
          </InspectorPropertyRow>
          <InspectorPropertyRow label="所属分卷">
            <div className="text-[13px] text-[#374151] dark:text-muted-foreground truncate">
              {chapterTitle ? `${volumeTitle} · ${chapterTitle}` : volumeTitle}
            </div>
          </InspectorPropertyRow>
          <InspectorPropertyRow label="本册页码">
            <div className="text-[12.5px] font-mono text-[#374151] dark:text-muted-foreground tabular-nums">
              {pageRangeLabel}
            </div>
          </InspectorPropertyRow>
          <InspectorPropertyRow label="正文规模">
            <div className="text-[13px] text-[#374151] dark:text-muted-foreground tabular-nums">
              约 {wordCount.toLocaleString('zh-CN')} 字
            </div>
          </InspectorPropertyRow>
        </InspectorSection>

        {/* 统一页面属性：页面 / 布局 / 样式（ADR-0208） */}
        <BookPageCommonPropertySections
          pageId={`article-${node.id}`}
          projectId={projectId}
          disabled={disabled}
          titleValue={displayTitle}
          onChangeTitle={setDisplayTitle}
          onBlurTitle={commitDisplayTitle}
          extraPageRows={
            <>
              <InspectorSwitchRow
                id="book-article-in-toc"
                testId="book-article-in-toc-switch"
                label="收录目录"
                disabled={disabled}
                checked={node.inToc !== false}
                onCheckedChange={(checked) => onUpdateNode({ inToc: checked })}
              />
              <InspectorSwitchRow
                id="book-article-page-break"
                testId="book-article-page-break-switch"
                label="篇前换页"
                disabled={disabled}
                checked={Boolean(node.pageBreakBefore)}
                onCheckedChange={(checked) =>
                  onUpdateNode({ pageBreakBefore: checked })
                }
              />
            </>
          }
          directionValue={
            node.layoutOverride?.direction ??
            (book.layoutConfig.lineageStyle === 'modern_double'
              ? 'horizontal'
              : 'vertical')
          }
          onChangeDirection={(direction) =>
            onUpdateNode({
              layoutOverride:
                normalizeArticleLayoutOverride({
                  ...node.layoutOverride,
                  direction,
                }) ?? null,
            })
          }
          extraLayoutRows={
            <>
              <InspectorSwitchRow
                id="book-article-start-odd"
                testId="book-article-start-odd-switch"
                label="奇数页起排"
                disabled={disabled}
                checked={Boolean(node.layoutOverride?.startOnOddPage)}
                onCheckedChange={(checked) =>
                  onUpdateNode({
                    layoutOverride:
                      normalizeArticleLayoutOverride({
                        ...node.layoutOverride,
                        startOnOddPage: checked,
                      }) ?? null,
                  })
                }
              />

              <InspectorSwitchRow
                id="book-article-end-even"
                testId="book-article-end-even-switch"
                label="偶数面收尾"
                disabled={disabled}
                checked={Boolean(node.layoutOverride?.endWithEvenPage)}
                onCheckedChange={(checked) =>
                  onUpdateNode({
                    layoutOverride:
                      normalizeArticleLayoutOverride({
                        ...node.layoutOverride,
                        endWithEvenPage: checked,
                      }) ?? null,
                  })
                }
              />

              <InspectorPropertyRow label="字号微调">
                <div className="flex items-center justify-between gap-1.5">
                  <button
                    type="button"
                    data-testid="book-article-font-delta-dec"
                    disabled={
                      disabled ||
                      (node.layoutOverride?.fontSizeDeltaPt ?? 0) <=
                        ARTICLE_FONT_SIZE_DELTA_MIN
                    }
                    onClick={() =>
                      onUpdateNode({
                        layoutOverride:
                          normalizeArticleLayoutOverride({
                            ...node.layoutOverride,
                            fontSizeDeltaPt:
                              (node.layoutOverride?.fontSizeDeltaPt ?? 0) -
                              ARTICLE_FONT_SIZE_DELTA_STEP,
                          }) ?? null,
                      })
                    }
                    className="h-8 w-8 rounded-[8px] border border-[#E7E7E9] dark:border-border bg-white dark:bg-card text-xs font-medium text-[#374151] dark:text-foreground hover:bg-[#F5F6F8] disabled:opacity-40 cursor-pointer"
                  >
                    -
                  </button>
                  <span
                    data-testid="book-article-font-delta-value"
                    className="flex-1 text-center text-xs font-mono tabular-nums text-[#1F293A] dark:text-foreground"
                  >
                    {node.layoutOverride?.fontSizeDeltaPt
                      ? `${node.layoutOverride.fontSizeDeltaPt > 0 ? '+' : ''}${node.layoutOverride.fontSizeDeltaPt}pt`
                      : '跟随全书'}
                  </span>
                  <button
                    type="button"
                    data-testid="book-article-font-delta-inc"
                    disabled={
                      disabled ||
                      (node.layoutOverride?.fontSizeDeltaPt ?? 0) >=
                        ARTICLE_FONT_SIZE_DELTA_MAX
                    }
                    onClick={() =>
                      onUpdateNode({
                        layoutOverride:
                          normalizeArticleLayoutOverride({
                            ...node.layoutOverride,
                            fontSizeDeltaPt:
                              (node.layoutOverride?.fontSizeDeltaPt ?? 0) +
                              ARTICLE_FONT_SIZE_DELTA_STEP,
                          }) ?? null,
                      })
                    }
                    className="h-8 w-8 rounded-[8px] border border-[#E7E7E9] dark:border-border bg-white dark:bg-card text-xs font-medium text-[#374151] dark:text-foreground hover:bg-[#F5F6F8] disabled:opacity-40 cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </InspectorPropertyRow>

              <InspectorPropertyRow label="行距微调">
                <div className="flex items-center justify-between gap-1.5">
                  <button
                    type="button"
                    data-testid="book-article-lh-delta-dec"
                    disabled={
                      disabled ||
                      (node.layoutOverride?.lineHeightDelta ?? 0) <=
                        ARTICLE_LINE_HEIGHT_DELTA_MIN
                    }
                    onClick={() =>
                      onUpdateNode({
                        layoutOverride:
                          normalizeArticleLayoutOverride({
                            ...node.layoutOverride,
                            lineHeightDelta:
                              (node.layoutOverride?.lineHeightDelta ?? 0) -
                              ARTICLE_LINE_HEIGHT_DELTA_STEP,
                          }) ?? null,
                      })
                    }
                    className="h-8 w-8 rounded-[8px] border border-[#E7E7E9] dark:border-border bg-white dark:bg-card text-xs font-medium text-[#374151] dark:text-foreground hover:bg-[#F5F6F8] disabled:opacity-40 cursor-pointer"
                  >
                    -
                  </button>
                  <span
                    data-testid="book-article-lh-delta-value"
                    className="flex-1 text-center text-xs font-mono tabular-nums text-[#1F293A] dark:text-foreground"
                  >
                    {node.layoutOverride?.lineHeightDelta
                      ? `${node.layoutOverride.lineHeightDelta > 0 ? '+' : ''}${node.layoutOverride.lineHeightDelta.toFixed(2)}`
                      : '跟随全书'}
                  </span>
                  <button
                    type="button"
                    data-testid="book-article-lh-delta-inc"
                    disabled={
                      disabled ||
                      (node.layoutOverride?.lineHeightDelta ?? 0) >=
                        ARTICLE_LINE_HEIGHT_DELTA_MAX
                    }
                    onClick={() =>
                      onUpdateNode({
                        layoutOverride:
                          normalizeArticleLayoutOverride({
                            ...node.layoutOverride,
                            lineHeightDelta:
                              (node.layoutOverride?.lineHeightDelta ?? 0) +
                              ARTICLE_LINE_HEIGHT_DELTA_STEP,
                          }) ?? null,
                      })
                    }
                    className="h-8 w-8 rounded-[8px] border border-[#E7E7E9] dark:border-border bg-white dark:bg-card text-xs font-medium text-[#374151] dark:text-foreground hover:bg-[#F5F6F8] disabled:opacity-40 cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </InspectorPropertyRow>

              {hasActiveArticleLayoutOverride(node.layoutOverride) && !disabled && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    data-testid="book-article-override-reset-btn"
                    onClick={() => onUpdateNode({ layoutOverride: null })}
                    className="text-xs text-primary hover:underline cursor-pointer"
                  >
                    恢复跟随全书
                  </button>
                </div>
              )}
            </>
          }
          backgroundColor={node.layoutOverride?.backgroundColor}
          onChangeBackgroundColor={(backgroundColor) =>
            onUpdateNode({
              layoutOverride:
                normalizeArticleLayoutOverride({
                  ...node.layoutOverride,
                  backgroundColor,
                }) ?? null,
            })
          }
          backgroundImage={node.layoutOverride?.backgroundImage}
          onChangeBackgroundImage={(backgroundImage) =>
            onUpdateNode({
              layoutOverride:
                normalizeArticleLayoutOverride({
                  ...node.layoutOverride,
                  backgroundImage,
                }) ?? null,
            })
          }
        />

        {/* 写作回环与移出操作 */}
        <div className="flex flex-col gap-2 pt-1">
          <Link
            to="/projects/$projectId/articles"
            params={{ projectId }}
            search={{
              articleId: articleDoc.id,
              fromBook: book.id,
              fromNode: node.id,
            }}
            data-testid="book-article-edit-link"
            className="w-full h-8 rounded-[8px] bg-primary text-primary-foreground hover:bg-primary/90 inline-flex items-center justify-center gap-1.5 text-[13px] font-medium transition-colors"
          >
            <span>前往谱文库编辑</span>
            <ArrowUpRight size={14} aria-hidden />
          </Link>

          {!disabled && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="book-article-remove-btn"
              onClick={onRemoveNode}
              className="w-full h-8 rounded-[8px] gap-1.5 text-[12.5px] text-destructive hover:text-destructive hover:bg-destructive/10 border-destructive/30"
            >
              <Trash2 size={13} aria-hidden />
              <span>从本册移除</span>
            </Button>
          )}
          <p className="text-[11.5px] text-[#6A7184] dark:text-muted-foreground leading-relaxed">
            正文修改在「谱文库」完成，返回本册即实时同步；移出仅影响本册编排，不会删除原稿。
          </p>
        </div>
      </div>
    </div>
  );
};

const InlineLineageNodeSettings: React.FC<{
  projectId: string;
  node: CatalogLineageNode;
  layout: BookLayoutConfig;
  disabled: boolean;
  onSave: (
    updates: Pick<
      CatalogLineageNode,
      'indexConfig' | 'diaoxianConfig' | 'shixiConfig'
    >,
  ) => void;
  onEnsureLayoutFlags?: (patch: {
    showDiaoxian?: boolean;
    showShixi?: boolean;
  }) => void;
}> = ({
  projectId,
  node,
  layout,
  disabled,
  onSave,
  onEnsureLayoutFlags,
}) => {
  const [diaoxianCfg, setDiaoxianCfg] = useState<LineageSubTableConfig>(() => ({
    ...node.diaoxianConfig,
  }));
  const [shixiCfg, setShixiCfg] = useState<LineageSubTableConfig>(() => ({
    ...node.shixiConfig,
  }));

  useEffect(() => {
    setDiaoxianCfg({ ...node.diaoxianConfig });
    setShixiCfg({ ...node.shixiConfig });
  }, [node.id, node.diaoxianConfig, node.shixiConfig]);

  const outputState = resolveLineageNodeOutputState(
    { diaoxianConfig: diaoxianCfg, shixiConfig: shixiCfg },
    layout,
  );

  const commit = (
    nextDiaoxian: LineageSubTableConfig,
    nextShixi: LineageSubTableConfig,
  ) => {
    onSave({
      indexConfig: { ...node.indexConfig, inToc: true, tocTitle: '检索表' },
      diaoxianConfig: { ...nextDiaoxian, inToc: true, tocTitle: '世系图' },
      shixiConfig: { ...nextShixi, inToc: true, tocTitle: '世系表' },
    });
  };

  return (
    <div
      data-testid="book-context-lineage-node-panel"
      className="flex-1 h-full overflow-y-auto bg-white dark:bg-background"
    >
      <div className="px-4 py-4 pb-16 flex flex-col gap-5">
        <InspectorSection
          title="支系输出范围"
          action={
            <Link
              to="/projects/$projectId/lineage"
              params={{ projectId }}
              className="inline-flex items-center gap-1 text-[12px] font-medium text-primary hover:underline"
            >
              <GitFork size={12} />
              <span>编辑族谱</span>
            </Link>
          }
        >
          {(
            [
              {
                id: 'diaoxian',
                label: '世系图',
                checked: outputState.effectiveDiaoxianEnabled,
                rowDisabled: disabled || !outputState.styleHasChart,
                hint: !outputState.styleHasChart ? '当前体例不含世系图' : null,
                onToggle: (checked: boolean) => {
                  const next = { ...diaoxianCfg, enabled: checked };
                  setDiaoxianCfg(next);
                  if (checked && outputState.needsEnableLayoutDiaoxian) {
                    onEnsureLayoutFlags?.({ showDiaoxian: true });
                  }
                  commit(next, shixiCfg);
                },
              },
              {
                id: 'shixi',
                label: '世系表',
                checked: outputState.effectiveShixiEnabled,
                rowDisabled: disabled,
                hint: null,
                onToggle: (checked: boolean) => {
                  const next = { ...shixiCfg, enabled: checked };
                  setShixiCfg(next);
                  if (checked && outputState.needsEnableLayoutShixi) {
                    onEnsureLayoutFlags?.({ showShixi: true });
                  }
                  commit(diaoxianCfg, next);
                },
              },
            ] as const
          ).map((row) => (
            <div key={row.id} className="flex flex-col gap-1">
              <InspectorSwitchRow
                id={`inline-lin-${row.id}`}
                label={`生成${row.label}`}
                disabled={row.rowDisabled}
                checked={row.checked}
                onCheckedChange={row.onToggle}
              />
              {row.hint && (
                <p className="text-[11.5px] text-[#6A7184] dark:text-muted-foreground">
                  {row.hint}
                </p>
              )}
            </div>
          ))}
        </InspectorSection>

        {(node.startMemberName || node.chartName) && (
          <InspectorSection title="来源信息">
            {node.chartName && (
              <InspectorPropertyRow label="来源世系">
                <div className="text-[13px] font-medium text-[#1F293A] dark:text-foreground truncate">
                  {node.chartName}
                </div>
              </InspectorPropertyRow>
            )}
            {node.startMemberName && (
              <InspectorPropertyRow label="起始族人">
                <div className="text-[13px] text-[#374151] dark:text-muted-foreground truncate">
                  {node.startMemberName}
                </div>
              </InspectorPropertyRow>
            )}
          </InspectorSection>
        )}
      </div>
    </div>
  );
};

const InlineChapterPanel: React.FC<{
  chapter: CatalogChapterNode;
  disabled: boolean;
  onRename: (title: string) => void;
  onAddArticle: () => void;
  onOpenArticle: (nodeId: string, articleId: string) => void;
  onRemoveNode: (nodeId: string) => void;
}> = ({
  chapter,
  disabled,
  onRename,
  onAddArticle,
  onOpenArticle,
  onRemoveNode,
}) => {
  const [title, setTitle] = useState(chapter.title);

  useEffect(() => {
    setTitle(chapter.title);
  }, [chapter.id, chapter.title]);

  const commitTitle = () => {
    const trimmed = title.trim();
    if (trimmed && trimmed !== chapter.title) {
      onRename(trimmed);
    } else {
      setTitle(chapter.title);
    }
  };

  return (
    <div
      data-testid="book-context-chapter-panel"
      className="flex-1 h-full overflow-y-auto bg-white dark:bg-background"
    >
      <div className="px-4 py-4 pb-16 flex flex-col gap-5">
        <InspectorSection title="章节信息">
          <InspectorPropertyRow
            label="章节名称"
            htmlFor="book-context-chapter-title"
          >
            <input
              id="book-context-chapter-title"
              type="text"
              disabled={disabled}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitTitle();
                }
              }}
              className={INSPECTOR_INPUT_CLASS}
            />
          </InspectorPropertyRow>
        </InspectorSection>

        <InspectorSection
          title={`章内篇目（${chapter.children.length}）`}
          action={
            !disabled ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onAddArticle}
                className="h-6 px-2 text-[12px] text-primary hover:bg-primary/8 gap-1"
              >
                <FilePlus size={12} />
                <span>添加谱文</span>
              </Button>
            ) : undefined
          }
        >
          {chapter.children.length === 0 ? (
            <div className="py-6 text-center text-[12.5px] text-[#9CA3AF]">
              暂无篇目
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {chapter.children.map((child) => (
                <div
                  key={child.id}
                  className="h-8 px-2.5 rounded-[8px] border border-[#E7E7E9] dark:border-border bg-white dark:bg-card hover:border-[#D1D5DB] hover:bg-[#FAFAFB] dark:hover:bg-[var(--surface-hover)] flex items-center justify-between gap-2 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (child.nodeType === 'article') {
                        onOpenArticle(child.id, child.sourceArticleId);
                      }
                    }}
                    className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                  >
                    <FileText size={13} className="text-primary shrink-0" />
                    <span className="truncate text-[13px] font-medium text-[#1F293A] dark:text-foreground">
                      {child.nodeType === 'article'
                        ? child.displayTitle || child.sourceTitle || '未命名谱文'
                        : child.nodeType === 'lineage'
                          ? child.totalTitle ||
                            child.eyebrowTitle ||
                            child.chartName ||
                            '世系'
                          : child.displayTitle || '条目'}
                    </span>
                  </button>
                  {!disabled && (
                    <button
                      type="button"
                      onClick={() => onRemoveNode(child.id)}
                      aria-label="移出章节"
                      className="h-6 w-6 inline-flex items-center justify-center rounded text-[#6A7184] hover:text-destructive hover:bg-destructive/10 cursor-pointer shrink-0 transition-colors"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </InspectorSection>
      </div>
    </div>
  );
};

/**
 * 谱书工作台右侧属性检查器（ADR-0196）：
 * - 谱文：展示编排属性卡片（入册显示名、收录目录、篇前分页、页码/字数）与「前往谱文库编辑 ↗」回环；
 * - 设置类节点（全书/装帧）：复用 BookSettingsPage(contextSection=...) 共享表单；
 * - 自动生成页（目录/索引/世系图/世系表/补白页）：保持检查器面板稳定不抖动，展示体例摘要与快捷跳转；
 * - 支系主行 / 章节：原地轻量管理。
 */
export const BookContextualEditPane: React.FC<BookContextualEditPaneProps> = ({
  projectId,
  hallName,
  book,
  layout,
  compiledPages = [],
  target,
  articlesByKey,
  lineageTree = [],
  personsByChart = {},
  generationWords = [],
  canWrite,
  canEditFamilyLayout = false,
  dispatchCatalogCommand,
  onSelectTarget,
  onRequestAddArticle,
  onRequestAddCanvasWidget,
  selectedComponentId = null,
  onSelectComponent,
  onClearComponentSelection,
  onRemoveFixedPage,
  onCommitComponentText,
  onToggleComponentVisibility,
  onUpdateComponentStyle,
}) => {
  const inspectorState = useMemo(
    () =>
      resolveBookInspectorState({
        projectId,
        book,
        layout,
        compiledPages,
        target,
        articlesByKey,
        selectedComponentId,
        canEditFamilyLayout,
      }),
    [
      projectId,
      book,
      layout,
      compiledPages,
      target,
      articlesByKey,
      selectedComponentId,
      canEditFamilyLayout,
    ],
  );

  const { breadcrumb, fixedPageKey, bottomComponents, upperPane } = inspectorState;
  const drillResetKey = `${book.id}:${JSON.stringify(target)}`;

  // ADR-0206：按 Esc 键清空组件选中态，返回页面设置
  useEffect(() => {
    const escapeAction = resolveInspectorEscapeAction(inspectorState);
    if (escapeAction.type === 'none') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const el = document.activeElement;
      if (
        el &&
        (el.tagName === 'INPUT' ||
          el.tagName === 'TEXTAREA' ||
          el.tagName === 'SELECT')
      ) {
        return;
      }
      if (escapeAction.type === 'clear_component' && onClearComponentSelection) {
        onClearComponentSelection();
      } else if (escapeAction.type === 'clear_canvas_widget') {
        onSelectTarget({ kind: 'canvas_page', nodeId: escapeAction.nodeId });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [inspectorState, onClearComponentSelection, onSelectTarget]);

  const frontMatterBottomComponentList: InspectorBottomPaneConfig | undefined =
    bottomComponents.length > 0
      ? {
          count: bottomComponents.length,
          content: (
            <BookPageComponentList
              target={target}
              specs={bottomComponents}
              book={book}
              layout={layout}
              resolvedHall={hallName}
              canWrite={canWrite}
              selectedComponentId={selectedComponentId}
              onSelectComponent={(compId) => onSelectComponent?.(compId)}
              onClearComponentSelection={onClearComponentSelection}
              onToggleVisibility={onToggleComponentVisibility}
            />
          ),
        }
      : undefined;

  const renderRemoveFixedPageFooter = () => {
    if (!fixedPageKey || !canWrite || !onRemoveFixedPage) return null;
    return (
      <div className="shrink-0 border-t border-border/75 px-4 py-2.5 bg-background">
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid={`book-inspector-remove-fixed-${fixedPageKey}`}
          onClick={() => onRemoveFixedPage(fixedPageKey)}
          className="w-full h-8 gap-1.5 text-[12px] text-destructive hover:text-destructive hover:bg-destructive/5 border-destructive/30"
        >
          <Trash2 size={13} aria-hidden="true" />
          <span>从本册移出此固定页</span>
        </Button>
      </div>
    );
  };

  const renderContent = () => {
    switch (upperPane.kind) {
      case 'component_detail': {
        if (
          onClearComponentSelection &&
          onCommitComponentText &&
          onToggleComponentVisibility &&
          onUpdateComponentStyle
        ) {
          return (
            <InspectorPaneShell
              testId="book-context-component-inspector-pane"
              section="组件设置"
              title={upperPane.spec.label}
              hideHeader
              bottomComponentList={frontMatterBottomComponentList}
            >
              <BookCanvasComponentInspector
                projectId={projectId}
                spec={upperPane.spec}
                book={book}
                layout={layout}
                resolvedHall={hallName}
                canWrite={canWrite}
                onBackToPage={onClearComponentSelection}
                onCommitText={onCommitComponentText}
                onToggleVisibility={onToggleComponentVisibility}
                onUpdateStyle={onUpdateComponentStyle}
              />
            </InspectorPaneShell>
          );
        }
        return null;
      }

      case 'canvas_page_missing':
        return (
          <InspectorPaneShell section={breadcrumb.section} title={breadcrumb.title}>
            <div className="flex-1 flex items-center justify-center text-[13px] text-[#6A7184]">
              未找到该组件页
            </div>
          </InspectorPaneShell>
        );

      case 'canvas_page':
        return (
          <InspectorPaneShell
            testId="book-context-canvas-page-shell"
            section={breadcrumb.section}
            title={breadcrumb.title}
            hideHeader
          >
            <BookCanvasPageInspector
              projectId={projectId}
              node={upperPane.node}
              selectedWidgetId={upperPane.selectedWidgetId}
              canWrite={canWrite}
              lineageTree={lineageTree}
              personsByChart={personsByChart}
              generationWords={generationWords}
              onSelectWidget={(widgetId) =>
                onSelectTarget({
                  kind: 'canvas_page',
                  nodeId: upperPane.node.id,
                  widgetId: widgetId ?? undefined,
                })
              }
              onUpdateNode={(updates) =>
                dispatchCatalogCommand(book.id, {
                  type: 'update_canvas_page',
                  nodeId: upperPane.node.id,
                  updates,
                })
              }
              onRequestAddWidget={() => onRequestAddCanvasWidget?.(upperPane.node.id)}
              onRemovePage={() => {
                dispatchCatalogCommand(book.id, {
                  type: 'remove_node',
                  nodeId: upperPane.node.id,
                });
                onSelectTarget({ kind: 'global' });
              }}
            />
          </InspectorPaneShell>
        );

      case 'article_missing':
        return (
          <InspectorPaneShell
            testId="book-context-article-missing"
            section={breadcrumb.section}
            title={breadcrumb.title}
          >
            <div className="px-4 py-8 text-center space-y-3">
              <p className="text-[13px] text-[#6A7184] dark:text-muted-foreground">
                原谱文已不存在
              </p>
              {canWrite && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    dispatchCatalogCommand(book.id, {
                      type: 'remove_node',
                      nodeId: upperPane.nodeId,
                    });
                    onSelectTarget({ kind: 'global' });
                  }}
                >
                  移出引用
                </Button>
              )}
            </div>
          </InspectorPaneShell>
        );

      case 'article':
        return (
          <InspectorPaneShell section={breadcrumb.section} title={breadcrumb.title}>
            <InlineArticleInspectorPanel
              projectId={projectId}
              book={book}
              node={upperPane.node}
              volumeTitle={upperPane.volumeTitle}
              chapterTitle={upperPane.chapterTitle}
              articleDoc={upperPane.articleDoc}
              pageRangeLabel={upperPane.pageRangeLabel}
              disabled={!canWrite}
              onUpdateNode={(updates) =>
                dispatchCatalogCommand(book.id, {
                  type: 'update_article_ref',
                  nodeId: upperPane.node.id,
                  updates,
                })
              }
              onRemoveNode={() => {
                dispatchCatalogCommand(book.id, {
                  type: 'remove_node',
                  nodeId: upperPane.node.id,
                });
                onSelectTarget({ kind: 'global' });
              }}
            />
          </InspectorPaneShell>
        );

      case 'blank_spacer':
        return (
          <InspectorPaneShell
            testId="book-context-blank-spacer"
            section={breadcrumb.section}
            title={breadcrumb.title}
          >
            <div className="px-4 py-4 pb-16">
              <InspectorSection title="自动补白页">
                <div className="flex items-start gap-2 text-[12.5px] text-[#6A7184] dark:text-muted-foreground leading-relaxed">
                  <BookOpen size={15} className="shrink-0 mt-0.5 text-[#9CA3AF]" />
                  <span>
                    用于双面印制与章节偶页对齐，随排版自动维护，无需手动设置。
                  </span>
                </div>
              </InspectorSection>
            </div>
          </InspectorPaneShell>
        );

      case 'lineage_node_missing':
        return (
          <InspectorPaneShell section={breadcrumb.section} title={breadcrumb.title}>
            <div className="flex-1 flex items-center justify-center text-[13px] text-[#6A7184]">
              未找到该支系条目
            </div>
          </InspectorPaneShell>
        );

      case 'lineage_node':
        return (
          <InspectorPaneShell section={breadcrumb.section} title={breadcrumb.title}>
            <InlineLineageNodeSettings
              projectId={projectId}
              node={upperPane.node}
              layout={layout}
              disabled={!canWrite}
              onSave={(updates) =>
                dispatchCatalogCommand(book.id, {
                  type: 'update_lineage_ref',
                  nodeId: upperPane.node.id,
                  updates,
                })
              }
            />
          </InspectorPaneShell>
        );

      case 'chapter_missing':
        return (
          <InspectorPaneShell section={breadcrumb.section} title={breadcrumb.title}>
            <div className="flex-1 flex items-center justify-center text-[13px] text-[#6A7184]">
              未找到该章节
            </div>
          </InspectorPaneShell>
        );

      case 'chapter':
        return (
          <InspectorPaneShell section={breadcrumb.section} title={breadcrumb.title}>
            <InlineChapterPanel
              chapter={upperPane.chapter}
              disabled={!canWrite}
              onRename={(nextTitle) =>
                dispatchCatalogCommand(book.id, {
                  type: 'rename_chapter',
                  chapterId: upperPane.chapter.id,
                  title: nextTitle,
                })
              }
              onAddArticle={() =>
                onRequestAddArticle(upperPane.volumeId, upperPane.chapter)
              }
              onOpenArticle={(nodeId, articleId) =>
                onSelectTarget({ kind: 'article', nodeId, articleId })
              }
              onRemoveNode={(nodeId) =>
                dispatchCatalogCommand(book.id, { type: 'remove_node', nodeId })
              }
            />
          </InspectorPaneShell>
        );

      case 'family_style':
        if (upperPane.editable) {
          return (
            <InspectorPaneShell
              testId="book-context-family-style-inline-pane"
              section={breadcrumb.section}
              title={breadcrumb.title}
              scopeBadge={breadcrumb.scopeBadge}
            >
              <BookInlineFamilyLayoutInspector
                projectId={projectId}
                book={book}
                layout={layout}
                mode={upperPane.mode}
                sectionPageCount={upperPane.sectionPageCount}
                canEdit={canEditFamilyLayout}
              />
            </InspectorPaneShell>
          );
        }
        return (
          <InspectorPaneShell
            testId="book-context-family-style-readonly"
            section={breadcrumb.section}
            title={breadcrumb.title}
            scopeBadge={breadcrumb.scopeBadge}
          >
            <div className="flex-1 overflow-y-auto px-4 py-4 pb-16">
              <InspectorSection title="版式摘要">
                <InspectorPropertyRow label="家族体例">
                  <div className="text-[13px] font-medium text-[#1F293A] dark:text-foreground">
                    {upperPane.presetName}
                  </div>
                </InspectorPropertyRow>
                <InspectorPropertyRow label="本节页数">
                  <div className="text-[13px] text-[#374151] dark:text-muted-foreground tabular-nums">
                    {upperPane.sectionPageCount} 页
                  </div>
                </InspectorPropertyRow>
                <InspectorPropertyRow label="维护方式">
                  <div className="text-[13px] text-[#374151] dark:text-muted-foreground">
                    自动排版生成
                  </div>
                </InspectorPropertyRow>
              </InspectorSection>
            </div>
          </InspectorPaneShell>
        );

      case 'settings_page':
        return (
          <InspectorPaneShell
            testId={`book-context-settings-${upperPane.contextSection}`}
            section={upperPane.isFrontMatterPage ? '页面设置' : breadcrumb.section}
            title={breadcrumb.title}
            scopeBadge={breadcrumb.scopeBadge}
            bottomComponentList={frontMatterBottomComponentList}
          >
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <BookSettingsPage
                key={`${book.id}-${upperPane.contextSection}`}
                bookId={book.id}
                contextSection={upperPane.contextSection}
                frontMatterSurfaceMode={upperPane.frontMatterSurfaceMode}
                embeddedFooter={
                  upperPane.showGlobalFamilyFooter ? (
                    <BookInlineFamilyLayoutInspector
                      projectId={projectId}
                      book={book}
                      layout={layout}
                      mode="global"
                      canEdit={canEditFamilyLayout}
                    />
                  ) : undefined
                }
              />
            </div>
            {renderRemoveFixedPageFooter()}
          </InspectorPaneShell>
        );
    }
  };

  return (
    <BookInspectorDrillProvider resetKey={drillResetKey}>
      {renderContent()}
    </BookInspectorDrillProvider>
  );
};
