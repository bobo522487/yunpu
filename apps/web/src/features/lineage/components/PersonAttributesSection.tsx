import React from 'react';
import { ChevronDown, Eye, EyeOff, Plus } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { formatGenealogyPlace } from '../../place-input';
import type {
  PersonAddressDto,
  PersonAttributeDto,
} from '../api';
import type { RevealedAttributeEntry } from '../domain/personDetail';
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
  readOnly?: boolean;
  isSelfBound?: boolean;
  revealed?: Record<string, RevealedAttributeEntry>;
  revealingId?: string | null;
  nowMs?: number;
  onToggleReveal?: (attributeId: string) => Promise<boolean>;
}

/**
 * 人物「属性」段落（ADR-0053 / ADR-0054）：
 * 与「事实」保持完全一致的纯只读列表 + 单一弹窗录入范式，
 * 行末无多余悬浮图标按钮，点击任意条目直接打开弹窗编辑；
 * 只读查看者（viewer）不可编辑，仅已绑定的本人节点支持原地查看敏感字段明文（ADR-0077）。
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
  readOnly = false,
  isSelfBound = false,
  revealed,
  revealingId = null,
  nowMs = 0,
  onToggleReveal,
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

        {!collapsed && !readOnly && (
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
                  const inner = (
                    <>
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
                    </>
                  );
                  if (readOnly) {
                    return (
                      <div
                        key={item.id || `alias-${idx}`}
                        data-testid="other-info-alias-item"
                        className="w-full flex items-baseline gap-3 text-left rounded-md px-2.5 py-1.5"
                      >
                        {inner}
                      </div>
                    );
                  }
                  return (
                    <button
                      key={item.id || `alias-${idx}`}
                      type="button"
                      data-testid="other-info-alias-item"
                      aria-haspopup="dialog"
                      onClick={() => onEditAlias(item, idx)}
                      className="w-full flex items-baseline gap-3 text-left rounded-md px-2.5 py-1.5 hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {inner}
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
                  const inner = (
                    <>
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
                    </>
                  );
                  if (readOnly) {
                    return (
                      <div
                        key={addr.id}
                        className="w-full flex items-baseline gap-3 text-left rounded-md px-2.5 py-1.5"
                      >
                        {inner}
                      </div>
                    );
                  }
                  return (
                    <button
                      key={addr.id}
                      type="button"
                      aria-haspopup="dialog"
                      onClick={() => onEditAddress(addr)}
                      className="w-full flex items-baseline gap-3 text-left rounded-md px-2.5 py-1.5 hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {inner}
                    </button>
                  );
                })}

                {attributes.map((attr) => {
                  const label = resolveAttributeDisplayLabel(
                    attr.kind,
                    attr.label,
                  );
                  const revealedEntry = revealed?.[attr.id];
                  const displayValue = revealedEntry
                    ? revealedEntry.value
                    : (attr.valuePlain ?? '');

                  if (readOnly) {
                    const canRevealSelf = Boolean(
                      isSelfBound && attr.isEncrypted && onToggleReveal,
                    );
                    const isRevealing = revealingId === attr.id;
                    return (
                      <div
                        key={attr.id}
                        className="w-full flex items-baseline gap-3 text-left rounded-md px-2.5 py-1.5"
                      >
                        <span className="w-22 shrink-0 text-[13px] text-muted-foreground truncate">
                          {label}
                        </span>
                        <span className="min-w-0 flex-1 text-[14px] text-foreground break-all tabular-nums flex items-center justify-between gap-2">
                          <span>
                            {displayValue}
                            {revealedEntry && nowMs > 0 && (
                              <span className="ml-1.5 text-[11px] text-primary">
                                ({Math.max(1, Math.ceil((revealedEntry.expiresAt - nowMs) / 1000))}s)
                              </span>
                            )}
                          </span>
                          {canRevealSelf && (
                            <button
                              type="button"
                              disabled={isRevealing}
                              onClick={() => void onToggleReveal?.(attr.id)}
                              aria-label={revealedEntry ? '隐藏明文' : '查看明文'}
                              className="inline-flex items-center gap-1 shrink-0 text-[12px] text-primary hover:underline cursor-pointer disabled:opacity-50"
                            >
                              {revealedEntry ? (
                                <>
                                  <EyeOff size={12} aria-hidden="true" />
                                  <span>隐藏</span>
                                </>
                              ) : (
                                <>
                                  <Eye size={12} aria-hidden="true" />
                                  <span>{isRevealing ? '解密中…' : '查看明文'}</span>
                                </>
                              )}
                            </button>
                          )}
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
