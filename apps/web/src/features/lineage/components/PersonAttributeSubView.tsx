import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { type PersonAttributeKind } from '@yunpu/shared';
import { Button } from '@/components/ui/button';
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
import { INSPECTOR_INPUT_CLASS } from './PersonInspectorPrimitives';

export type AttributeModalContext =
  | { mode: 'create' }
  | { mode: 'edit_attribute'; attribute: PersonAttributeDto }
  | { mode: 'create_alias' }
  | { mode: 'edit_alias'; index: number; alias: PersonAliasRecord };

type BasicInfoTileValue = 'alias' | PersonAttributeKind;

interface PersonAttributeSubViewProps {
  context: AttributeModalContext;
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

export function resolveAttributeSubViewTitle(
  context: AttributeModalContext,
): string {
  if (context.mode === 'create' || context.mode === 'create_alias') {
    return '新增详细资料';
  }
  if (context.mode === 'edit_alias') {
    return '编辑称谓';
  }
  return `编辑${resolveAttributeDisplayLabel(
    context.attribute.kind,
    context.attribute.label,
  )}`;
}

/**
 * NocoDB 风格「详细资料」面板内下钻子视图（ADR-0198，替代原 PersonAttributeModal）：
 * 在右侧属性面板内原地承载称谓与 7 类属性的创建、编辑与删除，无需居中弹窗。
 */
export const PersonAttributeSubView: React.FC<PersonAttributeSubViewProps> = ({
  context,
  actionError = null,
  onClose,
  onSaveAlias,
  onDeleteAlias,
  onCreateAttribute,
  onUpdateAttribute,
  onDeleteAttribute,
}) => {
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

  const labelClass =
    'block text-[12px] font-medium text-[#374151] dark:text-muted-foreground mb-1.5';

  return (
    <form
      data-testid="person-attribute-subview"
      onSubmit={(e) => void handleSubmit(e)}
      className="flex flex-col gap-5"
      noValidate
    >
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
            className="flex flex-wrap gap-1.5"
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
                    'h-7 px-2.5 rounded-[6px] border text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    locked ? 'cursor-default' : 'cursor-pointer',
                    selected
                      ? 'border-primary bg-primary/8 text-primary'
                      : 'border-[#E7E7E9] dark:border-border bg-white dark:bg-card text-[#374151] dark:text-foreground hover:bg-[#FAFAFB] disabled:opacity-40',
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
        <div className="flex flex-col gap-3.5">
          <div>
            <span className={labelClass}>称谓类型</span>
            <div
              role="radiogroup"
              aria-label="称谓类型"
              data-testid="alias-type-tiles"
              className="flex flex-wrap gap-1.5"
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
                      'h-7 px-2.5 rounded-[6px] border text-[12px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      selected
                        ? 'border-primary bg-primary/8 text-primary'
                        : 'border-[#E7E7E9] dark:border-border bg-white dark:bg-card text-[#374151] dark:text-foreground hover:bg-[#FAFAFB]',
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
              <input
                id={aliasCustomTypeInputId}
                type="text"
                autoComplete="off"
                maxLength={40}
                value={aliasCustomType}
                onChange={(e) => setAliasCustomType(e.target.value)}
                className={INSPECTOR_INPUT_CLASS}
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
                        'px-2 py-0.5 rounded-full border text-[11.5px] transition-colors cursor-pointer',
                        active
                          ? 'border-primary bg-primary/8 text-primary font-medium'
                          : 'border-[#E7E7E9] dark:border-border bg-white dark:bg-card text-[#6A7184] hover:text-[#1F293A]',
                      )}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label htmlFor={aliasGivenNameInputId} className={labelClass}>
              名称{' '}
              <span aria-hidden="true" className="text-destructive ml-0.5">
                *
              </span>
            </label>
            <input
              ref={aliasGivenNameInputRef}
              id={aliasGivenNameInputId}
              type="text"
              autoComplete="off"
              maxLength={256}
              value={aliasName}
              onChange={(e) => setAliasName(e.target.value)}
              className={INSPECTOR_INPUT_CLASS}
            />
          </div>

          {(SURNAME_ELIGIBLE_ALIAS_TYPES.has(aliasType) ||
            aliasSurname.trim().length > 0) && (
            <div>
              <label htmlFor={aliasSurnameInputId} className={labelClass}>
                姓氏
              </label>
              <input
                id={aliasSurnameInputId}
                type="text"
                autoComplete="off"
                maxLength={256}
                value={aliasSurname}
                onChange={(e) => setAliasSurname(e.target.value)}
                className={INSPECTOR_INPUT_CLASS}
              />
            </div>
          )}
        </div>
      )}

      {attrKind && (
        <div className="flex flex-col gap-3.5">
          {showAttrLabelField && (
            <div>
              <label htmlFor={attrLabelInputId} className={labelClass}>
                属性名称
                {isCustomAttr && (
                  <span aria-hidden="true" className="text-destructive ml-0.5">
                    *
                  </span>
                )}
              </label>
              <input
                ref={attrLabelInputRef}
                id={attrLabelInputId}
                type="text"
                autoComplete="off"
                maxLength={80}
                value={attrLabel}
                onChange={(e) => setAttrLabel(e.target.value)}
                className={INSPECTOR_INPUT_CLASS}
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
            <input
              ref={attrValueInputRef}
              id={attrValueInputId}
              type="text"
              autoComplete="off"
              maxLength={512}
              value={attrValue}
              onChange={(e) => setAttrValue(e.target.value)}
              className={INSPECTOR_INPUT_CLASS}
            />
          </div>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-[8px] bg-destructive/10 px-3 py-2 text-[12px] text-destructive"
        >
          {actionError}
        </div>
      )}

      <div className="pt-2 flex items-center justify-between gap-2 border-t border-[#E7E7E9] dark:border-border">
        <div>
          {!isCreate &&
            (confirmDelete ? (
              <div className="flex items-center gap-1.5">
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
                className="text-destructive hover:text-destructive hover:bg-destructive/10 px-2"
              >
                <Trash2 size={13} className="mr-1" aria-hidden="true" />
                删除
              </Button>
            ))}
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={saving}
          >
            取消
          </Button>
          <Button type="submit" size="sm" disabled={!canSubmit}>
            {saving ? '保存中…' : '保存'}
          </Button>
        </div>
      </div>
    </form>
  );
};
