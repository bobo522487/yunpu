import React, { useMemo } from 'react';
import { ChevronRight, Eye, EyeOff, Layers } from 'lucide-react';
import { InspectorSection } from '@/components/ui/inspector-primitives';
import {
  hasCanvasComponentStyleOverride,
  isCanvasComponentHideable,
  isCanvasComponentHidden,
  listCanvasComponentSpecs,
  readCanvasComponentText,
  type CanvasComponentSpec,
} from '../domain/bookCanvasComponentRegistry';
import type { BookWorkspaceTarget } from '../domain/bookWorkspaceSelection';
import type { BookLayoutConfig, BookRecord } from '../types';

export interface BookPageComponentListProps {
  target: BookWorkspaceTarget;
  book: BookRecord;
  layout: BookLayoutConfig;
  resolvedHall: string;
  canWrite: boolean;
  onSelectComponent: (componentId: string) => void;
  onToggleVisibility?: (componentId: string, visible: boolean) => void;
}

const FLOW_ARTICLE_COMPONENTS: ReadonlyArray<{
  id: string;
  label: string;
  roleLabel: '起首页' | '续页' | '全篇';
  description: string;
}> = [
  {
    id: 'article.title',
    label: '篇首大标题',
    roleLabel: '起首页',
    description: '仅在第 1 页起首页展示，支持在「页面」页签修改入册显示名。',
  },
  {
    id: 'article.author',
    label: '署名与日期行',
    roleLabel: '起首页',
    description: '读取谱文作者元数据，仅在起首页标题下方展示。',
  },
  {
    id: 'article.body',
    label: '正文流',
    roleLabel: '全篇',
    description: '自动跨页流排；可在「页面」页签微调字号与行距收拢末页孤行。',
  },
  {
    id: 'article.header_banxin',
    label: '书眉 / 版心鱼尾',
    roleLabel: '续页',
    description: '第 2 页起自动承接当前篇名（横排走书眉，古籍竖排走中缝版心）。',
  },
  {
    id: 'article.page_number',
    label: '页码',
    roleLabel: '全篇',
    description: '随全书编排自动连续编号并回填总目。',
  },
];

function getSpecPrefixesForTarget(target: BookWorkspaceTarget): string[] {
  if (target.kind === 'front_matter') {
    if (target.pageKey === 'cover') return ['cover.'];
    if (target.pageKey === 'title_page') return ['title_page.', 'copyright.'];
    if (target.pageKey === 'copyright') return ['copyright.', 'title_page.'];
    if (target.pageKey === 'back_cover') return ['back_cover.'];
  }
  if (target.kind === 'toc') return ['interior.toc', 'interior.header'];
  if (target.kind === 'index') return ['interior.index', 'interior.header'];
  if (target.kind === 'article') return ['interior.article', 'interior.header'];
  if (
    target.kind === 'lineage_node' ||
    target.kind === 'lineage_tree' ||
    target.kind === 'lineage_table'
  ) {
    return ['interior.lineage', 'interior.header'];
  }
  return [];
}

/**
 * 右侧「组件」Tab 在未选中单个组件时的当前页组件清单（ADR-0204）：
 * 展示本页所有可编辑组件，支持显隐小眼睛一键找回隐藏字段，点击直达单组件属性编辑。
 */
