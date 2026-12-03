import React from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { formatGenealogyPlace } from '../../place-input';
import type {
  PersonAddressDto,
  PersonAttributeDto,
} from '../api';
import type { PersonAliasRecord } from '../types';
import {
  formatAliasItemDisplayName,
  formatAliasItemRomanized,
} from '../utils/personAliases';
import {
  ADDRESS_KIND_LABELS,
  resolveAttributeDisplayLabel,
} from '../utils/personAttributes';

interface PersonAttributesSectionProps {
  aliasItems: PersonAliasRecord[];
  addresses: PersonAddressDto[];
  attributes: PersonAttributeDto[];
  collapsed: boolean;
  onToggleCollapse: () => void;
  onCreate: () => void;
  onEditAlias: (item: PersonAliasRecord, index: number) => void;
  onEditAddress: (address: PersonAddressDto) => void;
  onEditAttribute: (attribute: PersonAttributeDto) => void;
}

/**
 * 人物「属性」段落（ADR-0053 / ADR-0054）：
 * 与「事实」保持完全一致的纯只读列表 + 单一弹窗录入范式，
 * 行末无多余悬浮图标按钮，点击任意条目直接打开弹窗编辑。
 */
export const PersonAttributesSection: React.FC<
  PersonAttributesSectionProps
> = ({
  aliasItems,
  addresses,
  attributes,
  collapsed,
  onToggleCollapse,
  onCreate,
  onEditAlias,
  onEditAddress,
  onEditAttribute,
}) => {
  const totalCount = aliasItems.length + addresses.length + attributes.length;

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

        {!collapsed && (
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
                {aliasItems.map((item, idx) => {
                  const aliasName = formatAliasItemDisplayName(item);
                  const aliasPinyin = formatAliasItemRomanized(item);
                  return (
                    <button
                      key={item.id || `alias-${idx}`}
                      type="button"
                      data-testid="other-info-alias-item"
                      aria-haspopup="dialog"
                      onClick={() => onEditAlias(item, idx)}
                      className="w-full flex items-baseline gap-3 text-left rounded-md px-2.5 py-1.5 hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="w-22 shrink-0 text-[13px] text-muted-foreground truncate">
                        {item.type || '别名'}
                      </span>
                      <span className="min-w-0 flex-1 text-[14px] text-foreground break-words">
                        <span>{aliasName}</span>
                        {aliasPinyin && (
                          <span className="ml-1.5 text-[13px] text-muted-foreground">
                            {aliasPinyin}
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}

                {addresses.map((addr) => {
                  const placeText = addr.place
                    ? formatGenealogyPlace(addr.place).trim()
                    : '';
                  const summary = [placeText, addr.streetLine?.trim()]
                    .filter(Boolean)
                    .join(' ');
                  return (
                    <button
                      key={addr.id}
                      type="button"
                      aria-haspopup="dialog"
                      onClick={() => onEditAddress(addr)}
                      className="w-full flex items-baseline gap-3 text-left rounded-md px-2.5 py-1.5 hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="w-22 shrink-0 text-[13px] text-muted-foreground truncate">
                        {ADDRESS_KIND_LABELS[addr.kind]}
                      </span>
                      <span className="min-w-0 flex-1 text-[14px] text-foreground break-words">
                        {summary || '未填写'}
                        {addr.isPrimary && (
                          <span className="ml-1.5 text-[12px] text-primary">
                            主
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}

                {attributes.map((attr) => {
                  const label = resolveAttributeDisplayLabel(
                    attr.kind,
                    attr.label,
                  );
                  const displayValue = attr.valuePlain ?? '';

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
                      <span className="min-w-0 flex-1 text-[14px] text-foreground break-all tabular-nums">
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
