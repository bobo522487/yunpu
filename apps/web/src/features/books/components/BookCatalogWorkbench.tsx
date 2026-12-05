import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  FileText,
  FolderOpen,
  GitFork,
  Link2,
  Pencil,
  Settings2,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FormSelect } from '@/components/ui/form-select';
import ConfirmDialog from '../../dashboard/components/ConfirmDialog';
import type { LineageGraphIndex } from '../../lineage/domain/lineageGraphIndex';
import { getPersonGeneration } from '../../lineage/utils/personDisplay';
import type { BookArticleAuditIssue } from '../domain/bookArticleAudit';
import type {
  BookRecord,
  CatalogArticleNode,
  CatalogChapterNode,
  CatalogLeafNode,
  CatalogLineageNode,
  CatalogNode,
  CatalogSectionCode,
  DescendantScope,
} from '../types';
import { LineageSettingsModal } from './LineageSettingsModal';

export const SECTION_META: Record<
  CatalogSectionCode,
  { title: string; tips: string }
> = {
  preface: {
    title: '卷首',
    tips: '（如前言、序、谱论、凡例、编修名录等）',
  },
  body: {
    title: '正文目录',
    tips: '（如源流、碑文、恩荣录、祠堂、坟茔、字辈等）',
  },
  lineage: {
    title: '谱系目录',
    tips: '（添加谱系表、吊线图、谱系分支等）',
  },
  appendix: {
    title: '附录',
    tips: '（如家规家训、名人传记、风俗礼仪、文献杂记、后记等）',
  },
};

const SECTION_ORDER: CatalogSectionCode[] = [
  'preface',
  'body',
  'lineage',
  'appendix',
];

export interface BookCatalogWorkbenchProps {
  projectId: string;
  book: BookRecord;
  activeSection: CatalogSectionCode;
  onSelectSection: (section: CatalogSectionCode) => void;
  auditIssues?: BookArticleAuditIssue[];
  graphIndexByChart: Record<string, LineageGraphIndex>;
  onToggleSectionCollapsed: (section: CatalogSectionCode) => void;
  onUpdateArticleRef: (
    nodeId: string,
    updates: { displayTitle: string; sourceArticleId: string; sourceTitle: string },
  ) => void;
  onRequestReplaceArticle: (node: CatalogArticleNode) => void;
  onUpdateLineageRef: (
    nodeId: string,
    updates: Partial<Omit<CatalogLineageNode, 'id' | 'nodeType'>>,
  ) => void;
  onRequestPickLineageStart: (node: CatalogLineageNode) => void;
  onRequestPickLineageEnd: (node: CatalogLineageNode) => void;
  onMoveNode: (
    section: CatalogSectionCode,
    parentChapterId: string | undefined,
    nodeId: string,
    direction: 'up' | 'down',
  ) => void;
  onRemoveNode: (nodeId: string) => void;
}

interface InlineEditableTextProps {
  value: string;
  placeholder?: string;
  onCommit: (nextValue: string) => void;
}

const InlineEditableText: React.FC<InlineEditableTextProps> = ({
  value,
  placeholder = '点击设置',
  onCommit,
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  const startEdit = () => {
    setDraft(value);
    setEditing(true);
  };

  const commit = () => {
    setEditing(false);
    const trimmed = draft.trim();
    if (trimmed !== value) {
      onCommit(trimmed);
    }
  };

  if (editing) {
    return (
      <input
        type="text"
        value={draft}
        autoFocus
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          } else if (e.key === 'Escape') {
            setEditing(false);
          }
        }}
        className="h-6 px-1.5 rounded border border-primary/50 bg-background text-[13px] text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 min-w-[100px] max-w-[220px]"
      />
    );
  }

  return (
    <button
      type="button"
      onClick={startEdit}
      className="group/edit inline-flex items-center gap-1 text-left max-w-full hover:text-primary transition-colors cursor-pointer"
    >
      <span
        className={`truncate text-[13px] ${
          value ? 'text-foreground font-medium' : 'text-muted-foreground/70 italic'
        }`}
      >
        {value || placeholder}
      </span>
      <Pencil
        size={12}
        className="text-muted-foreground/70 group-hover/edit:text-primary shrink-0"
      />
    </button>
  );
};

