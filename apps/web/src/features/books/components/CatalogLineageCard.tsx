import React from 'react';
import {
  GitFork,
  GripVertical,
  Link2,
  Settings2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FormSelect } from '@/components/ui/form-select';
import type { LineageGraphIndex } from '../../lineage/domain/lineageGraphIndex';
import { getPersonGeneration } from '../../lineage/utils/personDisplay';
import type { BookCatalogCommand } from '../domain/bookCatalog';
import type {
  CatalogLineageNode,
  CatalogSectionCode,
  DescendantScope,
} from '../types';
import { SortableRow } from './CatalogDnd';
import {
  CatalogItemActions,
  CatalogPageBadge,
  InlineEditableText,
} from './CatalogToolbar';

export interface CatalogLineageCardProps {
  projectId: string;
  sectionCode: CatalogSectionCode;
  node: CatalogLineageNode;
  index: number;
  total: number;
  parentChapterId?: string;
  pageRanges: Record<string, { start: number; end: number }>;
  graphIndexByChart: Record<string, LineageGraphIndex>;
  onCommand: (command: BookCatalogCommand) => void;
  onRequestPickLineageStart: (node: CatalogLineageNode) => void;
  onRequestPickLineageEnd: (node: CatalogLineageNode) => void;
  onOpenSettings: (node: CatalogLineageNode) => void;
  onRequestDelete: (id: string, title: string) => void;
}

