import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Eye, EyeOff, Trash2 } from 'lucide-react';
import type { PersonAddressKind, PersonAttributeKind } from '@yunpu/shared';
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
import { DateInput, type GenealogyDate } from '../../date-input';
import { PlaceInput, type GenealogyPlace } from '../../place-input';
import type {
  CreatePersonAddressInput,
  CreatePersonAttributeInput,
  PersonAddressDto,
  PersonAttributeDto,
  UpdatePersonAddressInput,
  UpdatePersonAttributeInput,
} from '../api';
import type { RevealedAttributeEntry } from '../domain/personDetail';
import type { PersonAliasRecord } from '../types';
import { toGivenNamePinyin, toSurnamePinyin } from '../utils/nameUtils';
import {
  ALIAS_TYPE_OPTIONS,
  type AliasEditContext,
} from '../utils/personAliases';
import {
  ADDRESS_KIND_OPTIONS,
  type AttributeChoiceValue,
  buildAttributeTypeGroups,
  resolveAttributeDisplayLabel,
} from '../utils/personAttributes';

export type AttributeModalContext =
  | { mode: 'create'; allowExtended: boolean }
  | { mode: 'edit_alias'; index: number; alias: PersonAliasRecord }
  | { mode: 'edit_address'; address: PersonAddressDto }
  | { mode: 'edit_attribute'; attribute: PersonAttributeDto };

interface PersonAttributeModalProps {
  context: AttributeModalContext | null;
  actionError?: string | null;
  revealedEntry?: RevealedAttributeEntry;
  revealing?: boolean;
  nowMs?: number;
  onToggleReveal?: (attributeId: string) => Promise<boolean>;
  onClose: () => void;
  onSaveAlias: (
    ctx: AliasEditContext,
    nextAlias: PersonAliasRecord,
  ) => Promise<boolean> | boolean | void;
  onDeleteAlias: (ctx: AliasEditContext) => Promise<boolean> | boolean | void;
  onCreateAddress?: (payload: CreatePersonAddressInput) => Promise<unknown>;
  onUpdateAddress?: (
    addressId: string,
    payload: UpdatePersonAddressInput,
  ) => Promise<unknown>;
  onDeleteAddress?: (addressId: string) => Promise<boolean>;
  onCreateAttribute?: (payload: CreatePersonAttributeInput) => Promise<unknown>;
  onUpdateAttribute?: (
    attributeId: string,
    payload: UpdatePersonAttributeInput,
  ) => Promise<unknown>;
  onDeleteAttribute?: (attributeId: string) => Promise<boolean>;
}

/**
 * 统一属性弹窗（ADR-0053 / ADR-0054）：
 * 在单一弹窗内原地完成「别名」「地址」与 11 种普通属性的新建、编辑与删除，
 * 首行保持「左列主类型 + 右列子类型/属性名称」的一致双列排版节奏。
 */
