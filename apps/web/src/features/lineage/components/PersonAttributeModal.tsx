import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { PersonAttributeKind } from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import { FormSelect } from '@/components/ui/form-select';
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import type {
  CreatePersonAttributeInput,
  PersonAttributeDto,
  UpdatePersonAttributeInput,
} from '../api';
import {
  type AttributeChoiceValue,
  buildAttributeTypeGroups,
  resolveAttributeDisplayLabel,
} from '../utils/personAttributes';

export type AttributeModalContext =
  | { mode: 'create' }
  | { mode: 'edit'; attribute: PersonAttributeDto };

interface PersonAttributeModalProps {
  context: AttributeModalContext | null;
  onClose: () => void;
  onSwitchToAlias: () => void;
  onSwitchToAddress: () => void;
  onCreate: (payload: CreatePersonAttributeInput) => Promise<unknown>;
  onUpdate: (
    attributeId: string,
    payload: UpdatePersonAttributeInput,
  ) => Promise<unknown>;
  onDelete: (attributeId: string) => Promise<unknown>;
}

/**
 * 统一属性新增/编辑弹窗（ADR-0053）：
 * 与 PersonEventModal / PersonAddressModal 保持一致的弹窗录入范式；
 * 新建态类型默认为空，选择「别名」「地址」时无缝切换至对应专有弹窗。
 */
export const PersonAttributeModal: React.FC<PersonAttributeModalProps> = ({
  context,
  onClose,
  onSwitchToAlias,
  onSwitchToAddress,
  onCreate,
  onUpdate,
  onDelete,
}) => {
  const titleId = useId();
  const kindSelectId = useId();
  const labelInputId = useId();
  const valueInputId = useId();
  const labelInputRef = useRef<HTMLInputElement>(null);
  const valueInputRef = useRef<HTMLInputElement>(null);

  const [kind, setKind] = useState<PersonAttributeKind | ''>('');
  const [label, setLabel] = useState('');
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!context) return;
    setSaving(false);
    setConfirmDelete(false);
    if (context.mode === 'create') {
      setKind('');
      setLabel('');
      setValue('');
      requestAnimationFrame(() => {
        document.getElementById(kindSelectId)?.focus();
      });
    } else {
      const attr = context.attribute;
      setKind(attr.kind);
      setLabel(attr.label ?? '');
      setValue(attr.isEncrypted ? '' : (attr.valuePlain ?? ''));
      requestAnimationFrame(() => {
        valueInputRef.current?.focus();
      });
    }
  }, [context, kindSelectId]);

  const groups = useMemo(
    () =>
      context
        ? buildAttributeTypeGroups({ mode: context.mode })
        : [],
    [context],
  );

  if (!context) return null;

  const isEdit = context.mode === 'edit';
  const editAttr = isEdit ? context.attribute : null;
  const isEncryptedEdit = Boolean(editAttr?.isEncrypted);
  const isCustom = kind === 'custom';
  const showLabelField = isCustom || (isEdit && Boolean(editAttr?.label));

  const modalTitle = isEdit && editAttr
    ? `编辑${resolveAttributeDisplayLabel(editAttr.kind, label || editAttr.label)}`
    : '新增属性';

  const trimmedLabel = label.trim();
  const trimmedValue = value.trim();

  const canSubmit = (() => {
    if (saving) return false;
    if (!kind) return false;
    if (isCustom && !trimmedLabel) return false;
    if (isEdit && editAttr) {
      if (isEncryptedEdit) {
        const labelChanged = trimmedLabel !== (editAttr.label ?? '');
        return Boolean(trimmedValue) || labelChanged;
      }
      return Boolean(trimmedValue);
    }
    return Boolean(trimmedValue);
  })();

  const handleKindChange = (rawVal: string) => {
    const choice = rawVal as AttributeChoiceValue;
    if (choice === '__alias__') {
      onClose();
      onSwitchToAlias();
      return;
    }
    if (choice === '__address__') {
      onClose();
      onSwitchToAddress();
      return;
    }
    setKind(choice);
    requestAnimationFrame(() => {
      if (choice === 'custom') {
        labelInputRef.current?.focus();
      } else {
        valueInputRef.current?.focus();
      }
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || !kind) return;

    setSaving(true);
    try {
      if (!isEdit) {
        await onCreate({
          kind,
          label: trimmedLabel || undefined,
          value: trimmedValue,
        });
        onClose();
        return;
      }

      if (editAttr) {
        const payload: UpdatePersonAttributeInput = {};
        if (trimmedLabel !== (editAttr.label ?? '')) {
          payload.label = trimmedLabel || null;
        }
        if (trimmedValue && (isEncryptedEdit || trimmedValue !== editAttr.valuePlain)) {
          payload.value = trimmedValue;
        }
        if (Object.keys(payload).length > 0) {
          await onUpdate(editAttr.id, payload);
        }
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editAttr) return;
    setSaving(true);
    try {
      await onDelete(editAttr.id);
      onClose();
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
      size="md"
      zIndexClass="z-[96]"
      ariaLabelledBy={titleId}
    >
      <ModalHeader titleId={titleId} title={modalTitle} onClose={onClose} />

      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col flex-1 min-h-0">
        <ModalBody className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor={kindSelectId} className={labelClass}>
                类型
              </label>
              <FormSelect
                id={kindSelectId}
                columns={4}
                value={kind}
                disabled={isEdit}
                placeholder="请选择"
                onValueChange={handleKindChange}
                groups={groups}
              />
            </div>

            {showLabelField && (
              <div>
                <label htmlFor={labelInputId} className={labelClass}>
                  属性名称
                  {isCustom && (
                    <span className="text-destructive ml-0.5" aria-hidden="true">
                      *
                    </span>
                  )}
                </label>
                <input
                  ref={labelInputRef}
                  id={labelInputId}
                  type="text"
                  required={isCustom}
                  maxLength={80}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className={inputClass}
                />
              </div>
            )}
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-2 mb-1.5">
              <label htmlFor={valueInputId} className="text-[13px] font-medium text-muted-foreground">
                {isEncryptedEdit ? '新内容' : '内容'}
                {!isEncryptedEdit && (
                  <span className="text-destructive ml-0.5" aria-hidden="true">
                    *
                  </span>
                )}
              </label>
              {isEncryptedEdit && editAttr?.valuePlain && (
                <span className="text-[12px] font-mono text-muted-foreground tabular-nums">
                  当前：{editAttr.valuePlain}
                </span>
              )}
            </div>
            <input
              ref={valueInputRef}
              id={valueInputId}
              type="text"
              required={!isEncryptedEdit}
              maxLength={500}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className={inputClass}
            />
            {isEncryptedEdit && (
              <p className="mt-1.5 text-[12px] text-muted-foreground">
                留空将保留原加密内容，填写新值后会重新加密覆盖。
              </p>
            )}
          </div>
        </ModalBody>

        <ModalFooter className="justify-between">
          <div>
            {isEdit && editAttr && (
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
