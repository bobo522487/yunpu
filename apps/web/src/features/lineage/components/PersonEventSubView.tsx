import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  ImagePlus,
  Images,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { resolveEventPlaceText } from '@yunpu/genealogy-core';
import { cn } from '../../../lib/utils';
import { DateInput, type GenealogyDate } from '../../date-input';
import { formatGenealogyPlace } from '../../place-input';
import {
  createMediaLinkRequest,
  deleteMediaLinkRequest,
  fetchTargetMediaLinks,
  projectMediaUrl,
  uploadProjectMediaRequest,
  type PersonDto,
  type PersonMediaLinkItem,
} from '../api';
import { type PersonEventType } from '../types';
import {
  buildEventTypeGroups,
  type EventEditContext,
  getEventFieldVisibility,
  resolveEventDisplayTitle,
  type UnifiedEventSubmitPayload,
} from '../utils/personEvents';
import { ClanPlaceInput } from './ClanPlaceInput';
import { INSPECTOR_INPUT_CLASS } from './PersonInspectorPrimitives';

const COUPLE_TYPES = new Set<PersonEventType>([
  'marriage',
  'divorce',
  'engagement',
]);

const VITAL_TYPES = new Set<PersonEventType>(['birth', 'death']);

export interface SpouseOption {
  relationId: string;
  spouseName: string;
}

interface PersonEventSubViewProps {
  projectId?: string;
  context: EventEditContext;
  person?: PersonDto;
  personDisplayName: string;
  allPersons: PersonDto[];
  spouseOptions?: SpouseOption[];
  personMediaItems?: PersonMediaLinkItem[];
  onPersonMediaChanged?: () => void;
  errorMessage?: string | null;
  onClose: () => void;
  onSubmit: (
    context: EventEditContext,
    payload: UnifiedEventSubmitPayload,
  ) => Promise<void> | void;
  onDelete?: (context: EventEditContext) => Promise<void> | void;
}

export function resolveEventSubViewTitle(context: EventEditContext): string {
  const initType = context.initialEvent.type;
  if (initType === 'birth') return '出生信息';
  if (initType === 'death') return '逝世信息';
  if (initType === 'burial') return '安葬信息';
  if (context.mode === 'create') return '新增事件';
  return initType
    ? `编辑${resolveEventDisplayTitle(initType, context.initialEvent.subType)}`
    : '编辑事件';
}

/**
 * NocoDB 风格事件面板内下钻子视图（ADR-0198，替代原 PersonEventModal）：
 * 承载出生/死亡/安葬、个人经历与夫妻事件的录入、编辑、出处考证与证据照片引用。
 */
