import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { PersonAttributeKind } from '@yunpu/shared';
import { FormSelect } from '@/components/ui/form-select';
import { cn } from '../../../lib/utils';
import { formatGenealogyPlace } from '../../place-input';
import type {
  CreatePersonAttributeInput,
  PersonAddressDto,
  PersonAttributeDto,
  UpdatePersonAttributeInput,
} from '../api';
import type { PersonAliasRecord } from '../types';
import {
  formatAliasItemDisplayName,
  formatAliasItemRomanized,
} from '../utils/personAliases';
import { ADDRESS_KIND_LABELS } from './PersonAddressModal';

const ATTRIBUTE_KIND_LABELS: Record<PersonAttributeKind, string> = {
  id_card: '身份证号',
  passport: '护照号',
  phone: '手机号',
  wechat: '微信号',
  email: '电子邮箱',
  occupation: '职业',
  education_level: '学历',
  clan_code: '族谱编号',
  ethnicity: '民族',
  religion: '宗教信仰',
  custom: '自定义',
};

const ATTRIBUTE_KIND_OPTIONS = Object.entries(ATTRIBUTE_KIND_LABELS) as Array<
  [PersonAttributeKind, string]
>;

type AddKindChoice = '__alias__' | '__address__' | PersonAttributeKind;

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
  onCreateAddress: () => void;
  onEditAddress: (address: PersonAddressDto) => void;
  onToggleReveal: (attributeId: string) => Promise<void>;
  onCreateAttribute: (payload: CreatePersonAttributeInput) => Promise<unknown>;
  onUpdateAttribute: (
    attributeId: string,
    payload: UpdatePersonAttributeInput,
  ) => Promise<unknown>;
  onDeleteAttribute: (attributeId: string) => Promise<unknown>;
}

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
  onCreateAddress,
  onEditAddress,
  onToggleReveal,
  onCreateAttribute,
  onUpdateAttribute,
  onDeleteAttribute,
}) => {
  const [adding, setAdding] = useState(false);
  const [addKind, setAddKind] = useState<AddKindChoice>('phone');
  const [newLabel, setNewLabel] = useState('');
  const [newValue, setNewValue] = useState('');
  const [savingNew, setSavingNew] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editValue, setEditValue] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleSelectAddKind = (choice: AddKindChoice) => {
    if (choice === '__alias__') {
      setAdding(false);
      onCreateAlias();
      return;
    }
    if (choice === '__address__') {
      setAdding(false);
      onCreateAddress();
      return;
    }
    setAddKind(choice);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (addKind === '__alias__' || addKind === '__address__') return;
    const trimmedVal = newValue.trim();
    if (!trimmedVal) return;
    if (addKind === 'custom' && !newLabel.trim()) return;
    setSavingNew(true);
    try {
      await onCreateAttribute({
        kind: addKind,
        label: newLabel.trim() || undefined,
        value: trimmedVal,
      });
      setNewLabel('');
      setNewValue('');
      setAdding(false);
    } finally {
      setSavingNew(false);
    }
  };

  const startEdit = (attr: PersonAttributeDto) => {
    setEditingId(attr.id);
    setEditLabel(attr.label ?? '');
    setEditValue(attr.isEncrypted ? '' : (attr.valuePlain ?? ''));
  };

  const handleEditSubmit = async (
    e: React.FormEvent,
    attr: PersonAttributeDto,
  ) => {
    e.preventDefault();
    const payload: UpdatePersonAttributeInput = {};
    const trimmedLabel = editLabel.trim();
    if (trimmedLabel !== (attr.label ?? '')) {
      payload.label = trimmedLabel || null;
    }
    const trimmedVal = editValue.trim();
    if (trimmedVal && (attr.isEncrypted || trimmedVal !== attr.valuePlain)) {
      payload.value = trimmedVal;
    }
    if (Object.keys(payload).length === 0) {
      setEditingId(null);
      return;
    }
    setSavingEdit(true);
    try {
      await onUpdateAttribute(attr.id, payload);
      setEditingId(null);
    } finally {
      setSavingEdit(false);
    }
  };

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
            onClick={() => {
              if (!projectId) {
                onCreateAlias();
                return;
              }
              setAdding((v) => !v);
            }}
            className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded text-[13px] font-medium text-primary hover:bg-[var(--surface-active)] transition-colors cursor-pointer"
          >
            <Plus size={13} aria-hidden="true" />
            <span>{adding ? '取消' : '新增'}</span>
          </button>
        )}
      </div>

      <div
        data-state={collapsed ? 'closed' : 'open'}
        className="yp-accordion-grid"
      >
        <div className="yp-accordion-inner">
          <div className="mt-2">
            {adding && projectId && (
              <form
                onSubmit={(e) => void handleCreateSubmit(e)}
                className="mb-2.5 p-2.5 rounded-lg border border-border bg-[var(--surface-subtle)]"
              >
                <div className="flex items-center gap-2">
                  <FormSelect
                    aria-label="属性类型"
                    size="sm"
                    value={addKind}
                    onValueChange={(val) =>
                      handleSelectAddKind(val as AddKindChoice)
                    }
                    className="w-auto min-w-[96px] shrink-0"
                    options={[
                      { value: '__alias__', label: '别名…' },
                      { value: '__address__', label: '地址…' },
                      ...ATTRIBUTE_KIND_OPTIONS.map(([val, label]) => ({
                        value: val,
                        label,
                      })),
                    ]}
                  />
                  {addKind === 'custom' && (
                    <input
                      type="text"
                      required
                      value={newLabel}
                      onChange={(e) => setNewLabel(e.target.value)}
                      className="w-28 h-8 rounded-md border border-border bg-card px-2 text-[13px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  )}
                  <input
                    type="text"
                    required
                    value={newValue}
                    onChange={(e) => setNewValue(e.target.value)}
                    className="flex-1 min-w-0 h-8 rounded-md border border-border bg-card px-2.5 text-[13px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <button
                    type="submit"
                    disabled={
                      savingNew ||
                      !newValue.trim() ||
                      (addKind === 'custom' && !newLabel.trim())
                    }
                    className="h-8 px-3 rounded-md bg-primary text-primary-foreground text-[12px] font-medium disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    保存
                  </button>
                </div>
              </form>
            )}

            {totalCount === 0 && !adding ? (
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
                  const isEditing = editingId === attr.id;
                  const label =
                    attr.label?.trim() || ATTRIBUTE_KIND_LABELS[attr.kind];

                  if (isEditing) {
                    return (
                      <form
                        key={attr.id}
                        onSubmit={(e) => void handleEditSubmit(e, attr)}
                        className="p-2 rounded-lg border border-border bg-[var(--surface-subtle)] flex items-center gap-2 my-1"
                      >
                        <span className="text-[12px] text-muted-foreground shrink-0">
                          {label}
                        </span>
                        <input
                          type="text"
                          autoFocus
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          className="flex-1 min-w-0 h-7 rounded border border-border bg-card px-2 text-[13px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        />
                        <button
                          type="submit"
                          disabled={savingEdit}
                          className="h-7 px-2.5 rounded bg-primary text-primary-foreground text-[12px] font-medium cursor-pointer shrink-0"
                        >
                          保存
                        </button>
                        <button
                          type="button"
                          aria-label="删除"
                          onClick={() => {
                            setEditingId(null);
                            void onDeleteAttribute(attr.id);
                          }}
                          className="w-7 h-7 rounded flex items-center justify-center text-muted-foreground hover:text-destructive cursor-pointer shrink-0"
                        >
                          <Trash2 size={13} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label="取消"
                          onClick={() => setEditingId(null)}
                          className="w-7 h-7 rounded flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
                        >
                          <X size={13} aria-hidden="true" />
                        </button>
                      </form>
                    );
                  }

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
                        onClick={() => startEdit(attr)}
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
