import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '../../../lib/utils';
import { DateInput, type GenealogyDate } from '../../date-input';
import { PlaceInput, type GenealogyPlace } from '../../place-input';
import type { PersonDto } from '../api';
import { type PersonEventType } from '../types';
import {
  buildEventTypeGroups,
  type EventEditContext,
  type EventTypeGroup,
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

function findGroupLabelForEventType(
  groups: ReadonlyArray<EventTypeGroup>,
  type: PersonEventType | '',
): string {
  if (!type) return '';
  for (const g of groups) {
    if (g.options.some((opt) => opt.value === type)) {
      return g.label;
    }
  }
  return '';
}

/**
 * 统一事件录入/编辑弹窗（ADR-0087）：
 * 取消下拉框，改为二级平铺选择：先选一级分类（人生/家庭/教育/职业/户籍/其他），
 * 再选二级具体事件，选定后渐进展开日期、地点、备注表单；家庭事件的配偶选择同步平铺化。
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
  const subTypeInputId = useId();
  const dateInputId = useId();
  const placeInputId = useId();
  const placeDetailId = useId();
  const descInputId = useId();
  const subTypeInputRef = useRef<HTMLInputElement>(null);

  const [selectedGroupLabel, setSelectedGroupLabel] = useState('');
  const [eventType, setEventType] = useState<PersonEventType | ''>('');
  const [relationId, setRelationId] = useState<string>('');
  const [subType, setSubType] = useState('');
  const [structuredDate, setStructuredDate] = useState<GenealogyDate | null>(
    null,
  );
  const [structuredPlace, setStructuredPlace] =
    useState<GenealogyPlace | null>(null);
  const [placeDetail, setPlaceDetail] = useState('');
  const [description, setDescription] = useState('');
  const [isLivingStatus, setIsLivingStatus] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);

  const isLockedVital = Boolean(
    context &&
      context.initialEvent.type &&
      VITAL_TYPES.has(context.initialEvent.type),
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

  useEffect(() => {
    if (!context) return;
    const init = context.initialEvent;
    setEventType(init.type);
    setSelectedGroupLabel(
      findGroupLabelForEventType(eventTypeGroups, init.type),
    );
    setRelationId(
      init.relationId ??
        (spouseOptions.length === 1 ? spouseOptions[0].relationId : ''),
    );
    setSubType(init.subType ?? '');
    setStructuredDate(init.structuredDate ?? null);
    setStructuredPlace(init.structuredPlace ?? null);
    setPlaceDetail(init.structuredPlace?.detail ?? '');
    setDescription(init.description || '');
    setIsLivingStatus(context.initialIsLiving ?? false);
    setConfirmDelete(false);
    setSaving(false);
  }, [context, eventTypeGroups, spouseOptions]);

  if (!context) return null;

  const activeGroup =
    eventTypeGroups.find((g) => g.label === selectedGroupLabel) ?? null;

  const isCoupleEvent = Boolean(eventType && COUPLE_TYPES.has(eventType));
  const isOtherType = eventType === 'other';

  const isDeathStatusModal = isLockedVital && eventType === 'death';
  const typeLabel = eventType
    ? resolveEventDisplayTitle(eventType, subType)
    : '事件';
  const modalTitle = isDeathStatusModal
    ? isLivingStatus
      ? '编辑状态'
      : '编辑去世信息'
    : isLockedVital
      ? context.mode === 'create'
        ? `记录${typeLabel}`
        : `编辑${typeLabel}`
      : context.mode === 'create'
        ? '新增事件'
        : `编辑${typeLabel}`;

  const showDetailFields = isDeathStatusModal
    ? !isLivingStatus
    : isLockedVital || Boolean(eventType);
  const showSubTypeField = isOtherType || subType.trim().length > 0;
  const resolvedRelationId = isCoupleEvent
    ? (relationId || context.initialEvent.relationId) ?? ''
    : '';
  const canSubmit =
    !saving &&
    Boolean(eventType) &&
    (!isCoupleEvent || Boolean(resolvedRelationId)) &&
    (!isOtherType || subType.trim().length > 0);

  const handleSelectGroup = (group: EventTypeGroup) => {
    setSelectedGroupLabel(group.label);
    const enabledOptions = group.options.filter((opt) => !opt.disabled);
    if (enabledOptions.length === 1) {
      const only = enabledOptions[0];
      setEventType(only.value);
      if (only.value === 'other') {
        requestAnimationFrame(() => {
          subTypeInputRef.current?.focus();
        });
      }
      return;
    }
    if (!group.options.some((opt) => opt.value === eventType)) {
      setEventType('');
    }
  };

  const handleSelectEventType = (nextType: PersonEventType) => {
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

    const trimmedDetail = placeDetail.trim();
    const mergedPlace: GenealogyPlace | null =
      isDeathStatusModal && isLivingStatus
        ? null
        : structuredPlace
          ? {
              ...structuredPlace,
              detail: trimmedDetail || undefined,
            }
          : trimmedDetail
            ? {
                schemaVersion: 1,
                kind: 'structured',
                detail: trimmedDetail,
              }
            : null;

    setSaving(true);
    try {
      await onSubmit(context, {
        type: eventType,
        subType: subType.trim() || null,
        structuredDate: isDeathStatusModal && isLivingStatus ? null : structuredDate,
        structuredPlace: mergedPlace,
        description: isDeathStatusModal && isLivingStatus ? '' : description,
        ...(isDeathStatusModal ? { isLiving: isLivingStatus } : {}),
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
          {isDeathStatusModal && (
            <div className="space-y-2">
              <span className={labelClass}>状态</span>
              <div
                role="radiogroup"
                aria-label="在世状态"
                data-testid="death-status-toggle"
                className="flex flex-wrap gap-2"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={isLivingStatus}
                  onClick={() => setIsLivingStatus(true)}
                  className={cn(
                    'px-4 py-1.5 rounded-md border text-[13px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isLivingStatus
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border bg-card text-foreground hover:bg-[var(--surface-hover)] hover:border-[var(--border-strong)]',
                  )}
                >
                  在世
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={!isLivingStatus}
                  onClick={() => setIsLivingStatus(false)}
                  className={cn(
                    'px-4 py-1.5 rounded-md border text-[13px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    !isLivingStatus
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border bg-card text-foreground hover:bg-[var(--surface-hover)] hover:border-[var(--border-strong)]',
                  )}
                >
                  已故
                </button>
              </div>
              {isLivingStatus && context.initialIsLiving === false && (
                <p className="text-[12px] text-muted-foreground">
                  保存后将标记为「在世」并清除已记录的去世信息。
                </p>
              )}
            </div>
          )}

          {!isLockedVital && (
            <div className="space-y-3.5">
              {/* 一级分类平铺 */}
              <div>
                <span className={labelClass}>事件分类</span>
                <div
                  role="radiogroup"
                  aria-label="事件分类"
                  data-testid="event-group-tiles"
                  className="grid grid-cols-3 sm:grid-cols-6 gap-2"
                >
                  {eventTypeGroups.map((group) => {
                    const selected = selectedGroupLabel === group.label;
                    const groupDisabled = group.options.every((o) => o.disabled);
                    return (
                      <button
                        key={group.label}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={groupDisabled}
                        onClick={() => handleSelectGroup(group)}
                        className={cn(
                          'h-9 rounded-md border text-[13px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 disabled:cursor-not-allowed',
                          selected
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border bg-card text-foreground hover:bg-[var(--surface-hover)] hover:border-[var(--border-strong)]',
                        )}
                      >
                        {group.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 二级具体事件平铺（选中一级后展现） */}
              {activeGroup && activeGroup.options.length > 1 && (
                <div>
                  <span className={labelClass}>具体事件</span>
                  <div
                    role="radiogroup"
                    aria-label="具体事件"
                    data-testid="event-type-tiles"
                    className="flex flex-wrap gap-2"
                  >
                    {activeGroup.options.map((opt) => {
                      const selected = eventType === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          disabled={opt.disabled}
                          onClick={() => handleSelectEventType(opt.value)}
                          className={cn(
                            'px-3.5 py-1.5 rounded-md border text-[13px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 disabled:cursor-not-allowed',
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
              )}

              {/* 家庭事件：配偶平铺胶囊 */}
              {isCoupleEvent && (
                <div>
                  <span className={labelClass}>配偶</span>
                  {spouseOptions.length > 0 ? (
                    <div
                      role="radiogroup"
                      aria-label="选择配偶"
                      data-testid="event-spouse-tiles"
                      className="flex flex-wrap gap-2"
                    >
                      {spouseOptions.map((sp) => {
                        const selected = resolvedRelationId === sp.relationId;
                        const locked = isEditingCouple && spouseOptions.length <= 1;
                        return (
                          <button
                            key={sp.relationId}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            disabled={locked}
                            onClick={() => setRelationId(sp.relationId)}
                            className={cn(
                              'px-3 py-1.5 rounded-md border text-[13px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70 disabled:cursor-default',
                              selected
                                ? 'border-primary bg-primary/10 text-primary'
                                : 'border-border bg-card text-foreground hover:bg-[var(--surface-hover)]',
                            )}
                          >
                            {sp.spouseName}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <input
                      type="text"
                      readOnly
                      value={context.spouseDisplayName || '未关联配偶'}
                      className={`${inputClass} bg-[var(--surface-subtle)] text-muted-foreground`}
                    />
                  )}
                </div>
              )}

              {/* 其他自定义类型名称 */}
              {showSubTypeField && (
                <div>
                  <label htmlFor={subTypeInputId} className={labelClass}>
                    {isOtherType ? '类型名称' : '子类型'}
                    {isOtherType && (
                      <span
                        className="text-destructive ml-0.5"
                        aria-hidden="true"
                      >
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

          {/* 选定二级事件后渐进展开日期、地点、备注 */}
          {showDetailFields && (
            <div className="space-y-4 pt-1 border-t border-border/50">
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
                  区域
                </label>
                <PlaceInput
                  id={placeInputId}
                  value={structuredPlace}
                  onChange={setStructuredPlace}
                />
              </div>

              <div>
                <label htmlFor={placeDetailId} className={labelClass}>
                  位置
                </label>
                <input
                  id={placeDetailId}
                  type="text"
                  maxLength={200}
                  value={placeDetail}
                  placeholder={
                    eventType === 'burial'
                      ? '填写小地名与方位，如：毛台村后山癸山丁向'
                      : '填写具体小地名、学校、单位或方位（可选）'
                  }
                  onChange={(e) => setPlaceDetail(e.target.value)}
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor={descInputId} className={labelClass}>
                  说明
                </label>
                <Textarea
                  id={descInputId}
                  rows={2}
                  value={description}
                  placeholder={
                    eventType === 'burial'
                      ? '补充安葬或迁葬说明（可选）'
                      : eventType === 'death'
                        ? '补充去世原因或经过（可选）'
                        : '填写事件说明或经过（可选）'
                  }
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
            </div>
          )}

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
            {context.canDelete &&
              onDelete &&
              (!isDeathStatusModal || !isLivingStatus) &&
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
                  onClick={() => setConfirmDelete(true)}
                  className="text-destructive hover:text-destructive hover:bg-destructive/10"
                >
                  <Trash2 size={14} aria-hidden="true" />
                  <span>删除</span>
                </Button>
              ))}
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
