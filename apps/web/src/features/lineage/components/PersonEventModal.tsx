import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import { FormSelect } from '@/components/ui/form-select';
import { Textarea } from '@/components/ui/textarea';
import { DateInput, type GenealogyDate } from '../../date-input';
import { PlaceInput, type GenealogyPlace } from '../../place-input';
import type { PersonDto } from '../api';
import { type PersonEventType } from '../types';
import {
  buildEventTypeGroups,
  type EventEditContext,
  resolveEventDisplayTitle,
  type UnifiedEventSubmitPayload,
} from '../utils/personEvents';

const COUPLE_TYPES = new Set<PersonEventType>([
  'marriage',
  'divorce',
  'engagement',
  'annulment',
]);

const VITAL_TYPES = new Set<PersonEventType>(['birth', 'death']);

export interface SpouseOption {
  relationId: string;
  spouseName: string;
}

interface PersonEventModalProps {
  context: EventEditContext | null;
  personDisplayName: string;
  allPersons: PersonDto[];
  spouseOptions?: SpouseOption[];
  errorMessage?: string | null;
  onClose: () => void;
  onSubmit: (
    context: EventEditContext,
    payload: UnifiedEventSubmitPayload,
  ) => Promise<void> | void;
  onDelete?: (context: EventEditContext) => Promise<void> | void;
}

/**
 * 统一事实输入/编辑弹窗（ADR-0043 / ADR-0052）：
 * 6 语义分组（人生/家庭/教育/职业/户籍/其他），支持自定义类型名称并在前端直接呈现。
 */
