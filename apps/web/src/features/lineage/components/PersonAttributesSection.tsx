import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { PersonAttributeKind, VisibilityLevel } from '@yunpu/shared';
import type {
  CreatePersonAttributeInput,
  PersonAttributeDto,
  UpdatePersonAttributeInput,
} from '../api';
import { VisibilityBadge, VisibilityPicker } from './VisibilityControls';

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
  custom: '自定义属性',
};

const SENSITIVE_OR_CONTACT_KINDS = new Set<PersonAttributeKind>([
  'id_card',
  'passport',
  'phone',
  'wechat',
  'email',
]);

const HARD_SENSITIVE_KINDS = new Set<PersonAttributeKind>([
  'id_card',
  'passport',
]);

const CONTACT_KIND_OPTIONS: PersonAttributeKind[] = [
  'id_card',
  'passport',
  'phone',
  'wechat',
  'email',
];

const PROFILE_KIND_OPTIONS: PersonAttributeKind[] = [
  'occupation',
  'education_level',
  'clan_code',
  'ethnicity',
  'religion',
  'custom',
];

function defaultVisibilityForKind(kind: PersonAttributeKind): VisibilityLevel {
  return SENSITIVE_OR_CONTACT_KINDS.has(kind) ? 'editors_only' : 'clan';
}

interface PersonAttributesSectionProps {
  attributes: PersonAttributeDto[];
  loading?: boolean;
  revealed: Record<string, { value: string; expiresAt: number }>;
  revealingId: string | null;
  nowMs: number;
  expanded: boolean;
  onToggleExpand: () => void;
  onToggleReveal: (attributeId: string) => Promise<void>;
  onCreate: (payload: CreatePersonAttributeInput) => Promise<unknown>;
  onUpdate: (
    attributeId: string,
    payload: UpdatePersonAttributeInput,
  ) => Promise<unknown>;
  onDelete: (attributeId: string) => Promise<unknown>;
}

export const PersonAttributesSection: React.FC<
  PersonAttributesSectionProps
