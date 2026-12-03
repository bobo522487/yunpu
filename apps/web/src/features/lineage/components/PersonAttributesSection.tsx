import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  Plus,
} from 'lucide-react';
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
import { resolveAttributeDisplayLabel } from '../utils/personAttributes';
import { ADDRESS_KIND_LABELS } from './PersonAddressModal';

interface PersonAttributesSectionProps {
  projectId?: string;
  aliasItems: PersonAliasRecord[];
  addresses: PersonAddressDto[];
  attributes: PersonAttributeDto[];
  revealed: Record<string, { value: string; expiresAt: number }>;
  revealingId: string | null;
  nowMs: number;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onCreateAlias: () => void;
  onEditAlias: (item: PersonAliasRecord, index: number) => void;
  onEditAddress: (address: PersonAddressDto) => void;
  onCreateAttribute: () => void;
  onEditAttribute: (attribute: PersonAttributeDto) => void;
  onToggleReveal: (attributeId: string) => Promise<void>;
}

/**
 * 人物「属性」段落（ADR-0053）：
 * 与「事实」保持完全一致的纯只读列表 + 弹窗录入范式，
 * 抽屉内仅保留快捷查看明文与复制按钮。
 */
export const PersonAttributesSection: React.FC<
  PersonAttributesSectionProps
> = ({
  projectId,
  aliasItems,
  addresses,
  attributes,
  revealed,
  revealingId,
  nowMs,
  collapsed,
  onToggleCollapse,
  onCreateAlias,
  onEditAlias,
  onEditAddress,
  onCreateAttribute,
  onEditAttribute,
  onToggleReveal,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = async (id: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr));
      }, 1500);
    } catch {
      // ignore
    }
  };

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
            onClick={() => {
              if (!projectId) {
                onCreateAlias();
                return;
              }
              onCreateAttribute();
            }}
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
                  const revealedEntry = revealed[attr.id];
                  const remainingSec = revealedEntry
                    ? Math.max(
                        0,
                        Math.ceil((revealedEntry.expiresAt - nowMs) / 1000),
                      )
                    : 0;
                  const displayValue =
                    revealedEntry?.value ?? attr.valuePlain ?? '';

                  return (
                    <div
                      key={attr.id}
                      className="group flex items-center gap-2 rounded-md px-2.5 py-1.5 hover:bg-[var(--surface-hover)] transition-colors"
                    >
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        onClick={() => onEditAttribute(attr)}
                        className="flex-1 min-w-0 flex items-baseline gap-3 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                      >
                        <span className="w-22 shrink-0 text-[13px] text-muted-foreground truncate">
                          {label}
                        </span>
                        <span className="min-w-0 flex-1 text-[14px] text-foreground break-all tabular-nums">
                          {displayValue}
                          {revealedEntry && remainingSec > 0 && (
                            <span className="ml-2 text-[12px] font-mono text-muted-foreground">
                              {remainingSec}s
                            </span>
                          )}
                        </span>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                        {attr.isEncrypted && (
                          <button
                            type="button"
                            disabled={revealingId === attr.id}
                            onClick={() => void onToggleReveal(attr.id)}
                            title={revealedEntry ? '隐藏' : '查看明文'}
                            aria-label={revealedEntry ? '隐藏' : '查看明文'}
                            className="w-6 h-6 rounded flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                          >
                            {revealedEntry ? (
                              <EyeOff size={13} aria-hidden="true" />
                            ) : (
                              <Eye size={13} aria-hidden="true" />
                            )}
                          </button>
                        )}
                        {displayValue && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopy(attr.id, displayValue)
                            }
                            title="复制"
                            aria-label="复制"
                            className="w-6 h-6 rounded flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                          >
                            {copiedId === attr.id ? (
                              <Check
                                size={13}
                                className="text-emerald-600"
                                aria-hidden="true"
                              />
                            ) : (
                              <Copy size={13} aria-hidden="true" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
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