export const PersonEventModal: React.FC<PersonEventModalProps> = ({
  context,
  spouseOptions = [],
  errorMessage = null,
  onClose,
  onSubmit,
  onDelete,
}) => {
  const titleId = useId();
  const typeSelectId = useId();
  const spouseSelectId = useId();
  const subTypeInputId = useId();
  const dateInputId = useId();
  const placeInputId = useId();
  const descInputId = useId();
  const subTypeInputRef = useRef<HTMLInputElement>(null);

  const [eventType, setEventType] = useState<PersonEventType | ''>('');
  const [relationId, setRelationId] = useState<string>('');
  const [subType, setSubType] = useState('');
  const [structuredDate, setStructuredDate] = useState<GenealogyDate | null>(
    null,
  );
  const [structuredPlace, setStructuredPlace] =
    useState<GenealogyPlace | null>(null);
  const [description, setDescription] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!context) return;
    const init = context.initialEvent;
    setEventType(init.type);
    setRelationId(init.relationId ?? spouseOptions[0]?.relationId ?? '');
    setSubType(init.subType ?? '');
    setStructuredDate(init.structuredDate ?? null);
    setStructuredPlace(init.structuredPlace ?? null);
    setDescription(init.description || '');
    setConfirmDelete(false);
    setSaving(false);
    if (context.mode === 'create' && !init.type) {
      requestAnimationFrame(() => {
        document.getElementById(typeSelectId)?.focus();
      });
    }
  }, [context, spouseOptions, typeSelectId]);

  const isLockedVital = Boolean(
    context && context.initialEvent.type && VITAL_TYPES.has(context.initialEvent.type),
  );
  const isEditingCouple = Boolean(
    context &&
      context.mode === 'edit' &&
      (context.scope === 'couple' || context.sourceKind === 'couple_event'),
  );
  const hasSpouses = spouseOptions.length > 0;

  const eventTypeGroups = useMemo(
    () =>
      context
        ? buildEventTypeGroups({
            mode: context.mode,
            isEditingCouple,
            hasSpouses,
          })
        : [],
    [context, isEditingCouple, hasSpouses],
  );

  if (!context) return null;

  const isCoupleEvent = Boolean(eventType && COUPLE_TYPES.has(eventType));
  const isOtherType = eventType === 'other';

  const typeLabel = eventType
    ? resolveEventDisplayTitle(eventType, subType)
    : '事实';
  const modalTitle = isLockedVital
    ? context.mode === 'create'
      ? `记录${typeLabel}`
      : `编辑${typeLabel}`
    : context.mode === 'create'
      ? '新增事实'
      : `编辑${typeLabel}`;

  const showSubTypeField = isOtherType || subType.trim().length > 0;
  const resolvedRelationId = isCoupleEvent
    ? (relationId || context.initialEvent.relationId) ?? ''
    : '';
  const canSubmit =
    !saving &&
    Boolean(eventType) &&
    (!isCoupleEvent || Boolean(resolvedRelationId)) &&
    (!isOtherType || subType.trim().length > 0);

  const handleTypeChange = (val: string) => {
    const nextType = val as PersonEventType;
    setEventType(nextType);
    if (nextType === 'other') {
      requestAnimationFrame(() => {
        subTypeInputRef.current?.focus();
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || !eventType) return;

    setSaving(true);
    try {
      await onSubmit(context, {
        type: eventType,
        subType: subType.trim() || null,
        structuredDate,
        structuredPlace,
        description,
        ...(resolvedRelationId ? { relationId: resolvedRelationId } : {}),
      });
    } catch {
      // Error state is handled by caller
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!onDelete || saving) return;
    setSaving(true);
    try {
      await onDelete(context);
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
          {!isLockedVital && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor={typeSelectId} className={labelClass}>
                  类型
                </label>
                <FormSelect
                  id={typeSelectId}
                  columns={4}
                  value={eventType}
                  placeholder="请选择"
                  onValueChange={handleTypeChange}
                  groups={eventTypeGroups}
                />
              </div>

              {isCoupleEvent && (
                <div>
                  <label htmlFor={spouseSelectId} className={labelClass}>
                    配偶
                  </label>
                  {spouseOptions.length > 0 ? (
                    <FormSelect
                      id={spouseSelectId}
                      layout="list"
                      value={resolvedRelationId}
                      disabled={isEditingCouple && spouseOptions.length <= 1}
                      onValueChange={setRelationId}
                      options={spouseOptions.map((sp) => ({
                        value: sp.relationId,
                        label: sp.spouseName,
                      }))}
                    />
                  ) : (
                    <input
                      id={spouseSelectId}
                      type="text"
                      readOnly
                      value={context.spouseDisplayName || '未关联配偶'}
                      className={`${inputClass} bg-[var(--surface-subtle)] text-muted-foreground`}
                    />
                  )}
                </div>
              )}

              {showSubTypeField && (
                <div>
                  <label htmlFor={subTypeInputId} className={labelClass}>
                    {isOtherType ? '类型名称' : '子类型'}
                    {isOtherType && (
                      <span className="text-destructive ml-0.5" aria-hidden="true">
                        *
                      </span>
                    )}
                  </label>
                  <input
                    ref={subTypeInputRef}
                    id={subTypeInputId}
                    type="text"
                    required={isOtherType}
                    maxLength={80}
                    value={subType}
                    onChange={(e) => setSubType(e.target.value)}
                    className={inputClass}
                  />
                </div>
              )}
            </div>
          )}

          <div>
            <label htmlFor={dateInputId} className={labelClass}>
              日期
            </label>
            <DateInput
              id={dateInputId}
              value={structuredDate}
              onChange={setStructuredDate}
            />
          </div>

          <div>
            <label htmlFor={placeInputId} className={labelClass}>
              地点
            </label>
            <PlaceInput
              id={placeInputId}
              value={structuredPlace}
              onChange={setStructuredPlace}
            />
          </div>

          <div>
            <label htmlFor={descInputId} className={labelClass}>
              备注
            </label>
            <Textarea
              id={descInputId}
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-md bg-destructive/10 border border-destructive/25 px-3 py-2 text-[12px] text-destructive"
            >
              {errorMessage}
            </div>
          )}
        </ModalBody>

        <ModalFooter className="justify-between">
          <div>
            {context.canDelete && onDelete && (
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