> = ({
  attributes,
  loading = false,
  revealed,
  revealingId,
  nowMs,
  expanded,
  onToggleExpand,
  onToggleReveal,
  onCreate,
  onUpdate,
  onDelete,
}) => {
  // 新增内联表单
  const [adding, setAdding] = useState(false);
  const [newKind, setNewKind] = useState<PersonAttributeKind>('occupation');
  const [newLabel, setNewLabel] = useState('');
  const [newValue, setNewValue] = useState('');
  const [newVisibility, setNewVisibility] = useState<VisibilityLevel>('clan');
  const [savingNew, setSavingNew] = useState(false);

  // 行内编辑状态
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editValue, setEditValue] = useState('');
  const [editVisibility, setEditVisibility] = useState<VisibilityLevel>('clan');
  const [savingEdit, setSavingEdit] = useState(false);

  // 一键复制反馈
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleKindChange = (kind: PersonAttributeKind) => {
    setNewKind(kind);
    setNewVisibility(defaultVisibilityForKind(kind));
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedVal = newValue.trim();
    if (!trimmedVal) return;
    if (newKind === 'custom' && !newLabel.trim()) return;
    setSavingNew(true);
    try {
      await onCreate({
        kind: newKind,
        label: newLabel.trim() || undefined,
        value: trimmedVal,
        visibility: HARD_SENSITIVE_KINDS.has(newKind)
          ? 'editors_only'
          : newVisibility,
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
    setEditVisibility(attr.visibility);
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
    if (!HARD_SENSITIVE_KINDS.has(attr.kind) && editVisibility !== attr.visibility) {
      payload.visibility = editVisibility;
    }
    if (Object.keys(payload).length === 0) {
      setEditingId(null);
      return;
    }
    setSavingEdit(true);
    try {
      await onUpdate(attr.id, payload);
      setEditingId(null);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleCopy = async (attrId: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(attrId);
      setTimeout(() => {
        setCopiedId((curr) => (curr === attrId ? null : curr));
      }, 1800);
    } catch {
      // 忽略剪贴板权限拒绝
    }
  };

  const contactAttrs = attributes.filter((a) =>
    SENSITIVE_OR_CONTACT_KINDS.has(a.kind),
  );
  const profileAttrs = attributes.filter(
    (a) => !SENSITIVE_OR_CONTACT_KINDS.has(a.kind),
  );

  const renderGroup = (title: string, items: PersonAttributeDto[]) => {
    if (items.length === 0) return null;
    return (
      <div className="space-y-1">
        <div className="text-[11.5px] font-medium text-muted-foreground pt-1">
          {title}
        </div>
        {items.map((attr) => {
          const isEditing = editingId === attr.id;
          const isHardSensitive = HARD_SENSITIVE_KINDS.has(attr.kind);

          if (isEditing) {
            return (
              <form
                key={attr.id}
                onSubmit={(e) => void handleEditSubmit(e, attr)}
                className="p-2.5 rounded-lg border border-border bg-[var(--surface-subtle)] space-y-2"
              >
                <div className="flex items-center justify-between text-[12px] font-medium text-foreground">
                  <span>编辑 · {ATTRIBUTE_KIND_LABELS[attr.kind]}</span>
                  <button
                    type="button"
                    aria-label="取消编辑"
                    onClick={() => setEditingId(null)}
                    className="text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
                <input
                  type="text"
                  placeholder="标签（可选）"
                  value={editLabel}
                  onChange={(e) => setEditLabel(e.target.value)}
                  className="w-full h-8 rounded-md border border-border bg-card px-2.5 text-[12.5px] text-foreground"
                />
                <input
                  type="text"
                  placeholder={
                    attr.isEncrypted
                      ? '输入新证件号以覆盖（留空则保持不变）'
                      : '输入属性值'
                  }
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  className="w-full h-8 rounded-md border border-border bg-card px-2.5 text-[12.5px] text-foreground"
                />
                <VisibilityPicker
                  value={isHardSensitive ? 'editors_only' : editVisibility}
                  onChange={setEditVisibility}
                  disabled={isHardSensitive}
                  lockedReason={
                    isHardSensitive ? '证件号强制加密存储，仅编辑者可见' : undefined
                  }
                />
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="px-2.5 py-1 rounded-md border border-border bg-card text-[12px] text-foreground cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="px-3 py-1 rounded-md bg-primary text-primary-foreground text-[12px] font-medium disabled:opacity-50 cursor-pointer"
                  >
                    {savingEdit ? '保存中...' : '保存'}
                  </button>
                </div>
              </form>
            );
          }

          const revealedEntry = revealed[attr.id];
          const remainingSec = revealedEntry
            ? Math.max(0, Math.ceil((revealedEntry.expiresAt - nowMs) / 1000))
            : 0;
          const displayValue = revealedEntry?.value ?? attr.valuePlain ?? '';

          return (
            <div
              key={attr.id}
              className="group flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 -mx-2.5 hover:bg-[var(--surface-hover)] transition-colors"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-muted-foreground">
                  <span>
                    {attr.label?.trim() || ATTRIBUTE_KIND_LABELS[attr.kind]}
                  </span>
                  <VisibilityBadge visibility={attr.visibility} />
                  {revealedEntry && remainingSec > 0 && (
                    <span className="text-[11px] font-mono text-amber-600 dark:text-amber-400 tabular-nums">
                      {remainingSec}s 后隐藏
                    </span>
                  )}
                </div>
                <div className="text-[13.5px] font-medium text-foreground break-all tabular-nums mt-0.5">
                  {displayValue}
                </div>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                {attr.isEncrypted && (
                  <button
                    type="button"
                    disabled={revealingId === attr.id}
                    onClick={() => void onToggleReveal(attr.id)}
                    title={revealedEntry ? '立即隐藏明文' : '查看明文（30 秒后自动隐藏）'}
                    aria-label={revealedEntry ? '立即隐藏明文' : '查看明文'}
                    className="w-7 h-7 rounded-full flex items-center justify-center text-muted-foreground hover:bg-[var(--surface-active)] hover:text-primary transition-colors cursor-pointer"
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
                    onClick={() => void handleCopy(attr.id, displayValue)}
                    title={copiedId === attr.id ? '已复制' : '复制'}
                    aria-label={copiedId === attr.id ? '已复制' : '复制属性值'}
                    className="w-7 h-7 rounded-full flex items-center justify-center text-muted-foreground opacity-60 group-hover:opacity-100 hover:bg-[var(--surface-active)] hover:text-primary transition-colors cursor-pointer"
                  >
                    {copiedId === attr.id ? (
                      <Check size={13} className="text-emerald-600" aria-hidden="true" />
                    ) : (
                      <Copy size={13} aria-hidden="true" />
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => startEdit(attr)}
                  title="编辑属性"
                  aria-label="编辑属性"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-muted-foreground opacity-60 group-hover:opacity-100 hover:bg-[var(--surface-active)] hover:text-primary transition-colors cursor-pointer"
                >
                  <Pencil size={13} aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => void onDelete(attr.id)}
                  title="删除属性"
                  aria-label="删除属性"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-muted-foreground opacity-60 group-hover:opacity-100 hover:bg-destructive/10 hover:text-destructive transition-colors cursor-pointer"
                >
                  <Trash2 size={13} aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const isNewHardSensitive = HARD_SENSITIVE_KINDS.has(newKind);

  return (
    <section
      data-testid="section-card-attributes"
      className="px-5 py-4 border-b border-border/70"
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={onToggleExpand}
          className="flex items-center gap-1.5 text-left py-1 rounded text-[14px] font-semibold text-foreground hover:text-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span>证件与扩展属性</span>
          <span className="text-[12px] font-mono font-medium text-muted-foreground tabular-nums">
            ({attributes.length})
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
          onClick={() => setAdding((v) => !v)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[13px] font-semibold text-primary hover:bg-[var(--surface-active)] transition-colors cursor-pointer whitespace-nowrap"
        >
          <Plus size={14} aria-hidden="true" />
          <span>{adding ? '取消' : '新增'}</span>
        </button>
      </div>

      {expanded && (
        <div className="mt-3 space-y-2.5">
          {adding && (
            <form
              onSubmit={(e) => void handleCreateSubmit(e)}
              className="p-3 rounded-lg border border-border bg-[var(--surface-subtle)] space-y-2.5"
            >
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="属性类型"
                  value={newKind}
                  onChange={(e) =>
                    handleKindChange(e.target.value as PersonAttributeKind)
                  }
                  className="h-8 rounded-md border border-border bg-card px-2 text-[12.5px] text-foreground"
                >
                  <optgroup label="证件与联系方式">
                    {CONTACT_KIND_OPTIONS.map((k) => (
                      <option key={k} value={k}>
                        {ATTRIBUTE_KIND_LABELS[k]}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="身份与职业">
                    {PROFILE_KIND_OPTIONS.map((k) => (
                      <option key={k} value={k}>
                        {ATTRIBUTE_KIND_LABELS[k]}
                      </option>
                    ))}
                  </optgroup>
                </select>
                <input
                  type="text"
                  required={newKind === 'custom'}
                  placeholder={newKind === 'custom' ? '属性名称（必填）' : '标签（可选）'}
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  className="h-8 rounded-md border border-border bg-card px-2 text-[12.5px] text-foreground"
                />
              </div>

              <input
                type="text"
                required
                placeholder={
                  isNewHardSensitive
                    ? '输入证件号（AES-256 加密存储，列表默认脱敏）'
                    : '输入属性值'
                }
                value={newValue}
                onChange={(e) => setNewValue(e.target.value)}
                className="w-full h-8 rounded-md border border-border bg-card px-2.5 text-[12.5px] text-foreground"
              />

              <VisibilityPicker
                value={isNewHardSensitive ? 'editors_only' : newVisibility}
                onChange={setNewVisibility}
                disabled={isNewHardSensitive}
                lockedReason={
                  isNewHardSensitive
                    ? '身份证/护照强制加密存储，仅编辑者可按需解密查看'
                    : undefined
                }
              />

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={
                    savingNew ||
                    !newValue.trim() ||
                    (newKind === 'custom' && !newLabel.trim())
                  }
                  className="px-3 py-1 rounded-md bg-primary text-primary-foreground text-[12px] font-medium disabled:opacity-50 cursor-pointer"
                >
                  {savingNew ? '保存中...' : '保存属性'}
                </button>
              </div>
            </form>
          )}

          {loading ? (
            <p className="text-[12.5px] text-muted-foreground">加载中...</p>
          ) : attributes.length === 0 ? (
            <p className="text-[13px] text-muted-foreground py-1">
              暂无扩展属性，可内联添加证件号、联系方式、职业或族谱编号。
            </p>
          ) : (
            <div className="space-y-3">
              {renderGroup('证件与联系方式', contactAttrs)}
              {renderGroup('身份与职业', profileAttrs)}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
