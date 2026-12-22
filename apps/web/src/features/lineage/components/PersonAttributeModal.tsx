import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { type PersonAttributeKind } from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import { createEntityId } from '../../../lib/id';
import { cn } from '../../../lib/utils';
import type {
  CreatePersonAttributeInput,
  PersonAttributeDto,
  UpdatePersonAttributeInput,
} from '../api';
import type { PersonAliasRecord } from '../types';
import {
  ALIAS_TYPE_OPTIONS,
  CUSTOM_ALIAS_LABEL_PRESETS,
  SURNAME_ELIGIBLE_ALIAS_TYPES,
  type AliasEditContext,
} from '../utils/personAliases';
import {
  buildAttributeTypeGroups,
  resolveAttributeDisplayLabel,
} from '../utils/personAttributes';

export type AttributeModalContext =
  | { mode: 'create' }
  | { mode: 'edit_attribute'; attribute: PersonAttributeDto }
  | { mode: 'create_alias' }
  | { mode: 'edit_alias'; index: number; alias: PersonAliasRecord };

type BasicInfoTileValue = 'alias' | PersonAttributeKind;

interface PersonAttributeModalProps {
  context: AttributeModalContext | null;
  actionError?: string | null;
  onClose: () => void;
  onSaveAlias: (
    ctx: AliasEditContext,
    nextAlias: PersonAliasRecord,
  ) => Promise<boolean> | boolean | void;
  onDeleteAlias: (ctx: AliasEditContext) => Promise<boolean> | boolean | void;
  onCreateAttribute?: (
    payload: CreatePersonAttributeInput,
  ) => Promise<boolean> | boolean | void;
  onUpdateAttribute?: (
    attributeId: string,
    payload: UpdatePersonAttributeInput,
  ) => Promise<boolean> | boolean | void;
  onDeleteAttribute?: (attributeId: string) => Promise<boolean> | boolean | void;
}

const FLAT_ALIAS_OPTIONS = ALIAS_TYPE_OPTIONS.filter((opt) => opt.value !== '');
const STANDARD_ALIAS_TYPE_SET = new Set(
  FLAT_ALIAS_OPTIONS.map((opt) => opt.value),
);

/**
 * 人物基本资料统一弹窗（ADR-0091，替代原分离的「新增属性 / 新增名号」两套入口）：
 * - 新增态：单一「新增基本资料」弹窗，一级平铺 8 项同级标签
 *   （名号 / 学历 / 职业 / 手机 / 微信 / 邮箱 / 地址 / 自定义），
 *   选中「名号」展开 7 类名号子标签 + 名称/姓氏输入；选中属性项展开对应输入并自动聚焦；
 * - 编辑态：锁定分类，标题对应为「编辑名号」或「编辑<属性名>」。
 */
