import React, { useEffect, useId, useState } from 'react';
import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import type { VisibilityLevel } from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import { NativeSelect as Select } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { DateInput, type GenealogyDate } from '../../date-input';
import { PlaceInput, type GenealogyPlace } from '../../place-input';
import { type PersonEventType, type PersonRecord } from '../types';
import {
  ADVANCED_COUPLE_EVENT_TYPE_OPTIONS,
  ADVANCED_PERSONAL_EVENT_TYPE_OPTIONS,
  COUPLE_EVENT_TYPE_OPTIONS,
  EVENT_TYPE_LABELS,
  type EventEditContext,
  PERSONAL_EVENT_TYPE_OPTIONS,
  type UnifiedEventSubmitPayload,
} from '../utils/personEvents';
import { VisibilityPicker } from './VisibilityControls';

interface PersonEventModalProps {
  context: EventEditContext | null;
  personDisplayName: string;
  allPersons: PersonRecord[];
  onClose: () => void;
  onSubmit: (
    context: EventEditContext,
    payload: UnifiedEventSubmitPayload,
  ) => void;
  onDelete?: (context: EventEditContext) => void;
}

export const PersonEventModal: React.FC<PersonEventModalProps> = ({
  context,
  personDisplayName,
  onClose,
  onSubmit,
  onDelete,
}) => {
  const titleId = useId();
  const typeSelectId = useId();
  const subTypeInputId = useId();
  const dateInputId = useId();
  const placeInputId = useId();
  const descInputId = useId();

  const [eventType, setEventType] = useState<PersonEventType>('education');
  const [subType, setSubType] = useState('');
  const [structuredDate, setStructuredDate] = useState<GenealogyDate | null>(
    null,
  );
  const [structuredPlace, setStructuredPlace] =
    useState<GenealogyPlace | null>(null);
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<VisibilityLevel>('clan');
  const [agency, setAgency] = useState('');
  const [cause, setCause] = useState('');
  const [age, setAge] = useState('');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!context) return;
    const init = context.initialEvent;
    setEventType(init.type);
    setSubType(init.subType ?? '');
    setStructuredDate(init.structuredDate ?? null);
    setStructuredPlace(init.structuredPlace ?? null);
    setDescription(init.description || '');
    setVisibility(init.visibility ?? 'clan');

    const meta = init.metadata ?? {};
    const nextAgency = typeof meta.agency === 'string' ? meta.agency : '';
    const nextCause = typeof meta.cause === 'string' ? meta.cause : '';
    const nextAge =
      typeof meta.age === 'string' || typeof meta.age === 'number'
        ? String(meta.age)
        : '';
    setAgency(nextAgency);
    setCause(nextCause);
    setAge(nextAge);
    setDetailsOpen(Boolean(nextAgency || nextCause || nextAge));
    setConfirmDelete(false);
  }, [context]);

  if (!context) return null;

  const isCoupleScope =
    context.scope === 'couple' || context.sourceKind === 'couple_event';
  const primaryOptions = isCoupleScope
    ? COUPLE_EVENT_TYPE_OPTIONS
    : PERSONAL_EVENT_TYPE_OPTIONS;
  const advancedOptions = isCoupleScope
    ? ADVANCED_COUPLE_EVENT_TYPE_OPTIONS
    : ADVANCED_PERSONAL_EVENT_TYPE_OPTIONS;

  const typeLabel = EVENT_TYPE_LABELS[eventType] || '事件';
  const modalTitle =
    context.mode === 'create'
      ? isCoupleScope
        ? '添加夫妻事件'
        : '添加生平事件'
      : `编辑${typeLabel}事件`;

  const subtitle =
    isCoupleScope && context.spouseDisplayName
      ? `夫妻：${personDisplayName} · ${context.spouseDisplayName}`
      : `人物：${personDisplayName}`;

  const showSubTypeField = eventType === 'other' || subType.trim().length > 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextMeta: Record<string, unknown> = {
      ...(context.initialEvent.metadata ?? {}),
    };
    if (agency.trim()) nextMeta.agency = agency.trim();
    else delete nextMeta.agency;
    if (cause.trim()) nextMeta.cause = cause.trim();
    else delete nextMeta.cause;
    if (age.trim()) nextMeta.age = age.trim();
    else delete nextMeta.age;

    onSubmit(context, {
      type: eventType,
      subType: subType.trim() || null,
      structuredDate,
      structuredPlace,
      description,
      visibility,
      metadata: Object.keys(nextMeta).length > 0 ? nextMeta : null,
      ...(context.initialEvent.relationId
        ? { relationId: context.initialEvent.relationId }
        : {}),
    });
  };

  const labelClass = 'block text-[13px] font-medium text-foreground/90 mb-1.5';
  const inputClass =
    'w-full h-9 rounded-md border border-border bg-card px-3 text-[13.5px] text-foreground placeholder:text-placeholder focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

  return (
    <ModalShell
      open={Boolean(context)}
      onClose={onClose}
      size="xl"
      zIndexClass="z-[96]"
      ariaLabelledBy={titleId}
    >
      <ModalHeader
        titleId={titleId}
        title={modalTitle}
        subtitle={subtitle}
        onClose={onClose}
      />

      <form
        onSubmit={handleSubmit}
        className="flex flex-col flex-1 min-h-0"
      >
        <ModalBody className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor={typeSelectId} className={labelClass}>
                事件类型
              </label>
              <Select
                id={typeSelectId}
                value={eventType}
                onChange={(e) =>
                  setEventType(e.target.value as PersonEventType)
                }
              >
                <optgroup label={isCoupleScope ? '常用夫妻事件' : '常用事件'}>
                  {primaryOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label={isCoupleScope ? '进阶夫妻事件' : '进阶生平（GEDCOM 7.0）'}>
                  {advancedOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </optgroup>
              </Select>
            </div>

            <div>
              <span className={labelClass}>可见范围</span>
              <VisibilityPicker value={visibility} onChange={setVisibility} />
            </div>
          </div>

          {showSubTypeField && (
            <div>
              <label htmlFor={subTypeInputId} className={labelClass}>
                自定义子类型
              </label>
              <input
                id={subTypeInputId}
                type="text"
                maxLength={80}
                placeholder="例如：中举、获勋、赴京任职、立碑"
                value={subType}
                onChange={(e) => setSubType(e.target.value)}
                className={inputClass}
              />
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
              事件摘要 / 备注
            </label>
            <Textarea
              id={descInputId}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="补充院校、职衔、迁居缘由或史料出处..."
            />
          </div>

          {/* 进阶细节折叠区（机构 / 原因 / 年龄） */}
          <div className="border-t border-border/70 pt-3">
            <button
              type="button"
              aria-expanded={detailsOpen}
              onClick={() => setDetailsOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            >
              <span>更多细节（可选）</span>
              {detailsOpen ? (
                <ChevronUp size={14} aria-hidden="true" />
              ) : (
                <ChevronDown size={14} aria-hidden="true" />
              )}
            </button>

            {detailsOpen && (
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[12px] text-muted-foreground mb-1">
                    相关机构 / 院校
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    placeholder="如：贵州大学"
                    value={agency}
                    onChange={(e) => setAgency(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[12px] text-muted-foreground mb-1">
                    事由 / 原因
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    placeholder="如：调任、战乱迁徙"
                    value={cause}
                    onChange={(e) => setCause(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[12px] text-muted-foreground mb-1">
                    当时年龄
                  </label>
                  <input
                    type="text"
                    maxLength={32}
                    placeholder="如：22y 或 虚岁二十三"
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>
            )}
          </div>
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
                    onClick={() => onDelete(context)}
                  >
                    确认删除
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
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
                  <span>删除事件</span>
                </Button>
              )
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              取消
            </Button>
            <Button type="submit">保存事件</Button>
          </div>
        </ModalFooter>
      </form>
    </ModalShell>
  );
};
