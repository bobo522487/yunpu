import React, { useEffect, useId, useState } from 'react';
import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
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

const COUPLE_TYPES = new Set<PersonEventType>([
  'marriage',
  'divorce',
  'engagement',
  'annulment',
]);

export interface SpouseOption {
  relationId: string;
  spouseName: string;
}

interface PersonEventModalProps {
  context: EventEditContext | null;
  personDisplayName: string;
  allPersons: PersonRecord[];
  spouseOptions?: SpouseOption[];
  onClose: () => void;
  onSubmit: (
    context: EventEditContext,
    payload: UnifiedEventSubmitPayload,
  ) => void;
  onDelete?: (context: EventEditContext) => void;
}

export const PersonEventModal: React.FC<PersonEventModalProps> = ({
  context,
  spouseOptions = [],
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

  const [eventType, setEventType] = useState<PersonEventType>('education');
  const [relationId, setRelationId] = useState<string>('');
  const [subType, setSubType] = useState('');
  const [structuredDate, setStructuredDate] = useState<GenealogyDate | null>(
    null,
  );
  const [structuredPlace, setStructuredPlace] =
    useState<GenealogyPlace | null>(null);
  const [description, setDescription] = useState('');
  const [agency, setAgency] = useState('');
  const [cause, setCause] = useState('');
  const [age, setAge] = useState('');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!context) return;
    const init = context.initialEvent;
    setEventType(init.type);
    setRelationId(init.relationId ?? spouseOptions[0]?.relationId ?? '');
    setSubType(init.subType ?? '');
    setStructuredDate(init.structuredDate ?? null);
    setStructuredPlace(init.structuredPlace ?? null);
    setDescription(init.description || '');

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
  }, [context, spouseOptions]);

  if (!context) return null;

  const isEditingCouple =
    context.mode === 'edit' &&
    (context.scope === 'couple' || context.sourceKind === 'couple_event');
  const isCoupleEvent = COUPLE_TYPES.has(eventType);
  const canPickCoupleInCreate =
    context.mode === 'create' && spouseOptions.length > 0;

  const typeLabel = EVENT_TYPE_LABELS[eventType] || '事实';
  const modalTitle =
    context.mode === 'create' ? '新增事实' : `编辑${typeLabel}`;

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

    const resolvedRelationId = isCoupleEvent
      ? (context.initialEvent.relationId ?? relationId) || null
      : null;

    onSubmit(context, {
      type: eventType,
      subType: subType.trim() || null,
      structuredDate,
      structuredPlace,
      description,
      metadata: Object.keys(nextMeta).length > 0 ? nextMeta : null,
      ...(resolvedRelationId ? { relationId: resolvedRelationId } : {}),
    });
  };

  const labelClass = 'block text-[12.5px] font-medium text-muted-foreground mb-1';
  const inputClass =
    'w-full h-9 rounded-md border border-border bg-card px-3 text-[13px] text-foreground placeholder:text-placeholder focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

  return (
    <ModalShell
      open={Boolean(context)}
      onClose={onClose}
      size="lg"
      zIndexClass="z-[96]"
      ariaLabelledBy={titleId}
    >
      <ModalHeader titleId={titleId} title={modalTitle} onClose={onClose} />

      <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
        <ModalBody className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor={typeSelectId} className={labelClass}>
                类型
              </label>
              <Select
                id={typeSelectId}
                value={eventType}
                onChange={(e) => setEventType(e.target.value as PersonEventType)}
              >
                {isEditingCouple ? (
                  <>
                    <optgroup label="婚姻">
                      {COUPLE_EVENT_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="其他婚姻">
                      {ADVANCED_COUPLE_EVENT_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </optgroup>
                  </>
                ) : (
                  <>
                    <optgroup label="常用">
                      {PERSONAL_EVENT_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </optgroup>
                    {canPickCoupleInCreate && (
                      <optgroup label="婚姻">
                        {[
                          ...COUPLE_EVENT_TYPE_OPTIONS,
                          ...ADVANCED_COUPLE_EVENT_TYPE_OPTIONS,
                        ].map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label="更多">
                      {ADVANCED_PERSONAL_EVENT_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </optgroup>
                  </>
                )}
              </Select>
            </div>

            {isCoupleEvent && spouseOptions.length > 0 && context.mode === 'create' && (
              <div>
                <label htmlFor={spouseSelectId} className={labelClass}>
                  配偶
                </label>
                <Select
                  id={spouseSelectId}
                  value={relationId}
                  onChange={(e) => setRelationId(e.target.value)}
                >
                  {spouseOptions.map((sp) => (
                    <option key={sp.relationId} value={sp.relationId}>
                      {sp.spouseName}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            {showSubTypeField && (
              <div>
                <label htmlFor={subTypeInputId} className={labelClass}>
                  子类型
                </label>
                <input
                  id={subTypeInputId}
                  type="text"
                  maxLength={80}
                  value={subType}
                  onChange={(e) => setSubType(e.target.value)}
                  className={inputClass}
                />
              </div>
            )}
          </div>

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

          <div className="pt-1">
            <button
              type="button"
              aria-expanded={detailsOpen}
              onClick={() => setDetailsOpen((v) => !v)}
              className="inline-flex items-center gap-1 text-[12px] text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <span>更多字段</span>
              {detailsOpen ? (
                <ChevronUp size={13} aria-hidden="true" />
              ) : (
                <ChevronDown size={13} aria-hidden="true" />
              )}
            </button>

            {detailsOpen && (
              <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[12px] text-muted-foreground mb-1">
                    机构
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={agency}
                    onChange={(e) => setAgency(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[12px] text-muted-foreground mb-1">
                    事由
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={cause}
                    onChange={(e) => setCause(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[12px] text-muted-foreground mb-1">
                    年龄
                  </label>
                  <input
                    type="text"
                    maxLength={32}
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
                  <span>删除</span>
                </Button>
              )
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              取消
            </Button>
            <Button type="submit">保存</Button>
          </div>
        </ModalFooter>
      </form>
    </ModalShell>
  );
};