export const CatalogLineageCard: React.FC<CatalogLineageCardProps> = ({
  projectId,
  sectionCode,
  node,
  index,
  total,
  parentChapterId,
  pageRanges,
  graphIndexByChart,
  onCommand,
  onRequestPickLineageStart,
  onRequestPickLineageEnd,
  onOpenSettings,
  onRequestDelete,
}) => {
  const resolveMemberGeneration = (chartId: string, personId?: string) => {
    if (!personId) return null;
    const idx = graphIndexByChart[`${projectId}::${chartId}`];
    if (!idx) return null;
    return getPersonGeneration(personId, idx);
  };

  const startGen = resolveMemberGeneration(node.chartId, node.startMemberId);
  const endGen = resolveMemberGeneration(node.chartId, node.endMemberId);
  const showEndPicker =
    node.descendantScope === 'member' ||
    node.descendantScope === 'member_inclusive';
  const showGenerationsInput = node.descendantScope === 'generations';

  return (
    <SortableRow
      id={node.id}
      data={{
        sectionCode,
        parentChapterId,
        nodeType: 'lineage',
        index,
      }}
    >
      {(handleProps) => (
        <div className="group rounded-lg border border-border/80 bg-[var(--surface-subtle)]/70 hover:bg-[var(--surface-hover)]/50 hover:border-border px-3 py-3 transition-colors">
          <div className="flex items-start gap-2.5">
            <button
              type="button"
              aria-label="拖拽排序"
              title="拖拽调整顺序或拖入章节"
              className="yp-touch-target mt-1 text-muted-foreground/50 hover:text-foreground cursor-grab active:cursor-grabbing shrink-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              {...handleProps}
            >
              <GripVertical size={14} />
            </button>

            <div className="mt-0.5 w-6 h-6 rounded-md bg-background border border-border/80 flex items-center justify-center text-primary shrink-0">
              <GitFork size={13} />
            </div>

            <div className="flex-1 min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                <div className="flex items-center gap-1 min-w-0">
                  <span className="text-[12px] text-muted-foreground shrink-0">
                    谱系标题：
                  </span>
                  <InlineEditableText
                    value={node.totalTitle}
                    onCommit={(next) =>
                      onCommand({
                        type: 'update_lineage_ref',
                        nodeId: node.id,
                        updates: { totalTitle: next },
                      })
                    }
                  />
                </div>
                <div className="flex items-center gap-1 min-w-0">
                  <span className="text-[12px] text-muted-foreground shrink-0">
                    支目标题：
                  </span>
                  <InlineEditableText
                    value={node.eyebrowTitle}
                    onCommit={(next) =>
                      onCommand({
                        type: 'update_lineage_ref',
                        nodeId: node.id,
                        updates: { eyebrowTitle: next },
                      })
                    }
                  />
                </div>
                <CatalogPageBadge nodeId={node.id} pageRanges={pageRanges} />
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px]">
                <div className="flex items-center gap-1 min-w-0">
                  <span className="text-muted-foreground shrink-0">
                    起始族人：
                  </span>
                  <button
                    type="button"
                    onClick={() => onRequestPickLineageStart(node)}
                    title="点击从右侧谱系分支重新选择起始族人"
                    className="inline-flex items-center gap-1 text-primary hover:underline underline-offset-2 font-medium cursor-pointer"
                  >
                    <span>
                      {startGen ? `[${startGen}世] ` : ''}
                      {node.startMemberName}
                    </span>
                    <Link2 size={12} />
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-muted-foreground shrink-0">
                    后代显示：
                  </span>
                  <FormSelect
                    value={node.descendantScope}
                    onValueChange={(nextScope) =>
                      onCommand({
                        type: 'update_lineage_ref',
                        nodeId: node.id,
                        updates: {
                          descendantScope: nextScope as DescendantScope,
                          ...(nextScope === 'generations' && !node.maxGenerations
                            ? { maxGenerations: 5 }
                            : {}),
                        },
                      })
                    }
                    options={[
                      { value: 'all', label: '显示全部后代' },
                      { value: 'member', label: '直到某位族人（不含）' },
                      {
                        value: 'member_inclusive',
                        label: '直到某位族人（包含）',
                      },
                      { value: 'generations', label: '按世数截断' },
                    ]}
                    className="h-7 min-w-[152px] text-[12px] px-2 bg-background"
                  />
                </div>

                {showEndPicker && (
                  <div className="flex items-center gap-1">
                    <span className="text-muted-foreground shrink-0">
                      结束族人：
                    </span>
                    <button
                      type="button"
                      onClick={() => onRequestPickLineageEnd(node)}
                      className="inline-flex items-center gap-1 px-2 h-7 rounded border border-border bg-background text-[12px] text-primary hover:border-primary/50 cursor-pointer"
                    >
                      <span>
                        {node.endMemberName
                          ? `${endGen ? `[${endGen}世] ` : ''}${node.endMemberName}`
                          : '点击选择族人'}
                      </span>
                      <Link2 size={12} />
                    </button>
                  </div>
                )}

                {showGenerationsInput && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-muted-foreground">最多显示</span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={node.maxGenerations ?? 5}
                      onChange={(e) => {
                        const n = Math.max(
                          1,
                          Math.min(50, Number(e.target.value) || 1),
                        );
                        onCommand({
                          type: 'update_lineage_ref',
                          nodeId: node.id,
                          updates: { maxGenerations: n },
                        });
                      }}
                      className="w-14 h-7 px-2 rounded border border-border bg-background text-[12px] text-foreground tabular-nums focus:outline-none focus:border-primary"
                    />
                    <span className="text-muted-foreground">世</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/50">
                <div className="flex flex-wrap items-center gap-4 text-[12px]">
                  <label className="inline-flex items-center gap-1.5 text-foreground cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={node.indexConfig.enabled}
                      onChange={(e) =>
                        onCommand({
                          type: 'update_lineage_ref',
                          nodeId: node.id,
                          updates: {
                            indexConfig: {
                              ...node.indexConfig,
                              enabled: e.target.checked,
                            },
                          },
                        })
                      }
                      className="h-3.5 w-3.5 accent-primary cursor-pointer"
                    />
                    <span>检索表</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-foreground cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={node.diaoxianConfig.enabled}
                      onChange={(e) =>
                        onCommand({
                          type: 'update_lineage_ref',
                          nodeId: node.id,
                          updates: {
                            diaoxianConfig: {
                              ...node.diaoxianConfig,
                              enabled: e.target.checked,
                            },
                          },
                        })
                      }
                      className="h-3.5 w-3.5 accent-primary cursor-pointer"
                    />
                    <span>吊线图</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-foreground cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={node.shixiConfig.enabled}
                      onChange={(e) =>
                        onCommand({
                          type: 'update_lineage_ref',
                          nodeId: node.id,
                          updates: {
                            shixiConfig: {
                              ...node.shixiConfig,
                              enabled: e.target.checked,
                            },
                          },
                        })
                      }
                      className="h-3.5 w-3.5 accent-primary cursor-pointer"
                    />
                    <span>谱系表</span>
                  </label>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => onOpenSettings(node)}
                  className="yp-touch-target h-7 px-2 gap-1 text-[12px] text-muted-foreground hover:text-primary"
                >
                  <Settings2 size={13} />
                  更多设置
                </Button>
              </div>
            </div>

            <CatalogItemActions
              index={index}
              total={total}
              moveUpLabel="上移谱系条目"
              moveDownLabel="下移谱系条目"
              deleteLabel={`删除 ${node.totalTitle}`}
              deleteTitle="删除"
              onMoveUp={() =>
                onCommand({
                  type: 'move_node',
                  sectionCode,
                  parentChapterId,
                  nodeId: node.id,
                  direction: 'up',
                })
              }
              onMoveDown={() =>
                onCommand({
                  type: 'move_node',
                  sectionCode,
                  parentChapterId,
                  nodeId: node.id,
                  direction: 'down',
                })
              }
              onDelete={() => onRequestDelete(node.id, node.totalTitle)}
            />
          </div>
        </div>
      )}
    </SortableRow>
  );
};