export const BookPageComponentList: React.FC<BookPageComponentListProps> = ({
  target,
  book,
  layout,
  resolvedHall,
  canWrite,
  onSelectComponent,
  onToggleVisibility,
}) => {
  const specs = useMemo<CanvasComponentSpec[]>(() => {
    const prefixes = getSpecPrefixesForTarget(target);
    if (prefixes.length === 0) return [];
    const all = listCanvasComponentSpecs();
    return all.filter((spec) =>
      prefixes.some((prefix) => spec.id.startsWith(prefix)),
    );
  }, [target]);

  if (target.kind === 'article') {
    return (
      <div
        data-testid="book-article-role-component-list"
        className="flex-1 overflow-y-auto px-4 py-4 pb-16 bg-white dark:bg-background"
      >
        <InspectorSection title={`流式篇目组件 (${FLOW_ARTICLE_COMPONENTS.length})`}>
          <p className="text-xs text-muted-foreground leading-relaxed mb-2.5">
            长谱文按「起首页 / 续页」角色统一套用版式，不做单页独立偏移，确保增删正文后排版不错位。
          </p>
          <div className="space-y-1.5">
            {FLOW_ARTICLE_COMPONENTS.map((item) => (
              <div
                key={item.id}
                data-testid={`book-article-component-row-${item.id}`}
                className="rounded-lg border border-border/75 bg-background px-2.5 py-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12.5px] font-medium text-foreground">
                    {item.label}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-xs font-medium shrink-0 ${
                      item.roleLabel === '起首页'
                        ? 'bg-primary/10 text-primary'
                        : item.roleLabel === '续页'
                          ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                          : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {item.roleLabel}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                  {item.description}
                </p>
              </div>
            ))}
          </div>
        </InspectorSection>
      </div>
    );
  }

  if (specs.length === 0) {
    return (
      <div
        data-testid="book-page-component-list-empty"
        className="flex-1 overflow-y-auto px-4 py-8 text-center space-y-2"
      >
        <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg bg-muted text-muted-foreground">
          <Layers size={16} aria-hidden="true" />
        </div>
        <p className="text-[13px] font-medium text-foreground">
          当前页面暂无独立可配置组件
        </p>
        <p className="text-[12px] text-muted-foreground leading-relaxed">
          点击画布中的文本或区块，或切回「页面」标签调整本页版式属性。
        </p>
      </div>
    );
  }

  return (
    <div
      data-testid="book-page-component-list"
      className="flex-1 overflow-y-auto px-4 py-4 pb-16 bg-white dark:bg-background"
    >
      <InspectorSection title={`本页组件 (${specs.length})`}>
        <p className="text-[11.5px] text-muted-foreground leading-relaxed mb-2">
          点击任意组件即可在画布高亮并调整文案与字形；被隐藏的组件可点右侧眼睛恢复。
        </p>
        <div className="space-y-1">
          {specs.map((spec) => {
            const hidden = isCanvasComponentHidden(spec, layout);
            const hideable = isCanvasComponentHideable(spec);
            const hasOverride = hasCanvasComponentStyleOverride(spec, layout);
            const previewText = spec.textBinding
              ? readCanvasComponentText(spec, book, layout, resolvedHall)
              : '';
            const isEditable = spec.category === 'front_matter_field';

            return (
              <div
                key={spec.id}
                data-testid={`book-component-list-row-${spec.id}`}
                className={`group flex items-center gap-1.5 rounded-lg border px-2.5 py-2 transition-colors ${
                  hidden
                    ? 'border-border/50 bg-muted/30 opacity-75'
                    : 'border-border/75 bg-background hover:border-primary/45 hover:bg-primary/[0.03]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (isEditable) onSelectComponent(spec.id);
                  }}
                  className={`flex-1 min-w-0 flex items-center justify-between gap-2 text-left ${
                    isEditable ? 'cursor-pointer' : 'cursor-default'
                  }`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-[12.5px] font-medium text-foreground">
                      <span className="truncate">{spec.label}</span>
                      {hasOverride && (
                        <span
                          title="已自定义样式覆盖"
                          className="h-1.5 w-1.5 rounded-full bg-primary shrink-0"
                        />
                      )}
                      {hidden && (
                        <span className="rounded bg-muted px-1 py-0.5 text-xs font-normal text-muted-foreground shrink-0">
                          已隐藏
                        </span>
                      )}
                    </span>
                    {spec.textBinding && (
                      <span className="block truncate text-[11.5px] text-muted-foreground mt-0.5">
                        {previewText.trim() || '未填写'}
                      </span>
                    )}
                  </span>
                  {isEditable && (
                    <ChevronRight
                      size={13}
                      className="shrink-0 text-muted-foreground group-hover:text-primary transition-colors"
                      aria-hidden="true"
                    />
                  )}
                </button>

                {hideable && canWrite && onToggleVisibility && (
                  <button
                    type="button"
                    data-testid={`book-component-visibility-btn-${spec.id}`}
                    aria-label={hidden ? `显示${spec.label}` : `隐藏${spec.label}`}
                    title={hidden ? '显示该组件' : '隐藏该组件'}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleVisibility(spec.id, hidden);
                    }}
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                  >
                    {hidden ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </InspectorSection>
    </div>
  );
};
