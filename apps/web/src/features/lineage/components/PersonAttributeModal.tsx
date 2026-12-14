import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { PersonAttributeKind } from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import { FormSelect } from '@/components/ui/form-select';
import { Input } from '@/components/ui/input';
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import { createEntityId } from '../../../lib/id';
import type {
  CreatePersonAttributeInput,
  PersonAttributeDto,
  UpdatePersonAttributeInput,
} from '../api';
import type { PersonAliasRecord } from '../types';
import {
  ALIAS_TYPE_OPTIONS,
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

interface PersonAttributeModalProps {
  context: AttributeModalContext | null;
  actionError?: string | null;
  onClose: () => void;
  onSaveAlias: (
    ctx: AliasEditContext,
    nextAlias: PersonAliasRecord,
  ) => Promise<boolean> | boolean | void;
  onDeleteAlias: (ctx: AliasEditContext) => Promise<boolean> | boolean | void;
  onCreateAttribute?: (payload: CreatePersonAttributeInput) => Promise<unknown>;
  onUpdateAttribute?: (
    attributeId: string,
    payload: UpdatePersonAttributeInput,
  ) => Promise<unknown>;
  onDeleteAttribute?: (attributeId: string) => Promise<boolean>;
}

/**
 * 人物属性 / 名号名号弹窗（ADR-0086）：
 * - 属性模式严格限定 7 种标准属性（学历、职业、手机、微信、邮箱、地址、其他），纯明文编辑；
 * - 名号模式由 [基本] 段落触发，用于新增/编辑次要名号（字、号、乳名、曾用名等），无拼音字段。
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
  const mainTypeSelectId = useId();
  const attrLabelInputId = useId();
  const attrValueInputId = useId();
  const attrLabelInputRef = useRef<HTMLInputElement>(null);
  const attrValueInputRef = useRef<HTMLInputElement>(null);

  const aliasTypeSelectId = useId();
  const aliasSurnameInputId = useId();
  const aliasGivenNameInputId = useId();

  const [kind, setKind] = useState<PersonAttributeKind | ''>('');
  const [attrLabel, setAttrLabel] = useState('');
  const [attrValue, setAttrValue] = useState('');

  const [aliasType, setAliasType] = useState('');
  const [aliasSurname, setAliasSurname] = useState('');
  const [aliasName, setAliasName] = useState('');

  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!context) return;
    setSaving(false);
    setConfirmDelete(false);
    setKind('');
    setAttrLabel('');
    setAttrValue('');
    setAliasType('');
    setAliasSurname('');
    setAliasName('');

    if (context.mode === 'create') {
      requestAnimationFrame(() => {
        document.getElementById(mainTypeSelectId)?.focus();
      });
    } else if (context.mode === 'edit_attribute') {
      const attr = context.attribute;
      setKind(attr.kind);
      setAttrLabel(attr.label ?? '');
      setAttrValue(attr.valuePlain ?? '');
      requestAnimationFrame(() => {
        attrValueInputRef.current?.focus();
      });
    } else if (context.mode === 'create_alias') {
      requestAnimationFrame(() => {
        document.getElementById(aliasGivenNameInputId)?.focus();
      });
    } else if (context.mode === 'edit_alias') {
      const a = context.alias;
      setAliasType(a.type || '');
      setAliasSurname(a.surname || '');
      setAliasName(a.name || '');
    }
  }, [context, mainTypeSelectId, aliasGivenNameInputId]);

  const groups = useMemo(() => buildAttributeTypeGroups(), []);

  if (!context) return null;

  const isAliasMode =
    context.mode === 'create_alias' || context.mode === 'edit_alias';
  const isCreate =
    context.mode === 'create' || context.mode === 'create_alias';
  const editAttr =
    context.mode === 'edit_attribute' ? context.attribute : null;
  const isCustomAttr = kind === 'custom';
  const showAttrLabelField =
    isCustomAttr || (Boolean(editAttr) && Boolean(editAttr?.label));

  const modalTitle = (() => {
    if (context.mode === 'create') return '新增属性';
    if (context.mode === 'create_alias') return '新增名号';
    if (context.mode === 'edit_alias') return '编辑名号';
    return `编辑${resolveAttributeDisplayLabel(
      context.attribute.kind,
      attrLabel || context.attribute.label,
    )}`;
  })();

  const trimmedAttrLabel = attrLabel.trim();
  const trimmedAttrValue = attrValue.trim();

  const canSubmit = (() => {
    if (saving) return false;
    if (isAliasMode) {
      return Boolean(aliasName.trim() || aliasSurname.trim());
    }
    if (!kind) return false;
    if (isCustomAttr && !trimmedAttrLabel) return false;
    return Boolean(trimmedAttrValue);
  })();

  const handleMainTypeChange = (val: string) => {
    const nextKind = val as PersonAttributeKind;
    setKind(nextKind);
    requestAnimationFrame(() => {
      if (nextKind === 'custom') {
        attrLabelInputRef.current?.focus();
      } else {
        attrValueInputRef.current?.focus();
      }
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    setSaving(true);
    try {
      if (isAliasMode) {
        const cleanName = aliasName.trim();
        const cleanSurname = aliasSurname.trim();
        const cleanType = aliasType.trim();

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

      if (kind) {
        if (editAttr) {
          const payload: UpdatePersonAttributeInput = {};
          if (trimmedAttrLabel !== (editAttr.label ?? '')) {
            payload.label = trimmedAttrLabel || null;
          }
          if (trimmedAttrValue !== editAttr.valuePlain) {
            payload.value = trimmedAttrValue;
          }
          if (Object.keys(payload).length > 0) {
            const updated = await onUpdateAttribute?.(editAttr.id, payload);
            if (updated !== null && updated !== false) {
              onClose();
            }
            return;
          }
          onClose();
          return;
        }
        const created = await onCreateAttribute?.({
          kind,
          label: trimmedAttrLabel || undefined,
          value: trimmedAttrValue,
        });
        if (created !== null && created !== false) {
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
          {isAliasMode ? (
            <div className="space-y-4">
              <div>
                <label htmlFor={aliasTypeSelectId} className={labelClass}>
                  名号类型
                </label>
                <FormSelect
                  id={aliasTypeSelectId}
                  value={aliasType}
                  onValueChange={setAliasType}
                  placeholder="请选择类型（如：字、号、乳名）"
                  options={ALIAS_TYPE_OPTIONS.map((opt) => ({
                    value: opt.value,
                    label: opt.label,
                  }))}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor={aliasSurnameInputId} className={labelClass}>
                    姓氏（选填）
                  </label>
                  <Input
                    id={aliasSurnameInputId}
                    autoComplete="off"
                    maxLength={256}
                    value={aliasSurname}
                    onChange={(e) => setAliasSurname(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor={aliasGivenNameInputId} className={labelClass}>
                    名称{' '}
                    <span aria-hidden="true" className="text-destructive ml-0.5">
                      *
                    </span>
                  </label>
                  <Input
                    id={aliasGivenNameInputId}
                    autoComplete="off"
                    maxLength={256}
                    value={aliasName}
                    onChange={(e) => setAliasName(e.target.value)}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor={mainTypeSelectId} className={labelClass}>
                    属性类型{' '}
                    <span aria-hidden="true" className="text-destructive ml-0.5">
                      *
                    </span>
                  </label>
                  <FormSelect
                    id={mainTypeSelectId}
                    value={kind}
                    disabled={Boolean(editAttr)}
                    onValueChange={handleMainTypeChange}
                    placeholder="请选择属性类型"
                    groups={groups.map((g) => ({
                      label: g.label,
                      options: g.options.map((o) => ({
                        value: o.value,
                        label: o.label,
                      })),
                    }))}
                  />
                </div>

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
                      placeholder="如：血型、籍贯、特长"
                      value={attrLabel}
                      onChange={(e) => setAttrLabel(e.target.value)}
                    />
                  </div>
                )}
              </div>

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
                  placeholder={
                    kind === 'address'
                      ? '如：贵州省遵义市桐梓县…'
                      : kind === 'phone'
                        ? '如：13800138000'
                        : '请输入内容'
                  }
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