export const BookCatalogWorkbench: React.FC<BookCatalogWorkbenchProps> = ({
  projectId,
  book,
  activeSection,
  onSelectSection,
  auditIssues = [],
  graphIndexByChart,
  onToggleSectionCollapsed,
  onUpdateArticleRef,
  onRequestReplaceArticle,
  onUpdateLineageRef,
  onRequestPickLineageStart,
  onRequestPickLineageEnd,
  onMoveNode,
  onRemoveNode,
}) => {
  const [settingsNode, setSettingsNode] = useState<CatalogLineageNode | null>(
    null,
  );
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    title: string;
  } | null>(null);

  const issueBySourceId = new Map(auditIssues.map((i) => [i.sourceArticleId, i]));

  const resolveMemberGen = (chartId: string, personId?: string): number | null => {
    if (!personId) return null;
    const graphIndex =
      graphIndexByChart[`${projectId}::${chartId}`] ??
      graphIndexByChart[chartId];
    if (!graphIndex) return null;
    return getPersonGeneration(personId, graphIndex);
  };

  const renderArticleCard = (
    sectionCode: CatalogSectionCode,
    node: CatalogArticleNode,
    index: number,
    total: number,
    parentChapterId?: string,
  ) => {
    const issue = issueBySourceId.get(node.sourceArticleId);
    return (
      <div
        key={node.id}
        className="group flex items-center gap-3 px-4 py-3 rounded-lg border border-border/80 bg-card hover:border-border hover:bg-[var(--surface-hover)]/45 transition-colors"
      >
        <div className="w-7 h-7 rounded-md bg-[var(--surface-subtle)] border border-border/70 flex items-center justify-center text-muted-foreground shrink-0">
          <FileText size={14} />
        </div>

        <div className="flex-1 min-w-0 grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[12px] text-muted-foreground shrink-0">
              谱文标题：
            </span>
            <InlineEditableText
              value={node.displayTitle}
              placeholder="点击设置标题"
              onCommit={(nextTitle) =>
                onUpdateArticleRef(node.id, {
                  displayTitle: nextTitle || node.sourceTitle,
                  sourceArticleId: node.sourceArticleId,
                  sourceTitle: node.sourceTitle,
                })
              }
            />
          </div>

          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[12px] text-muted-foreground shrink-0">
              引用谱文：
            </span>
            <button
              type="button"
              onClick={() => onRequestReplaceArticle(node)}
              title="点击从右侧替换引用谱文"
              className="inline-flex items-center gap-1 text-[13px] text-primary hover:underline underline-offset-2 truncate cursor-pointer min-w-0"
            >
              <span className="truncate">{node.sourceTitle}</span>
              <Link2 size={13} className="shrink-0" />
            </button>
            {issue && (
              <span
                title={
                  issue.reason === 'missing'
                    ? '原谱文已删除，请替换引用'
                    : issue.reason === 'draft'
                      ? '原谱文仍为草稿状态'
                      : '原谱文待审核'
                }
                className="inline-flex items-center gap-0.5 text-[11px] text-amber-600 dark:text-amber-400 shrink-0"
              >
                <AlertTriangle size={12} />
                {issue.reason === 'missing'
                  ? '已删'
                  : issue.reason === 'draft'
                    ? '草稿'
                    : '待审'}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0 opacity-75 group-hover:opacity-100 transition-opacity">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => onMoveNode(sectionCode, parentChapterId, node.id, 'up')}
            title="上移"
            aria-label="上移条目"
            className="w-7 h-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
          >
            <ArrowUp size={13} />
          </button>
          <button
            type="button"
            disabled={index === total - 1}
            onClick={() =>
              onMoveNode(sectionCode, parentChapterId, node.id, 'down')
            }
            title="下移"
            aria-label="下移条目"
            className="w-7 h-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
          >
            <ArrowDown size={13} />
          </button>
          <button
            type="button"
            onClick={() =>
              setDeleteTarget({ id: node.id, title: node.displayTitle })
            }
            title="删除"
            aria-label={`删除 ${node.displayTitle}`}
            className="w-7 h-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>
    );
  };

  const renderLineageCard = (
    sectionCode: CatalogSectionCode,
    node: CatalogLineageNode,
    index: number,
    total: number,
    parentChapterId?: string,
  ) => {
    const startGen = resolveMemberGen(node.chartId, node.startMemberId);
    const endGen = resolveMemberGen(node.chartId, node.endMemberId);

    return (
      <div
        key={node.id}
        className="group flex flex-col xl:flex-row xl:items-center gap-3 px-4 py-3.5 rounded-lg border border-border/80 bg-card hover:border-border hover:bg-[var(--surface-hover)]/35 transition-colors"
      >
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <div className="w-7 h-7 mt-0.5 rounded-md bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0">
            <GitFork size={14} />
          </div>

          <div className="flex-1 min-w-0 space-y-2">
            {/* 第一行：谱系标题 + 支目标题 */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[12px] text-muted-foreground shrink-0">
                  谱系标题：
                </span>
                <InlineEditableText
                  value={node.totalTitle}
                  placeholder="点击设置谱系标题"
                  onCommit={(val) =>
                    onUpdateLineageRef(node.id, {
                      totalTitle: val || node.totalTitle,
                    })
                  }
                />
              </div>

              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[12px] text-muted-foreground shrink-0">
                  支目标题：
                </span>
                <InlineEditableText
                  value={node.eyebrowTitle}
                  placeholder="点击设置"
                  onCommit={(val) =>
                    onUpdateLineageRef(node.id, { eyebrowTitle: val })
                  }
                />
              </div>
            </div>

            {/* 第二行：起始族人 + 后代显示范围 */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[12px] text-muted-foreground shrink-0">
                  起始族人：
                </span>
                <button
                  type="button"
                  onClick={() => onRequestPickLineageStart(node)}
                  title="点击从右侧重选起始族人"
                  className="inline-flex items-center gap-1 text-[13px] text-primary hover:underline underline-offset-2 cursor-pointer min-w-0"
                >
                  <Link2 size={13} className="shrink-0" />
                  {startGen !== null && (
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      [{startGen}世]
                    </span>
                  )}
                  <span className="font-medium truncate">
                    {node.startMemberName}
                  </span>
                  <span className="text-[11px] text-muted-foreground truncate">
                    [{node.chartName}]
                  </span>
                </button>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[12px] text-muted-foreground shrink-0">
                  后代显示：
                </span>
                <FormSelect
                  size="sm"
                  value={node.descendantScope}
                  onValueChange={(nextScope) =>
                    onUpdateLineageRef(node.id, {
                      descendantScope: nextScope as DescendantScope,
                      ...(nextScope === 'generations' && !node.maxGenerations
                        ? { maxGenerations: 5 }
                        : {}),
                    })
                  }
                  className="w-[156px] bg-background"
                  options={[
                    { value: 'all', label: '全部后代' },
                    { value: 'generations', label: '指定输出世数' },
                    { value: 'member', label: '指定结束族人(不含)' },
                    { value: 'member_inclusive', label: '指定结束族人(含)' },
                  ]}
                />

                {node.descendantScope === 'generations' && (
                  <div className="inline-flex items-center gap-1 text-[12px] text-muted-foreground">
                    <span>限</span>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={node.maxGenerations ?? 5}
                      onChange={(e) => {
                        const parsed = Math.max(
                          1,
                          Math.min(99, Number(e.target.value) || 1),
                        );
                        onUpdateLineageRef(node.id, { maxGenerations: parsed });
                      }}
                      aria-label="限制输出世数"
                      className="w-14 h-7 px-2 rounded-md border border-border bg-background text-[12px] text-foreground tabular-nums text-center focus:outline-none focus:border-primary/60"
                    />
                    <span>世</span>
                  </div>
                )}

                {(node.descendantScope === 'member' ||
                  node.descendantScope === 'member_inclusive') && (
                  <button
                    type="button"
                    onClick={() => onRequestPickLineageEnd(node)}
                    className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-border bg-background hover:border-primary/50 text-[12px] text-primary cursor-pointer"
                  >
                    <Link2 size={12} />
                    <span>
                      {node.endMemberName
                        ? `${endGen !== null ? `[${endGen}世] ` : ''}${node.endMemberName}`
                        : '选择结束族人'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* 右侧：三联附表复选框 + 更多设置 + 排序/删除 */}
        <div className="flex flex-wrap items-center justify-between xl:justify-end gap-3 pl-10 xl:pl-0 shrink-0">
          <div className="flex items-center gap-3 text-[12px] text-foreground">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={node.indexConfig.enabled}
                onChange={(e) =>
                  onUpdateLineageRef(node.id, {
                    indexConfig: {
                      ...node.indexConfig,
                      enabled: e.target.checked,
                    },
                  })
                }
                className="accent-primary rounded cursor-pointer"
              />
              <span>检索表</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={node.diaoxianConfig.enabled}
                onChange={(e) =>
                  onUpdateLineageRef(node.id, {
                    diaoxianConfig: {
                      ...node.diaoxianConfig,
                      enabled: e.target.checked,
                    },
                  })
                }
                className="accent-primary rounded cursor-pointer"
              />
              <span>吊线图</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={node.shixiConfig.enabled}
                onChange={(e) =>
                  onUpdateLineageRef(node.id, {
                    shixiConfig: {
                      ...node.shixiConfig,
                      enabled: e.target.checked,
                    },
                  })
                }
                className="accent-primary rounded cursor-pointer"
              />
              <span>谱系表</span>
            </label>
          </div>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setSettingsNode(node)}
              className="h-7 px-2 text-[12px] gap-1"
            >
              <Settings2 size={12} />
              <span>更多设置</span>
            </Button>

            <button
              type="button"
              disabled={index === 0}
              onClick={() =>
                onMoveNode(sectionCode, parentChapterId, node.id, 'up')
              }
              title="上移"
              aria-label="上移谱系条目"
              className="w-7 h-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
            >
              <ArrowUp size={13} />
            </button>
            <button
              type="button"
              disabled={index === total - 1}
              onClick={() =>
                onMoveNode(sectionCode, parentChapterId, node.id, 'down')
              }
              title="下移"
              aria-label="下移谱系条目"
              className="w-7 h-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
            >
              <ArrowDown size={13} />
            </button>
            <button
              type="button"
              onClick={() =>
                setDeleteTarget({ id: node.id, title: node.totalTitle })
              }
              title="删除"
              aria-label={`删除 ${node.totalTitle}`}
              className="w-7 h-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
            >
              <Trash2 size={13} />
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderLeafNode = (
    sectionCode: CatalogSectionCode,
    node: CatalogLeafNode,
    index: number,
    total: number,
    parentChapterId?: string,
  ) =>
    node.nodeType === 'article'
      ? renderArticleCard(sectionCode, node, index, total, parentChapterId)
      : renderLineageCard(sectionCode, node, index, total, parentChapterId);

  const renderNode = (
    sectionCode: CatalogSectionCode,
    node: CatalogNode,
    index: number,
    total: number,
  ) => {
    if (node.nodeType === 'chapter') {
      const ch = node as CatalogChapterNode;
      return (
        <div
          key={ch.id}
          className="rounded-lg border border-border/75 bg-[var(--surface-subtle)]/50 p-3 space-y-2"
        >
          <div className="flex items-center justify-between gap-2 text-[13px] font-medium text-foreground">
            <div className="flex items-center gap-1.5">
              <FolderOpen size={14} className="text-muted-foreground" />
              <span>{ch.title}</span>
              <span className="text-[11px] text-muted-foreground font-normal tabular-nums">
                ({ch.children.length})
              </span>
            </div>
            {ch.children.length === 0 && (
              <button
                type="button"
                onClick={() => setDeleteTarget({ id: ch.id, title: ch.title })}
                title="删除空章节"
                className="w-6 h-6 rounded flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
              >
                <Trash2 size={12} />
              </button>
            )}
          </div>
          {ch.children.length > 0 && (
            <div className="space-y-2 pl-2">
              {ch.children.map((child, cIdx) =>
                renderLeafNode(sectionCode, child, cIdx, ch.children.length, ch.id),
              )}
            </div>
          )}
        </div>
      );
    }

    return renderLeafNode(sectionCode, node, index, total);
  };

  return (
    <div className="flex-1 min-w-0 overflow-y-auto px-5 py-5 space-y-4">
      {SECTION_ORDER.map((code) => {
        const section = book.sections[code];
        const meta = SECTION_META[code];
        const isActive = activeSection === code;
        const isCollapsed = Boolean(section.collapsed);

        return (
          <section
            key={code}
            onClick={() => onSelectSection(code)}
            className={`rounded-xl border bg-card transition-colors ${
              isActive
                ? 'border-primary/45 ring-1 ring-primary/15 shadow-2xs'
                : 'border-border/80 hover:border-border'
            }`}
          >
            {/* 部类标题栏 */}
            <div className="px-4 py-3 flex items-center justify-between gap-3 border-b border-border/60">
              <div className="flex items-baseline gap-2 min-w-0 flex-wrap">
                <h2
                  className={`text-[14px] font-semibold tracking-tight ${
                    isActive ? 'text-primary' : 'text-foreground'
                  }`}
                >
                  {meta.title}
                </h2>
                <span className="text-[12px] text-muted-foreground truncate">
                  {meta.tips}
                </span>
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  {section.items.length} 项
                </span>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleSectionCollapsed(code);
                }}
                className="inline-flex items-center gap-1 text-[12px] text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0"
              >
                <span>{isCollapsed ? '展开' : '收起'}</span>
                {isCollapsed ? (
                  <ChevronDown size={14} />
                ) : (
                  <ChevronUp size={14} />
                )}
              </button>
            </div>

            {/* 条目卡片流 */}
            {!isCollapsed && (
              <div className="p-3.5 space-y-2.5">
                {section.items.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border/80 bg-[var(--surface-subtle)]/40 py-6 px-4 text-center text-[12px] text-muted-foreground">
                    暂无条目，可从右侧「
                    {code === 'lineage' ? '谱系分支' : '谱文'}
                    」直接点选加入
                  </div>
                ) : (
                  section.items.map((node, idx) =>
                    renderNode(code, node, idx, section.items.length),
                  )
                )}
              </div>
            )}
          </section>
        );
      })}

      <LineageSettingsModal
        open={Boolean(settingsNode)}
        node={settingsNode}
        onClose={() => setSettingsNode(null)}
        onSave={(updates) => {
          if (!settingsNode) return;
          onUpdateLineageRef(settingsNode.id, updates);
          setSettingsNode(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`移出「${deleteTarget?.title ?? ''}」`}
        description="仅从当前谱书目录中移除该条目，不会删除原始谱文或谱系人物。"
        confirmLabel="确认移除"
        danger
        onConfirm={() => {
          if (deleteTarget) onRemoveNode(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