export const PersonEventSubView: React.FC<PersonEventSubViewProps> = ({
  projectId,
  context,
  person,
  allPersons,
  spouseOptions = [],
  personMediaItems = [],
  onPersonMediaChanged,
  errorMessage = null,
  onClose,
  onSubmit,
  onDelete,
}) => {
  const subTypeInputId = useId();
  const dateInputId = useId();
  const placeInputId = useId();
  const causeInputId = useId();
  const agencyInputId = useId();
  const descInputId = useId();
  const sourceInputId = useId();
  const subTypeInputRef = useRef<HTMLInputElement>(null);
  const evidenceFileInputRef = useRef<HTMLInputElement>(null);

  const [eventType, setEventType] = useState<PersonEventType | ''>('');
  const [relationId, setRelationId] = useState<string>('');
  const [subType, setSubType] = useState('');
  const [structuredDate, setStructuredDate] = useState<GenealogyDate | null>(
    null,
  );
  const [place, setPlace] = useState('');
  const [cause, setCause] = useState('');
  const [agency, setAgency] = useState('');
  const [source, setSource] = useState('');
  const [description, setDescription] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [evidenceExpanded, setEvidenceExpanded] = useState(false);
  const [evidenceMedia, setEvidenceMedia] = useState<PersonMediaLinkItem[]>([]);
  const [evidenceLoading, setEvidenceLoading] = useState(false);
  const [evidenceUploading, setEvidenceUploading] = useState(false);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);
  const [galleryPickerOpen, setGalleryPickerOpen] = useState(false);
  const [togglingAssetId, setTogglingAssetId] = useState<string | null>(null);

  const isLockedVital = Boolean(
    context.initialEvent.type && VITAL_TYPES.has(context.initialEvent.type),
  );
  const isLockedBurial = context.initialEvent.type === 'burial';
  const isEditingCouple = Boolean(
    context.mode === 'edit' &&
      (context.scope === 'couple' || context.sourceKind === 'couple_event'),
  );
  const hasSpouses = spouseOptions.length > 0;

  const existingSingletonTypes = useMemo(() => {
    const out = new Set<PersonEventType>();
    for (const ev of person?.events ?? []) {
      if (ev.type === 'birth' || ev.type === 'death' || ev.type === 'burial') {
        out.add(ev.type);
      }
    }
    return out;
  }, [person?.events]);

  const isLivingPerson =
    person !== undefined
      ? Boolean(person.isLiving)
      : context.initialIsLiving;

  const eventTypeGroups = useMemo(
    () =>
      buildEventTypeGroups({
        mode: context.mode,
        isEditingCouple,
        hasSpouses,
        currentType: context.initialEvent.type,
        isLiving: isLivingPerson,
        includeVitalBirthDeath: context.mode === 'create',
        existingSingletonTypes,
      }),
    [context, isEditingCouple, hasSpouses, isLivingPerson, existingSingletonTypes],
  );

  useEffect(() => {
    const init = context.initialEvent;
    setEventType(init.type);
    setRelationId(
      init.relationId ??
        (spouseOptions.length === 1 ? spouseOptions[0].relationId : ''),
    );
    setSubType(init.subType ?? '');
    setStructuredDate(init.structuredDate ?? null);
    const initialPlace = resolveEventPlaceText(init, formatGenealogyPlace);
    setPlace(initialPlace);
    setCause(init.cause ?? '');
    setAgency(init.agency ?? '');
    setSource(init.source ?? '');
    setDescription(init.description || '');
    setConfirmDelete(false);
    setSaving(false);
    setEvidenceExpanded(Boolean(init.source?.trim()));
    setEvidenceMedia([]);
    setEvidenceError(null);
    setGalleryPickerOpen(false);
    setTogglingAssetId(null);
  }, [context, spouseOptions]);

  const savedEventId =
    context.mode === 'edit' && context.sourceId ? context.sourceId : null;

  useEffect(() => {
    if (!projectId || !savedEventId) {
      setEvidenceMedia([]);
      setEvidenceLoading(false);
      return;
    }
    let cancelled = false;
    setEvidenceLoading(true);
    fetchTargetMediaLinks(projectId, 'person_event', savedEventId)
      .then((res) => {
        if (cancelled) return;
        const items = res.items ?? [];
        setEvidenceMedia(items);
        if (items.length > 0) {
          setEvidenceExpanded(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setEvidenceMedia([]);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setEvidenceLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, savedEventId]);

  const isCoupleEvent = Boolean(eventType && COUPLE_TYPES.has(eventType));
  const isOtherType = eventType === 'other';
  const showDetailFields =
    isLockedVital || isLockedBurial || Boolean(eventType);
  const { showCause, showAgency, showDescription } =
    getEventFieldVisibility(eventType);
  const showSubTypeField = isOtherType || subType.trim().length > 0;
  const resolvedRelationId = isCoupleEvent
    ? (relationId || context.initialEvent.relationId) ?? ''
    : '';
  const canSubmit =
    !saving &&
    Boolean(eventType) &&
    (!isCoupleEvent || Boolean(resolvedRelationId)) &&
    (!isOtherType || subType.trim().length > 0);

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

    setSaving(true);
    try {
      await onSubmit(context, {
        type: eventType,
        subType: subType.trim() || null,
        structuredDate,
        place: place.trim() || null,
        structuredPlace: null,
        cause: !showCause ? null : cause.trim() || null,
        agency: !showAgency ? null : agency.trim() || null,
        source: source.trim() || null,
        description: showDescription
          ? description
          : context.initialEvent.description || '',
        ...(eventType === 'death' ? { isLiving: false } : {}),
        ...(resolvedRelationId ? { relationId: resolvedRelationId } : {}),
      });
    } catch {
      // Error state is handled by caller
    } finally {
      setSaving(false);
    }
  };

  const handleEvidenceUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !projectId || !savedEventId || evidenceUploading) return;

    setEvidenceUploading(true);
    setEvidenceError(null);
    try {
      const uploaded = await uploadProjectMediaRequest(
        projectId,
        file,
        file.type || 'image/jpeg',
      );
      if (!uploaded.asset) {
        throw new Error('图片上传失败');
      }
      const { link } = await createMediaLinkRequest(projectId, {
        assetId: uploaded.asset.id,
        targetType: 'person_event',
        targetId: savedEventId,
        role: eventType === 'burial' ? 'tombstone' : 'document',
      });
      setEvidenceMedia((prev) =>
        prev.some((item) => item.link.id === link.id)
          ? prev
          : [...prev, { link, asset: uploaded.asset! }],
      );
      onPersonMediaChanged?.();
    } catch (err) {
      setEvidenceError(
        err instanceof Error && err.message ? err.message : '证据照片上传失败',
      );
    } finally {
      setEvidenceUploading(false);
    }
  };

  const handleEvidenceRemove = async (linkId: string) => {
    if (!projectId) return;
    setEvidenceError(null);
    try {
      await deleteMediaLinkRequest(projectId, linkId);
      setEvidenceMedia((prev) => prev.filter((item) => item.link.id !== linkId));
      onPersonMediaChanged?.();
    } catch (err) {
      setEvidenceError(
        err instanceof Error && err.message ? err.message : '移除证据照片失败',
      );
    }
  };

  const uniqueGalleryItems = (() => {
    const seen = new Set<string>();
    const out: PersonMediaLinkItem[] = [];
    for (const item of personMediaItems) {
      if (seen.has(item.asset.id)) continue;
      seen.add(item.asset.id);
      out.push(item);
    }
    return out;
  })();

  const evidenceLinkByAssetId = new Map(
    evidenceMedia.map((item) => [item.asset.id, item]),
  );

  const handleToggleGalleryAsset = async (galleryItem: PersonMediaLinkItem) => {
    if (!projectId || !savedEventId || togglingAssetId) return;
    const assetId = galleryItem.asset.id;
    const existing = evidenceLinkByAssetId.get(assetId);
    setTogglingAssetId(assetId);
    setEvidenceError(null);
    try {
      if (existing) {
        await deleteMediaLinkRequest(projectId, existing.link.id);
        setEvidenceMedia((prev) =>
          prev.filter((item) => item.link.id !== existing.link.id),
        );
      } else {
        const { link } = await createMediaLinkRequest(projectId, {
          assetId,
          targetType: 'person_event',
          targetId: savedEventId,
          role: eventType === 'burial' ? 'tombstone' : 'document',
        });
        setEvidenceMedia((prev) =>
          prev.some((item) => item.link.id === link.id)
            ? prev
            : [...prev, { link, asset: galleryItem.asset }],
        );
      }
      onPersonMediaChanged?.();
    } catch (err) {
      setEvidenceError(
        err instanceof Error && err.message ? err.message : '更新引用照片失败',
      );
    } finally {
      setTogglingAssetId(null);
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

  const labelClass =
    'block text-[12px] font-medium text-[#374151] dark:text-muted-foreground mb-1.5';

  return (
    <form
      data-testid="person-event-subview"
      onSubmit={(e) => void handleSubmit(e)}
      className="flex flex-col gap-5"
    >
      {context.mode === 'edit' && !isLockedVital && !isLockedBurial && eventType && (
        <div
          data-testid="event-readonly-type"
          className="flex items-center gap-2 text-[12.5px] text-[#6A7184] dark:text-muted-foreground"
        >
          <span>事件类型</span>
          <span className="inline-flex items-center h-6 px-2 rounded-[6px] bg-[#F3F4F6] dark:bg-muted text-[12px] font-medium text-[#1F293A] dark:text-foreground">
            {resolveEventDisplayTitle(eventType, subType)}
          </span>
        </div>
      )}

      {context.mode === 'create' && !isLockedVital && !isLockedBurial && (
        <div className="flex flex-col gap-3.5">
          <div
            role="radiogroup"
            aria-label="事件类型"
            data-testid="event-group-tiles"
            className="flex flex-col gap-3"
          >
            {eventTypeGroups.map((group) => (
              <div key={group.label}>
                <div className="mb-1.5">
                  <span className="text-[12px] font-medium text-[#6A7184] dark:text-muted-foreground">
                    {group.label}
                  </span>
                </div>
                <div
                  data-testid="event-type-tiles"
                  className="flex flex-wrap gap-1.5"
                >
                  {group.options.map((opt) => {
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
                          'h-7 px-2.5 rounded-[6px] border text-[12px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 disabled:cursor-not-allowed',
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
            ))}
          </div>

          {isCoupleEvent && (
            <div>
              <span className={labelClass}>配偶</span>
              {spouseOptions.length > 0 ? (
                <div
                  role="radiogroup"
                  aria-label="选择配偶"
                  data-testid="event-spouse-tiles"
                  className="flex flex-wrap gap-1.5"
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
                          'h-7 px-2.5 rounded-[6px] border text-[12px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70 disabled:cursor-default',
                          selected
                            ? 'border-primary bg-primary/8 text-primary'
                            : 'border-[#E7E7E9] dark:border-border bg-white dark:bg-card text-[#374151] dark:text-foreground hover:bg-[#FAFAFB]',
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
                  className={`${INSPECTOR_INPUT_CLASS} bg-[#FAFAFB] text-[#6A7184]`}
                />
              )}
            </div>
          )}

        </div>
      )}

      {!isLockedVital && !isLockedBurial && context.mode === 'edit' && isCoupleEvent && (
        <div>
          <span className={labelClass}>配偶</span>
          {spouseOptions.length > 0 ? (
            <div
              role="radiogroup"
              aria-label="选择配偶"
              data-testid="event-spouse-tiles"
              className="flex flex-wrap gap-1.5"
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
                      'h-7 px-2.5 rounded-[6px] border text-[12px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70 disabled:cursor-default',
                      selected
                        ? 'border-primary bg-primary/8 text-primary'
                        : 'border-[#E7E7E9] dark:border-border bg-white dark:bg-card text-[#374151] dark:text-foreground hover:bg-[#FAFAFB]',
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
              className={`${INSPECTOR_INPUT_CLASS} bg-[#FAFAFB] text-[#6A7184]`}
            />
          )}
        </div>
      )}

      {!isLockedVital && !isLockedBurial && showSubTypeField && (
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
            className={INSPECTOR_INPUT_CLASS}
          />
        </div>
      )}

      {showDetailFields && (
        <div className="flex flex-col gap-3.5">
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
            <ClanPlaceInput
              id={placeInputId}
              value={place}
              onChange={setPlace}
              clanPersons={allPersons}
              className={INSPECTOR_INPUT_CLASS}
            />
          </div>

          {showAgency && (
            <div>
              <label htmlFor={agencyInputId} className={labelClass}>
                机构
              </label>
              <input
                id={agencyInputId}
                type="text"
                maxLength={200}
                value={agency}
                onChange={(e) => setAgency(e.target.value)}
                className={INSPECTOR_INPUT_CLASS}
              />
            </div>
          )}

          {showCause && (
            <div>
              <label htmlFor={causeInputId} className={labelClass}>
                原因
              </label>
              <input
                id={causeInputId}
                type="text"
                maxLength={500}
                value={cause}
                onChange={(e) => setCause(e.target.value)}
                className={INSPECTOR_INPUT_CLASS}
              />
            </div>
          )}

          {showDescription && (
            <div>
              <label htmlFor={descInputId} className={labelClass}>
                说明
              </label>
              <Textarea
                id={descInputId}
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="rounded-[8px] border-[#E7E7E9] dark:border-border bg-white dark:bg-card text-[13px] text-[#1F293A] dark:text-foreground focus-visible:ring-1 focus-visible:ring-primary/20 focus-visible:border-primary"
              />
            </div>
          )}

          {/* 出处与考证（ADR-0159） */}
          <div className="pt-2 border-t border-[#E7E7E9] dark:border-border">
            <button
              type="button"
              data-testid="event-evidence-toggle"
              aria-expanded={evidenceExpanded}
              onClick={() => setEvidenceExpanded((v) => !v)}
              className="flex w-full items-center justify-between py-1 text-[12px] font-medium text-[#4A5268] hover:text-[#1F293A] transition-colors cursor-pointer rounded"
            >
              <span className="inline-flex items-center gap-1">
                {evidenceExpanded ? (
                  <ChevronDown size={13} aria-hidden="true" />
                ) : (
                  <ChevronRight size={13} aria-hidden="true" />
                )}
                <span>出处与考证</span>
              </span>
              {!evidenceExpanded &&
                (source.trim() || evidenceMedia.length > 0) && (
                  <span className="text-[11px] font-normal text-[#6A7184] tabular-nums">
                    {[
                      source.trim() ? '已填出处' : '',
                      evidenceMedia.length > 0
                        ? `${evidenceMedia.length} 张照片`
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                )}
            </button>

            {evidenceExpanded && (
              <div className="mt-2.5 flex flex-col gap-3">
                <div>
                  <label htmlFor={sourceInputId} className={labelClass}>
                    出处
                  </label>
                  <ClanPlaceInput
                    id={sourceInputId}
                    mode="source"
                    value={source}
                    onChange={setSource}
                    clanPersons={allPersons}
                    className={INSPECTOR_INPUT_CLASS}
                  />
                </div>

                <div>
                  <span className={labelClass}>证据照片</span>
                  {projectId && savedEventId ? (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {evidenceMedia.map((item) => {
                          const fileName =
                            item.asset.objectKey.split('/').pop() ??
                            item.asset.objectKey;
                          const url = projectMediaUrl(projectId, fileName);
                          return (
                            <div
                              key={item.link.id}
                              className="group relative h-14 w-14 rounded-[6px] border border-[#E7E7E9] overflow-hidden bg-muted/40"
                            >
                              <a
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="block h-full w-full"
                                title="查看原图"
                              >
                                <img
                                  src={url}
                                  alt="证据照片"
                                  className="h-full w-full object-cover"
                                />
                              </a>
                              <button
                                type="button"
                                aria-label="取消引用"
                                title="仅取消此事件引用，保留个人照片"
                                onClick={() =>
                                  void handleEvidenceRemove(item.link.id)
                                }
                                className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-black/60 text-white opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                              >
                                <X size={10} aria-hidden="true" />
                              </button>
                            </div>
                          );
                        })}

                        <button
                          type="button"
                          disabled={evidenceLoading}
                          onClick={() => setGalleryPickerOpen((v) => !v)}
                          className={cn(
                            'flex h-14 px-2 flex-col items-center justify-center gap-0.5 rounded-[6px] border border-dashed text-[11px] transition-colors cursor-pointer disabled:opacity-50',
                            galleryPickerOpen
                              ? 'border-primary bg-primary/5 text-primary'
                              : 'border-[#E7E7E9] bg-white text-[#6A7184] hover:border-primary/60 hover:text-[#1F293A]',
                          )}
                        >
                          <Images size={14} aria-hidden="true" />
                          <span>从照片选</span>
                        </button>

                        <button
                          type="button"
                          disabled={evidenceUploading || evidenceLoading}
                          onClick={() => evidenceFileInputRef.current?.click()}
                          className="flex h-14 px-2 flex-col items-center justify-center gap-0.5 rounded-[6px] border border-dashed border-[#E7E7E9] bg-white text-[11px] text-[#6A7184] hover:border-primary/60 hover:text-[#1F293A] transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <ImagePlus size={14} aria-hidden="true" />
                          <span>{evidenceUploading ? '上传中' : '上传新图'}</span>
                        </button>
                        <input
                          ref={evidenceFileInputRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => void handleEvidenceUpload(e)}
                        />
                      </div>

                      {galleryPickerOpen && (
                        <div className="rounded-[8px] border border-[#E7E7E9] bg-[#FAFAFB] p-2 space-y-2">
                          <div className="flex items-center justify-between text-[11.5px] text-[#6A7184]">
                            <span>从个人照片引用</span>
                            <button
                              type="button"
                              onClick={() => setGalleryPickerOpen(false)}
                              className="hover:text-[#1F293A] cursor-pointer"
                            >
                              收起
                            </button>
                          </div>
                          {uniqueGalleryItems.length === 0 ? (
                            <p className="text-[11.5px] text-[#9CA3AF] py-1">
                              照片栏暂无照片，可点击「上传新图」
                            </p>
                          ) : (
                            <div className="grid grid-cols-4 gap-1.5">
                              {uniqueGalleryItems.map((gItem) => {
                                const fileName =
                                  gItem.asset.objectKey.split('/').pop() ??
                                  gItem.asset.objectKey;
                                const thumbUrl = projectMediaUrl(
                                  projectId,
                                  fileName,
                                );
                                const selected = evidenceLinkByAssetId.has(
                                  gItem.asset.id,
                                );
                                const busy = togglingAssetId === gItem.asset.id;
                                return (
                                  <button
                                    key={gItem.asset.id}
                                    type="button"
                                    disabled={Boolean(togglingAssetId)}
                                    onClick={() =>
                                      void handleToggleGalleryAsset(gItem)
                                    }
                                    aria-pressed={selected}
                                    className={cn(
                                      'relative aspect-square rounded-[6px] overflow-hidden border transition-all cursor-pointer disabled:opacity-60',
                                      selected
                                        ? 'border-primary ring-2 ring-primary/30'
                                        : 'border-[#E7E7E9] hover:border-primary/60',
                                    )}
                                  >
                                    <img
                                      src={thumbUrl}
                                      alt={gItem.asset.title || ''}
                                      loading="lazy"
                                      className="h-full w-full object-cover"
                                    />
                                    {selected && (
                                      <span className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground">
                                        <Check size={10} aria-hidden="true" />
                                      </span>
                                    )}
                                    {busy && (
                                      <span className="absolute inset-0 bg-black/30" />
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      {evidenceError && (
                        <p className="text-[12px] text-destructive">
                          {evidenceError}
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="text-[12px] text-[#6A7184]">
                      保存后可上传证据照片
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-[8px] bg-destructive/10 border border-destructive/25 px-3 py-2 text-[12px] text-destructive"
        >
          {errorMessage}
        </div>
      )}

      <div className="pt-2 flex items-center justify-between gap-2 border-t border-[#E7E7E9] dark:border-border">
        <div>
          {context.canDelete &&
            onDelete &&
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
                onClick={() => setConfirmDelete(true)}
                className="text-destructive hover:text-destructive hover:bg-destructive/10 px-2"
              >
                <Trash2 size={13} aria-hidden="true" />
                <span>删除</span>
              </Button>
            ))}
        </div>

        <div className="flex items-center gap-1.5">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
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
