import React from 'react';
import { ChevronDown, ChevronUp, MapPin, Pencil, Plus } from 'lucide-react';
import type { PersonAddressKind } from '@yunpu/shared';
import { formatGenealogyDate } from '../../date-input';
import type { GenealogyDate } from '../../date-input/date.types';
import { formatGenealogyPlace } from '../../place-input';
import type { PersonAddressDto } from '../api';
import { VisibilityBadge } from './VisibilityControls';

export const ADDRESS_KIND_LABELS: Record<PersonAddressKind, string> = {
  ancestral: '祖籍地',
  current: '现居地',
  hukou: '户籍地',
  mailing: '通讯地址',
  work: '工作地址',
  other: '其他地址',
};

interface PersonAddressesSectionProps {
  addresses: PersonAddressDto[];
  loading?: boolean;
  expanded: boolean;
  onToggleExpand: () => void;
  onCreateAddress: () => void;
  onEditAddress: (address: PersonAddressDto) => void;
}

export const PersonAddressesSection: React.FC<PersonAddressesSectionProps> = ({
  addresses,
  loading = false,
  expanded,
  onToggleExpand,
  onCreateAddress,
  onEditAddress,
}) => {
  return (
    <section
      data-testid="section-card-addresses"
      className="px-5 py-4"
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={onToggleExpand}
          className="flex items-center gap-1.5 text-left py-1 rounded text-[14px] font-semibold text-foreground hover:text-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span>地址记录</span>
          <span className="text-[12px] font-mono font-medium text-muted-foreground tabular-nums">
            ({addresses.length})
          </span>
          {expanded ? (
            <ChevronUp
              size={14}
              className="text-muted-foreground"
              aria-hidden="true"
            />
          ) : (
            <ChevronDown
              size={14}
              className="text-muted-foreground"
              aria-hidden="true"
            />
          )}
        </button>

        <button
          type="button"
          aria-label="新增地址记录"
          aria-haspopup="dialog"
          onClick={onCreateAddress}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[13px] font-semibold text-primary hover:bg-[var(--surface-active)] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus size={14} aria-hidden="true" />
          <span>新增</span>
        </button>
      </div>

      {expanded && (
        <div className="mt-3">
          {loading ? (
            <p className="py-1 text-[12.5px] text-muted-foreground">加载中...</p>
          ) : addresses.length === 0 ? (
            <p className="py-1 text-[13px] text-muted-foreground leading-relaxed">
              暂无地址记录，可记录祖籍地、现居地或户籍地。
            </p>
          ) : (
            <ul className="divide-y divide-border/70">
              {addresses.map((addr) => {
                const placeText = addr.place
                  ? formatGenealogyPlace(addr.place).trim()
                  : '';
                const lineText = [placeText, addr.streetLine?.trim()]
                  .filter(Boolean)
                  .join(' ');
                const fromText = addr.validFrom
                  ? formatGenealogyDate(addr.validFrom as GenealogyDate).trim()
                  : '';
                const toText = addr.validTo
                  ? formatGenealogyDate(addr.validTo as GenealogyDate).trim()
                  : '';
                const periodText =
                  fromText || toText
                    ? `${fromText || '早年'} — ${toText || '至今'}`
                    : '';

                return (
                  <li
                    key={addr.id}
                    className="group py-2.5 first:pt-0.5 last:pb-0.5 flex items-start justify-between gap-2.5"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-muted text-foreground text-[12px] font-medium leading-none">
                          <MapPin size={11} aria-hidden="true" />
                          {ADDRESS_KIND_LABELS[addr.kind]}
                        </span>
                        {addr.isPrimary && (
                          <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary text-[11px] font-medium leading-none">
                            主地址
                          </span>
                        )}
                        <VisibilityBadge visibility={addr.visibility} />
                      </div>

                      <div className="text-[13px] text-foreground leading-relaxed break-words">
                        {lineText || '未填写详细地址'}
                      </div>

                      {(addr.postalCode || periodText) && (
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12px] text-muted-foreground tabular-nums">
                          {periodText && <span>{periodText}</span>}
                          {addr.postalCode && <span>邮编 {addr.postalCode}</span>}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      aria-haspopup="dialog"
                      aria-label={`编辑${ADDRESS_KIND_LABELS[addr.kind]}`}
                      onClick={() => onEditAddress(addr)}
                      className="w-8 h-8 rounded-full shrink-0 flex items-center justify-center text-muted-foreground opacity-70 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-[var(--surface-active)] hover:text-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Pencil size={13} aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
};
