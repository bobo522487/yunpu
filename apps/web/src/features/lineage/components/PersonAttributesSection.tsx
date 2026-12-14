import React from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { cn } from '../../../lib/utils';
import type { PersonAttributeDto } from '../api';
import { resolveAttributeDisplayLabel } from '../utils/personAttributes';

interface PersonAttributesSectionProps {
  attributes: PersonAttributeDto[];
  collapsed: boolean;
  onToggleCollapse: () => void;
  onCreate: () => void;
  onEditAttribute: (attribute: PersonAttributeDto) => void;
  readOnly?: boolean;
}

/**
 * 人物「属性」段落（ADR-0086 6 段式第 ② 段）：
 * 仅展示 7 种人物属性（学历、职业、手机、微信、邮箱、地址、其他），
 * 名号别称回归 [基本] 段落；敏感属性由后端按 visibility=editors_only 角色过滤。
 */
export const PersonAttributesSection: React.FC<
  PersonAttributesSectionProps
> = ({
  attributes,
  collapsed,
  onToggleCollapse,
  onCreate,
  onEditAttribute,
  readOnly = false,
}) => {
  const totalCount = attributes.length;

  if (readOnly && totalCount === 0) {
    return null;
  }

  return (
    <section
      data-testid="section-card-attributes"
      className="px-6 py-4 border-b border-border/60"
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={!collapsed}
          onClick={onToggleCollapse}
          className="inline-flex items-center gap-1.5 yp-h3 text-foreground hover:text-primary transition-colors cursor-pointer"
        >
          <ChevronDown
            size={15}
            aria-hidden="true"
            className={cn(
              'text-muted-foreground transition-transform duration-[var(--motion-fast)]',
              collapsed ? '-rotate-90' : '',
            )}
          />
          <span>属性</span>
          {collapsed && totalCount > 0 && (
            <span className="text-[12px] font-mono font-normal text-muted-foreground tabular-nums">
              {totalCount}
            </span>
          )}
        </button>

        {!readOnly && (
          <button
            type="button"
            aria-label="新增属性"
            aria-haspopup="dialog"
            onClick={onCreate}
            className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded text-[13px] font-medium text-primary hover:bg-[var(--surface-active)] transition-colors cursor-pointer"
          >
            <Plus size={13} aria-hidden="true" />
            <span>新增</span>
          </button>
        )}
      </div>

      <div
        data-state={collapsed ? 'closed' : 'open'}
        className="yp-accordion-grid"
      >
        <div className="yp-accordion-inner">
          <div className="mt-2">
            {totalCount === 0 ? (
              <div className="text-[14px] text-placeholder py-0.5">暂无</div>
            ) : (
              <div className="space-y-0.5">
                {attributes.map((attr) => {
                  const label = resolveAttributeDisplayLabel(
                    attr.kind,
                    attr.label,
                  );
                  const displayValue = attr.valuePlain ?? '';

                  if (readOnly) {
                    return (
                      <div
                        key={attr.id}
                        className="w-full flex items-baseline gap-3 text-left rounded-md px-2.5 py-1.5"
                      >
                        <span className="w-22 shrink-0 text-[13px] text-muted-foreground truncate">
                          {label}
                        </span>
                        <span className="min-w-0 flex-1 text-[14px] text-foreground break-words tabular-nums">
                          {displayValue}
                        </span>
                      </div>
                    );
                  }

                  return (
                    <button
                      key={attr.id}
                      type="button"
                      aria-haspopup="dialog"
                      onClick={() => onEditAttribute(attr)}
                      className="w-full flex items-baseline gap-3 text-left rounded-md px-2.5 py-1.5 hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="w-22 shrink-0 text-[13px] text-muted-foreground truncate">
                        {label}
                      </span>
                      <span className="min-w-0 flex-1 text-[14px] text-foreground break-words tabular-nums">
                        {displayValue}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