export const PersonAttributeModal: React.FC<PersonAttributeModalProps> = ({
  context,
  actionError = null,
  onClose,
  onSaveAlias,
  onDeleteAlias,
  onCreateAttribute,
  onUpdateAttribute,
  onDeleteAttribute,
}) => {
  const titleId = useId();
  const attrLabelInputId = useId();
  const attrValueInputId = useId();
  const attrLabelInputRef = useRef<HTMLInputElement>(null);
  const attrValueInputRef = useRef<HTMLInputElement>(null);

  const aliasCustomTypeInputId = useId();
  const aliasSurnameInputId = useId();
  const aliasGivenNameInputId = useId();
  const aliasGivenNameInputRef = useRef<HTMLInputElement>(null);

  const [selectedKind, setSelectedKind] = useState<BasicInfoTileValue | ''>('');
  const [attrLabel, setAttrLabel] = useState('');
  const [attrValue, setAttrValue] = useState('');

  const [aliasType, setAliasType] = useState('常用名');
  const [aliasCustomType, setAliasCustomType] = useState('');
  const [aliasSurname, setAliasSurname] = useState('');
  const [aliasName, setAliasName] = useState('');

  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const basicInfoKindOptions = useMemo<
    ReadonlyArray<{ value: BasicInfoTileValue; label: string }>
  >(() => {
    const attrs = buildAttributeTypeGroups()
      .flatMap((g) => g.options)
      .map((opt) => ({
        value: opt.value as BasicInfoTileValue,
        label: opt.value === 'custom' ? '自定义' : opt.label,
      }));
    return [{ value: 'alias', label: '称谓' }, ...attrs];
  }, []);

  useEffect(() => {
    if (!context) return;
    setSaving(false);
    setConfirmDelete(false);
    setSelectedKind('');
    setAttrLabel('');
    setAttrValue('');
    setAliasType('常用名');
    setAliasCustomType('');
    setAliasSurname('');
    setAliasName('');

    if (context.mode === 'edit_attribute') {
      const attr = context.attribute;
      setSelectedKind(attr.kind);
      setAttrLabel(attr.label ?? '');
      setAttrValue(attr.valuePlain ?? '');
      requestAnimationFrame(() => {
        attrValueInputRef.current?.focus();
      });
    } else if (context.mode === 'create_alias') {
      setSelectedKind('alias');
      setAliasType('常用名');
      requestAnimationFrame(() => {
        aliasGivenNameInputRef.current?.focus();
      });
    } else if (context.mode === 'edit_alias') {
      const a = context.alias;
      const rawType = a.type?.trim() || '其他';
      setSelectedKind('alias');
      if (STANDARD_ALIAS_TYPE_SET.has(rawType)) {
        setAliasType(rawType);
        setAliasCustomType('');
      } else {
        setAliasType('其他');
        setAliasCustomType(rawType);
      }
      setAliasSurname(a.surname || '');
      setAliasName(a.name || '');
      requestAnimationFrame(() => {
        aliasGivenNameInputRef.current?.focus();
      });
    }
  }, [context]);

  if (!context) return null;

  const isCreate =
    context.mode === 'create' || context.mode === 'create_alias';
  const editAttr =
    context.mode === 'edit_attribute' ? context.attribute : null;
  const isEditAlias = context.mode === 'edit_alias';
  const isAliasSelected = selectedKind === 'alias';
  const attrKind: PersonAttributeKind | '' =
    selectedKind && selectedKind !== 'alias' ? selectedKind : '';
  const isCustomAttr = attrKind === 'custom';
  const showAttrLabelField =
    isCustomAttr || (Boolean(editAttr) && Boolean(editAttr?.label));

  const modalTitle = (() => {
    if (isCreate) return '新增基本资料';
    if (isEditAlias) return '编辑称谓';
    return `编辑${resolveAttributeDisplayLabel(
      context.attribute.kind,
      attrLabel || context.attribute.label,
    )}`;
  })();

  const trimmedAttrLabel = attrLabel.trim();
  const trimmedAttrValue = attrValue.trim();

  const canSubmit = (() => {
    if (saving || !selectedKind) return false;
    if (isAliasSelected) {
      return Boolean(aliasName.trim() || aliasSurname.trim());
    }
    if (!attrKind) return false;
    if (isCustomAttr && !trimmedAttrLabel) return false;
    return Boolean(trimmedAttrValue);
  })();

  const handleSelectBasicInfoKind = (nextKind: BasicInfoTileValue) => {
    if (!isCreate) return;
    setSelectedKind(nextKind);
    requestAnimationFrame(() => {
      if (nextKind === 'alias') {
        aliasGivenNameInputRef.current?.focus();
      } else if (nextKind === 'custom') {
        attrLabelInputRef.current?.focus();
      } else {
        attrValueInputRef.current?.focus();
      }
    });
  };

  const handleSelectAliasType = (nextType: string) => {
    setAliasType(nextType);
    requestAnimationFrame(() => {
      aliasGivenNameInputRef.current?.focus();
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    setSaving(true);
    try {
      if (isAliasSelected) {
        const cleanName = aliasName.trim();
        const showSurnameField =
          SURNAME_ELIGIBLE_ALIAS_TYPES.has(aliasType) ||
          aliasSurname.trim().length > 0;
        const cleanSurname = showSurnameField ? aliasSurname.trim() : '';
        const cleanType =
          aliasType === '其他'
            ? aliasCustomType.trim() || '其他'
            : aliasType.trim();

        const initialAlias: PersonAliasRecord =
          context.mode === 'edit_alias'
            ? context.alias
            : { id: createEntityId('alias'), type: '', surname: '', name: '' };

        const aliasCtx: AliasEditContext =
          context.mode === 'edit_alias'
            ? { mode: 'edit', index: context.index, initialAlias }
            : { mode: 'create', initialAlias };

        const nextAlias: PersonAliasRecord = {
          id: initialAlias.id,
          ...(cleanType ? { type: cleanType } : {}),
          ...(cleanSurname ? { surname: cleanSurname } : {}),
          name: cleanName || cleanSurname,
        };

        const ok = await onSaveAlias(aliasCtx, nextAlias);
        if (ok !== false) {
          onClose();
        }
        return;
      }

      if (attrKind) {
        if (editAttr) {
          const payload: UpdatePersonAttributeInput = {};
          if (trimmedAttrLabel !== (editAttr.label ?? '')) {
            payload.label = trimmedAttrLabel || null;
          }
          if (trimmedAttrValue !== editAttr.valuePlain) {
            payload.value = trimmedAttrValue;
          }
          if (Object.keys(payload).length > 0) {
            const ok = await onUpdateAttribute?.(editAttr.id, payload);
            if (ok !== false) {
              onClose();
            }
            return;
          }
          onClose();
          return;
        }
        const ok = await onCreateAttribute?.({
          kind: attrKind,
          label: trimmedAttrLabel || undefined,
          value: trimmedAttrValue,
        });
        if (ok !== false) {
          onClose();
        }
      }
    } catch {
      // Error state is handled by caller
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (isCreate) return;
    setSaving(true);
    try {
      let ok: boolean | undefined = true;
      if (context.mode === 'edit_alias') {
        const res = await onDeleteAlias({
          mode: 'edit',
          index: context.index,
          initialAlias: context.alias,
        });
        ok = res !== false;
      } else if (context.mode === 'edit_attribute') {
        ok = (await onDeleteAttribute?.(context.attribute.id)) !== false;
      }
      if (ok) {
        onClose();
      }
    } catch {
      // Error state is handled by caller
    } finally {
      setSaving(false);
    }
  };

  const labelClass = 'block text-[13px] font-medium text-foreground/90 mb-1.5';

  return (
    <ModalShell
      open={Boolean(context)}
      onClose={onClose}
      size="lg"
      zIndexClass="z-[96]"
      ariaLabelledBy={titleId}
    >
      <ModalHeader titleId={titleId} title={modalTitle} onClose={onClose} />

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="flex-1 flex flex-col min-h-0 overflow-hidden"
        noValidate
      >
        <ModalBody className="space-y-4">
          {!isEditAlias && (
            <div>
              <span className={labelClass}>
                资料类型{' '}
                <span aria-hidden="true" className="text-destructive ml-0.5">
                  *
                </span>
              </span>
              <div
                role="radiogroup"
                aria-label="资料类型"
                data-testid="attribute-kind-tiles"
                className="flex flex-wrap gap-2"
              >
                {basicInfoKindOptions.map((opt) => {
                  const selected = selectedKind === opt.value;
                  const locked = !isCreate;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={locked && !selected}
                      onClick={() => handleSelectBasicInfoKind(opt.value)}
                      className={cn(
                        'px-3.5 py-1.5 rounded-md border text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        locked ? 'cursor-default' : 'cursor-pointer',
                        selected
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-border bg-card text-foreground hover:bg-[var(--surface-hover)] hover:border-[var(--border-strong)] disabled:opacity-40 disabled:hover:bg-card disabled:hover:border-border',
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {isAliasSelected && (
            <div
              className={cn(
                'space-y-4',
                !isEditAlias && 'pt-3 border-t border-border/50',
              )}
            >
              <div>
                <span className={labelClass}>称谓类型</span>
                <div
                  role="radiogroup"
                  aria-label="称谓类型"
                  data-testid="alias-type-tiles"
                  className="flex flex-wrap gap-2"
                >
                  {(aliasType && !FLAT_ALIAS_OPTIONS.some((o) => o.value === aliasType)
                    ? [...FLAT_ALIAS_OPTIONS, { value: aliasType, label: aliasType }]
                    : FLAT_ALIAS_OPTIONS
                  ).map((opt) => {
                    const selected = aliasType === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => handleSelectAliasType(opt.value)}
                        className={cn(
                          'px-3.5 py-1.5 rounded-md border text-[13px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          selected
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border bg-card text-foreground hover:bg-[var(--surface-hover)] hover:border-[var(--border-strong)]',
                        )}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {aliasType === '其他' && (
                <div className="space-y-2">
                  <label htmlFor={aliasCustomTypeInputId} className={labelClass}>
                    类型名称
                  </label>
                  <Input
                    id={aliasCustomTypeInputId}
                    autoComplete="off"
                    maxLength={40}
                    value={aliasCustomType}
                    onChange={(e) => setAliasCustomType(e.target.value)}
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {CUSTOM_ALIAS_LABEL_PRESETS.map((preset) => {
                      const active = aliasCustomType.trim() === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setAliasCustomType(preset)}
                          className={cn(
                            'px-2.5 py-0.5 rounded-full border text-[12px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            active
                              ? 'border-primary bg-primary/10 text-primary font-medium'
                              : 'border-border bg-card text-muted-foreground hover:text-foreground hover:bg-[var(--surface-hover)]',
                          )}
                        >
                          {preset}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {SURNAME_ELIGIBLE_ALIAS_TYPES.has(aliasType) ||
              aliasSurname.trim().length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor={aliasGivenNameInputId} className={labelClass}>
                      名称{' '}
                      <span aria-hidden="true" className="text-destructive ml-0.5">
                        *
                      </span>
                    </label>
                    <Input
                      ref={aliasGivenNameInputRef}
                      id={aliasGivenNameInputId}
                      autoComplete="off"
                      maxLength={256}
                      value={aliasName}
                      onChange={(e) => setAliasName(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor={aliasSurnameInputId} className={labelClass}>
                      姓氏
                    </label>
                    <Input
                      id={aliasSurnameInputId}
                      autoComplete="off"
                      maxLength={256}
                      value={aliasSurname}
                      onChange={(e) => setAliasSurname(e.target.value)}
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label htmlFor={aliasGivenNameInputId} className={labelClass}>
                    名称{' '}
                    <span aria-hidden="true" className="text-destructive ml-0.5">
                      *
                    </span>
                  </label>
                  <Input
                    ref={aliasGivenNameInputRef}
                    id={aliasGivenNameInputId}
                    autoComplete="off"
                    maxLength={256}
                    value={aliasName}
                    onChange={(e) => setAliasName(e.target.value)}
                  />
                </div>
              )}
            </div>
          )}

          {attrKind && (
            <div className="space-y-4 pt-3 border-t border-border/50">
              {showAttrLabelField && (
                <div>
                  <label htmlFor={attrLabelInputId} className={labelClass}>
                    属性名称
                    {isCustomAttr && (
                      <span
                        aria-hidden="true"
                        className="text-destructive ml-0.5"
                      >
                        *
                      </span>
                    )}
                  </label>
                  <Input
                    ref={attrLabelInputRef}
                    id={attrLabelInputId}
                    autoComplete="off"
                    maxLength={80}
                    value={attrLabel}
                    onChange={(e) => setAttrLabel(e.target.value)}
                  />
                </div>
              )}

                              <div>
                  <label htmlFor={attrValueInputId} className={labelClass}>
                    内容{' '}
                    <span aria-hidden="true" className="text-destructive ml-0.5">
                      *
                    </span>
                  </label>
                  <Input
                    ref={attrValueInputRef}
                    id={attrValueInputId}
                    autoComplete="off"
                    maxLength={512}
                    value={attrValue}
                    onChange={(e) => setAttrValue(e.target.value)}
                  />
                </div>
            </div>
          )}

          {actionError && (
            <div
              role="alert"
              className="rounded-md bg-destructive/10 px-3 py-2 text-[13px] text-destructive"
            >
              {actionError}
            </div>
          )}
        </ModalBody>

        <ModalFooter className="flex items-center justify-between gap-2">
          <div>
            {!isCreate &&
              (confirmDelete ? (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    disabled={saving}
                    onClick={() => void handleDelete()}
                  >
                    确认删除
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={saving}
                    onClick={() => setConfirmDelete(false)}
                  >
                    取消
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={saving}
                  onClick={() => setConfirmDelete(true)}
                  className="text-destructive hover:text-destructive hover:bg-destructive/10"
                >
                  <Trash2 size={14} className="mr-1" aria-hidden="true" />
                  删除
                </Button>
              ))}
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={saving}
            >
              取消
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              {saving ? '保存中…' : '保存'}
            </Button>
          </div>
        </ModalFooter>
      </form>
    </ModalShell>
  );
};