export const PersonAttributeModal: React.FC<PersonAttributeModalProps> = ({
  context,
  actionError = null,
  revealedEntry,
  revealing = false,
  nowMs = 0,
  onToggleReveal,
  onClose,
  onSaveAlias,
  onDeleteAlias,
  onCreateAddress,
  onUpdateAddress,
  onDeleteAddress,
  onCreateAttribute,
  onUpdateAttribute,
  onDeleteAttribute,
}) => {
  const titleId = useId();
  const mainTypeSelectId = useId();

  // 普通属性字段 ID & refs
  const attrLabelInputId = useId();
  const attrValueInputId = useId();
  const attrLabelInputRef = useRef<HTMLInputElement>(null);
  const attrValueInputRef = useRef<HTMLInputElement>(null);

  // 别名字段 ID & refs
  const aliasTypeSelectId = useId();
  const aliasSurnameInputId = useId();
  const aliasGivenNameInputId = useId();
  const aliasSurnamePinyinId = useId();
  const aliasGivenNamePinyinId = useId();
  const isSurnameComposingRef = useRef(false);
  const isGivenNameComposingRef = useRef(false);

  // 地址字段 ID
  const addressKindSelectId = useId();
  const addressPlaceInputId = useId();
  const addressStreetInputId = useId();
  const addressPostalInputId = useId();

  // 主类型选择
  const [choice, setChoice] = useState<AttributeChoiceValue | ''>('');

  // 普通属性状态
  const [attrLabel, setAttrLabel] = useState('');
  const [attrValue, setAttrValue] = useState('');

  // 别名状态
  const [aliasType, setAliasType] = useState('');
  const [aliasSurname, setAliasSurname] = useState('');
  const [aliasName, setAliasName] = useState('');
  const [aliasRomSurname, setAliasRomSurname] = useState('');
  const [aliasRomName, setAliasRomName] = useState('');

  // 地址状态
  const [addressKind, setAddressKind] = useState<PersonAddressKind>('current');
  const [addressPlace, setAddressPlace] = useState<GenealogyPlace | null>(null);
  const [addressStreet, setAddressStreet] = useState('');
  const [addressPostal, setAddressPostal] = useState('');
  const [addressIsPrimary, setAddressIsPrimary] = useState(false);
  const [addressValidFrom, setAddressValidFrom] =
    useState<GenealogyDate | null>(null);
  const [addressValidTo, setAddressValidTo] =
    useState<GenealogyDate | null>(null);
  const [addressPeriodOpen, setAddressPeriodOpen] = useState(false);

  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!context) return;
    setSaving(false);
    setConfirmDelete(false);
    isSurnameComposingRef.current = false;
    isGivenNameComposingRef.current = false;

    // 重置所有分支状态
    setAttrLabel('');
    setAttrValue('');
    setAliasType('');
    setAliasSurname('');
    setAliasName('');
    setAliasRomSurname('');
    setAliasRomName('');
    setAddressKind('current');
    setAddressPlace(null);
    setAddressStreet('');
    setAddressPostal('');
    setAddressIsPrimary(false);
    setAddressValidFrom(null);
    setAddressValidTo(null);
    setAddressPeriodOpen(false);

    if (context.mode === 'create') {
      setChoice(context.allowExtended ? '' : '__alias__');
      requestAnimationFrame(() => {
        if (context.allowExtended) {
          document.getElementById(mainTypeSelectId)?.focus();
        } else {
          document.getElementById(aliasGivenNameInputId)?.focus();
        }
      });
    } else if (context.mode === 'edit_alias') {
      const a = context.alias;
      setChoice('__alias__');
      setAliasType(a.type || '');
      setAliasSurname(a.surname || '');
      setAliasName(a.name || '');
      setAliasRomSurname(a.romanizedName?.surname || '');
      setAliasRomName(a.romanizedName?.name || '');
    } else if (context.mode === 'edit_address') {
      const addr = context.address;
      setChoice('__address__');
      setAddressKind(addr.kind);
      setAddressPlace(addr.place ?? null);
      setAddressStreet(addr.streetLine ?? '');
      setAddressPostal(addr.postalCode ?? '');
      setAddressIsPrimary(addr.isPrimary);
      setAddressValidFrom(addr.validFrom ?? null);
      setAddressValidTo(addr.validTo ?? null);
      setAddressPeriodOpen(Boolean(addr.validFrom || addr.validTo));
    } else if (context.mode === 'edit_attribute') {
      const attr = context.attribute;
      setChoice(attr.kind);
      setAttrLabel(attr.label ?? '');
      setAttrValue(attr.isEncrypted ? '' : (attr.valuePlain ?? ''));
      requestAnimationFrame(() => {
        attrValueInputRef.current?.focus();
      });
    }
  }, [context, mainTypeSelectId, aliasGivenNameInputId]);

  const groups = useMemo(() => {
    if (!context) return [];
    const allowExtended =
      context.mode === 'create' ? context.allowExtended : true;
    return buildAttributeTypeGroups({
      mode: context.mode === 'create' ? 'create' : 'edit',
      allowExtended,
    });
  }, [context]);

  if (!context) return null;

  const isCreate = context.mode === 'create';
  const isAlias = choice === '__alias__';
  const isAddress = choice === '__address__';
  const isPlainAttr = Boolean(choice && !isAlias && !isAddress);
  const plainKind = isPlainAttr ? (choice as PersonAttributeKind) : null;

  const editAttr =
    context.mode === 'edit_attribute' ? context.attribute : null;
  const isEncryptedEdit = Boolean(editAttr?.isEncrypted);
  const isCustomAttr = plainKind === 'custom';
  const showAttrLabelField =
    isCustomAttr || (Boolean(editAttr) && Boolean(editAttr?.label));

  const modalTitle = (() => {
    if (isCreate) return '新增属性';
    if (context.mode === 'edit_alias') return '编辑别名';
    if (context.mode === 'edit_address') return '编辑地址';
    return `编辑${resolveAttributeDisplayLabel(
      context.attribute.kind,
      attrLabel || context.attribute.label,
    )}`;
  })();

  const trimmedAttrLabel = attrLabel.trim();
  const trimmedAttrValue = attrValue.trim();

  const canSubmit = (() => {
    if (saving || !choice) return false;
    if (isAlias) {
      return Boolean(aliasName.trim() || aliasSurname.trim());
    }
    if (isAddress) {
      return Boolean(addressPlace || addressStreet.trim());
    }
    if (isCustomAttr && !trimmedAttrLabel) return false;
    if (editAttr) {
      if (isEncryptedEdit) {
        const labelChanged = trimmedAttrLabel !== (editAttr.label ?? '');
        return Boolean(trimmedAttrValue) || labelChanged;
      }
      return Boolean(trimmedAttrValue);
    }
    return Boolean(trimmedAttrValue);
  })();

  const handleMainTypeChange = (val: string) => {
    const nextChoice = val as AttributeChoiceValue;
    setChoice(nextChoice);
    requestAnimationFrame(() => {
      if (nextChoice === 'custom') {
        attrLabelInputRef.current?.focus();
      } else if (nextChoice === '__alias__') {
        document.getElementById(aliasGivenNameInputId)?.focus();
      } else if (nextChoice !== '__address__') {
        attrValueInputRef.current?.focus();
      }
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || !choice) return;

    setSaving(true);
    try {
      if (isAlias) {
        const cleanName = aliasName.trim();
        const cleanSurname = aliasSurname.trim();
        const rSur = aliasRomSurname.trim();
        const rNam = aliasRomName.trim();
        const rSuffix =
          context.mode === 'edit_alias'
            ? context.alias.romanizedName?.suffix?.trim()
            : undefined;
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
          ...(rSur || rNam || rSuffix
            ? {
                romanizedName: {
                  ...(rSur ? { surname: rSur } : {}),
                  ...(rNam ? { name: rNam } : {}),
                  ...(rSuffix ? { suffix: rSuffix } : {}),
                },
              }
            : {}),
        };

        const ok = await onSaveAlias(aliasCtx, nextAlias);
        if (ok !== false) {
          onClose();
        }
        return;
      }

      if (isAddress) {
        const res =
          context.mode === 'edit_address'
            ? await onUpdateAddress?.(context.address.id, {
                kind: addressKind,
                place: addressPlace,
                streetLine: addressStreet.trim() || null,
                postalCode: addressPostal.trim() || null,
                isPrimary: addressIsPrimary,
                validFrom: addressValidFrom,
                validTo: addressValidTo,
              })
            : await onCreateAddress?.({
                kind: addressKind,
                place: addressPlace,
                streetLine: addressStreet.trim() || undefined,
                postalCode: addressPostal.trim() || undefined,
                isPrimary: addressIsPrimary,
                validFrom: addressValidFrom,
                validTo: addressValidTo,
              });
        if (res !== null && res !== false) {
          onClose();
        }
        return;
      }

      if (plainKind) {
        if (editAttr) {
          const payload: UpdatePersonAttributeInput = {};
          if (trimmedAttrLabel !== (editAttr.label ?? '')) {
            payload.label = trimmedAttrLabel || null;
          }
          if (
            trimmedAttrValue &&
            (isEncryptedEdit || trimmedAttrValue !== editAttr.valuePlain)
          ) {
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
          kind: plainKind,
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
      } else if (context.mode === 'edit_address') {
        ok = (await onDeleteAddress?.(context.address.id)) !== false;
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

  const labelClass = 'block text-[13px] font-medium text-muted-foreground mb-1.5';
  const inputClass =
    'w-full h-9 rounded-md border border-border bg-card px-3 text-[14px] text-foreground placeholder:text-placeholder focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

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
        className="flex flex-col flex-1 min-h-0"
      >
        <ModalBody className="space-y-4">
          {/* 首行统一双列布局：左列主类型 + 右列子类型/属性名称 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor={mainTypeSelectId} className={labelClass}>
                类型
              </label>
              <FormSelect
                id={mainTypeSelectId}
                columns={4}
                value={choice}
                disabled={!isCreate || !context.allowExtended}
                placeholder="请选择"
                onValueChange={handleMainTypeChange}
                groups={groups}
              />
            </div>

            {isAlias && (
              <div>
                <label htmlFor={aliasTypeSelectId} className={labelClass}>
                  别名类型
                </label>
                <FormSelect
                  id={aliasTypeSelectId}
                  value={aliasType}
                  onValueChange={setAliasType}
                  options={[
                    ...ALIAS_TYPE_OPTIONS,
                    ...(aliasType &&
                    !ALIAS_TYPE_OPTIONS.some((o) => o.value === aliasType)
                      ? [{ value: aliasType, label: aliasType }]
                      : []),
                  ]}
                />
              </div>
            )}

            {isAddress && (
              <div>
                <label htmlFor={addressKindSelectId} className={labelClass}>
                  地址类型
                </label>
                <FormSelect
                  id={addressKindSelectId}
                  value={addressKind}
                  onValueChange={(val) =>
                    setAddressKind(val as PersonAddressKind)
                  }
                  options={ADDRESS_KIND_OPTIONS.map(([value, label]) => ({
                    value,
                    label,
                  }))}
                />
              </div>
            )}

            {isPlainAttr && showAttrLabelField && (
              <div>
                <label htmlFor={attrLabelInputId} className={labelClass}>
                  属性名称
                  {isCustomAttr && (
                    <span className="text-destructive ml-0.5" aria-hidden="true">
                      *
                    </span>
                  )}
                </label>
                <input
                  ref={attrLabelInputRef}
                  id={attrLabelInputId}
                  type="text"
                  required={isCustomAttr}
                  maxLength={80}
                  value={attrLabel}
                  onChange={(e) => setAttrLabel(e.target.value)}
                  className={inputClass}
                />
              </div>
            )}
          </div>

          {/* 分支 1：别名表单字段 */}
          {isAlias && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="min-w-0">
                  <label htmlFor={aliasSurnameInputId} className={labelClass}>
                    姓氏
                  </label>
                  <Input
                    id={aliasSurnameInputId}
                    data-lang="zh"
                    autoComplete="off"
                    maxLength={256}
                    value={aliasSurname}
                    onCompositionStart={() => {
                      isSurnameComposingRef.current = true;
                    }}
                    onCompositionEnd={(e) => {
                      isSurnameComposingRef.current = false;
                      const nextValue = e.currentTarget.value;
                      setAliasSurname(nextValue);
                      setAliasRomSurname(toSurnamePinyin(nextValue));
                    }}
                    onChange={(e) => {
                      const nextValue = e.target.value;
                      setAliasSurname(nextValue);
                      if (!isSurnameComposingRef.current) {
                        setAliasRomSurname(toSurnamePinyin(nextValue));
                      }
                    }}
                  />
                </div>
                <div className="min-w-0">
                  <label htmlFor={aliasGivenNameInputId} className={labelClass}>
                    名字
                    <span className="text-destructive ml-0.5" aria-hidden="true">
                      *
                    </span>
                  </label>
                  <Input
                    id={aliasGivenNameInputId}
                    data-lang="zh"
                    autoComplete="off"
                    maxLength={256}
                    value={aliasName}
                    onCompositionStart={() => {
                      isGivenNameComposingRef.current = true;
                    }}
                    onCompositionEnd={(e) => {
                      isGivenNameComposingRef.current = false;
                      const nextValue = e.currentTarget.value;
                      setAliasName(nextValue);
                      setAliasRomName(toGivenNamePinyin(nextValue));
                    }}
                    onChange={(e) => {
                      const nextValue = e.target.value;
                      setAliasName(nextValue);
                      if (!isGivenNameComposingRef.current) {
                        setAliasRomName(toGivenNamePinyin(nextValue));
                      }
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="min-w-0">
                  <label htmlFor={aliasSurnamePinyinId} className={labelClass}>
                    姓氏拼音
                  </label>
                  <Input
                    id={aliasSurnamePinyinId}
                    data-lang="zh-Latn"
                    autoComplete="off"
                    maxLength={256}
                    value={aliasRomSurname}
                    onChange={(e) => setAliasRomSurname(e.target.value)}
                  />
                </div>
                <div className="min-w-0">
                  <label htmlFor={aliasGivenNamePinyinId} className={labelClass}>
                    名字拼音
                  </label>
                  <Input
                    id={aliasGivenNamePinyinId}
                    data-lang="zh-Latn"
                    autoComplete="off"
                    maxLength={256}
                    value={aliasRomName}
                    onChange={(e) => setAliasRomName(e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}

          {/* 分支 2：地址表单字段 */}
          {isAddress && (
            <div className="space-y-3.5">
              <div>
                <label htmlFor={addressPlaceInputId} className={labelClass}>
                  地区
                </label>
                <PlaceInput
                  id={addressPlaceInputId}
                  value={addressPlace}
                  onChange={setAddressPlace}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label htmlFor={addressStreetInputId} className={labelClass}>
                    详细地址
                  </label>
                  <input
                    id={addressStreetInputId}
                    type="text"
                    maxLength={300}
                    value={addressStreet}
                    onChange={(e) => setAddressStreet(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor={addressPostalInputId} className={labelClass}>
                    邮编
                  </label>
                  <input
                    id={addressPostalInputId}
                    type="text"
                    maxLength={32}
                    value={addressPostal}
                    onChange={(e) => setAddressPostal(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-[13px] text-foreground cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={addressIsPrimary}
                  onChange={(e) => setAddressIsPrimary(e.target.checked)}
                  className="rounded border-border"
                />
                <span>设为主地址</span>
              </label>

              <div className="pt-0.5">
                <button
                  type="button"
                  aria-expanded={addressPeriodOpen}
                  onClick={() => setAddressPeriodOpen((v) => !v)}
                  className="inline-flex items-center gap-1 text-[12px] text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <span>起止时间</span>
                  {addressPeriodOpen ? (
                    <ChevronUp size={13} aria-hidden="true" />
                  ) : (
                    <ChevronDown size={13} aria-hidden="true" />
                  )}
                </button>

                {addressPeriodOpen && (
                  <div className="mt-2.5 space-y-2.5">
                    <div>
                      <span className="block text-[12px] text-muted-foreground mb-1">
                        起始
                      </span>
                      <DateInput
                        value={addressValidFrom}
                        onChange={setAddressValidFrom}
                      />
                    </div>
                    <div>
                      <span className="block text-[12px] text-muted-foreground mb-1">
                        结束
                      </span>
                      <DateInput
                        value={addressValidTo}
                        onChange={setAddressValidTo}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 分支 3：普通属性表单字段 */}
          {isPlainAttr && (
            <div>
              <div className="flex items-baseline justify-between gap-2 mb-1.5">
                <label
                  htmlFor={attrValueInputId}
                  className="text-[13px] font-medium text-muted-foreground"
                >
                  {isEncryptedEdit ? '新内容' : '内容'}
                  {!isEncryptedEdit && (
                    <span className="text-destructive ml-0.5" aria-hidden="true">
                      *
                    </span>
                  )}
                </label>
                {isEncryptedEdit && editAttr && (
                  <div className="flex items-center gap-2 text-[12px] font-mono text-muted-foreground tabular-nums">
                    <span>
                      当前：
                      {revealedEntry ? revealedEntry.value : (editAttr.valuePlain ?? '')}
                    </span>
                    {revealedEntry && (
                      <span className="text-[11px] text-primary">
                        ({Math.max(1, Math.ceil((revealedEntry.expiresAt - nowMs) / 1000))}s)
                      </span>
                    )}
                    {onToggleReveal && (
                      <button
                        type="button"
                        disabled={revealing}
                        onClick={() => void onToggleReveal(editAttr.id)}
                        aria-label={revealedEntry ? '隐藏明文' : '查看明文'}
                        className="inline-flex items-center gap-1 font-sans text-primary hover:underline cursor-pointer disabled:opacity-50"
                      >
                        {revealedEntry ? (
                          <>
                            <EyeOff size={12} aria-hidden="true" />
                            <span>隐藏</span>
                          </>
                        ) : (
                          <>
                            <Eye size={12} aria-hidden="true" />
                            <span>{revealing ? '解密中…' : '查看明文'}</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                )}
              </div>
              <input
                ref={attrValueInputRef}
                id={attrValueInputId}
                type="text"
                required={!isEncryptedEdit}
                maxLength={500}
                value={attrValue}
                onChange={(e) => setAttrValue(e.target.value)}
                className={inputClass}
              />
              {isEncryptedEdit && (
                <p className="mt-1.5 text-[12px] text-muted-foreground">
                  留空将保留原加密内容，填写新值后会重新加密覆盖。
                </p>
              )}
            </div>
          )}
          {actionError && (
            <div
              role="alert"
              className="rounded-md bg-destructive/10 border border-destructive/25 px-3 py-2 text-[12px] text-destructive"
            >
              {actionError}
            </div>
          )}
        </ModalBody>

        <ModalFooter className="justify-between">
          <div>
            {!isCreate && (
              confirmDelete ? (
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
                  onClick={() => setConfirmDelete(true)}
                  className="text-destructive hover:text-destructive hover:bg-destructive/10"
                >
                  <Trash2 size={14} aria-hidden="true" />
                  <span>删除</span>
                </Button>
              )
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              取消
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              保存
            </Button>
          </div>
        </ModalFooter>
      </form>
    </ModalShell>
  );
};
