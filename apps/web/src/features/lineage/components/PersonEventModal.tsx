import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, ImagePlus, Images, Trash2, X } from 'lucide-react';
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

interface PersonEventModalProps {
  projectId?: string;
  context: EventEditContext | null;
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

/**
 * 统一事件录入/编辑弹窗（ADR-0087 / ADR-0148）：
 * 按三大分类（生命周期 / 个人经历 / 家庭事件）分区平铺展示、一步直选，
 * 选定后渐进展开日期、地点、备注表单；家庭事件的配偶选择同步平铺化。
 */
export const PersonEventModal: React.FC<PersonEventModalProps> = ({
  projectId,
  context,
  allPersons,
  spouseOptions = [],
  personMediaItems = [],
  onPersonMediaChanged,
  errorMessage = null,
  onClose,
  onSubmit,
  onDelete,
}) => {
  const titleId = useId();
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
  const [isLivingStatus, setIsLivingStatus] = useState(true);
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
            currentType: context.initialEvent.type,
          })
        : [],
    [context, isEditingCouple, hasSpouses],
  );

  useEffect(() => {
    if (!context) return;
    const init = context.initialEvent;
    setEventType(init.type);
    setRelationId(
      init.relationId ??
        (spouseOptions.length === 1 ? spouseOptions[0].relationId : ''),
    );
    setSubType(init.subType ?? '');
    setStructuredDate(init.structuredDate ?? null);
    const initialPlace =
      init.place?.trim() ||
      (init.structuredPlace ? formatGenealogyPlace(init.structuredPlace).trim() : '');
    setPlace(initialPlace);
    setCause(init.cause ?? '');
    setAgency(init.agency ?? '');
    setSource(init.source ?? '');
    setDescription(init.description || '');
    setIsLivingStatus(context.initialIsLiving ?? false);
    setConfirmDelete(false);
    setSaving(false);
    setEvidenceExpanded(Boolean(init.source?.trim()));
    setEvidenceMedia([]);
    setEvidenceError(null);
    setGalleryPickerOpen(false);
    setTogglingAssetId(null);
  }, [context, spouseOptions]);

  const savedEventId =
    context?.mode === 'edit' && context.sourceId ? context.sourceId : null;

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

  if (!context) return null;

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

    const clearDeathFields = isDeathStatusModal && isLivingStatus;

    setSaving(true);
    try {
      await onSubmit(context, {
        type: eventType,
        subType: subType.trim() || null,
        structuredDate: clearDeathFields ? null : structuredDate,
        place: clearDeathFields ? null : place.trim() || null,
        structuredPlace: null,
        cause: clearDeathFields || !showCause ? null : cause.trim() || null,
        agency: clearDeathFields || !showAgency ? null : agency.trim() || null,
        source: clearDeathFields ? null : source.trim() || null,
        description: clearDeathFields
          ? ''
          : showDescription
            ? description
            : context.initialEvent.description || '',
        ...(isDeathStatusModal ? { isLiving: isLivingStatus } : {}),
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
              {/* 三大分类分区平铺，一步直选 */}
              <div
                role="radiogroup"
                aria-label="事件类型"
                data-testid="event-group-tiles"
                className="space-y-3"
              >
                {eventTypeGroups.map((group) => (
                  <div key={group.label}>
                    <div className="mb-1.5">
                      <span className="text-[12px] font-medium text-muted-foreground">
                        {group.label}
                      </span>
                    </div>
                      <div
                        data-testid="event-type-tiles"
                        className="flex flex-wrap gap-2"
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
                  ))}
              </div>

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
                  地点
                </label>
                <ClanPlaceInput
                  id={placeInputId}
                  value={place}
                  onChange={setPlace}
                  clanPersons={allPersons}
                  className={inputClass}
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
                    className={inputClass}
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
                    className={inputClass}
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
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>
              )}

              {/* 轻量事件级出处与证据照片（ADR-0159） */}
              <div className="pt-2 border-t border-border/50">
                <button
                  type="button"
                  data-testid="event-evidence-toggle"
                  aria-expanded={evidenceExpanded}
                  onClick={() => setEvidenceExpanded((v) => !v)}
                  className="flex w-full items-center justify-between py-1 text-[13px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                >
                  <span className="inline-flex items-center gap-1">
                    {evidenceExpanded ? (
                      <ChevronDown size={14} aria-hidden="true" />
                    ) : (
                      <ChevronRight size={14} aria-hidden="true" />
                    )}
                    <span>出处与考证</span>
                  </span>
                  {!evidenceExpanded &&
                    (source.trim() || evidenceMedia.length > 0) && (
                      <span className="text-[11px] font-normal text-muted-foreground tabular-nums">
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
                  <div className="mt-3 space-y-3">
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
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <span className={labelClass}>证据照片</span>
                      {projectId && savedEventId ? (
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            {evidenceMedia.map((item) => {
                              const fileName =
                                item.asset.objectKey.split('/').pop() ??
                                item.asset.objectKey;
                              const url = projectMediaUrl(projectId, fileName);
                              return (
                                <div
                                  key={item.link.id}
                                  className="group relative h-16 w-16 rounded-md border border-border overflow-hidden bg-muted/40"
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
                                    className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-white opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                                  >
                                    <X size={11} aria-hidden="true" />
                                  </button>
                                </div>
                              );
                            })}

                            <button
                              type="button"
                              disabled={evidenceLoading}
                              onClick={() => setGalleryPickerOpen((v) => !v)}
                              className={cn(
                                'flex h-16 px-2.5 flex-col items-center justify-center gap-1 rounded-md border border-dashed text-[11px] transition-colors cursor-pointer disabled:opacity-50',
                                galleryPickerOpen
                                  ? 'border-primary bg-primary/5 text-primary'
                                  : 'border-border bg-card text-muted-foreground hover:border-primary/60 hover:text-foreground',
                              )}
                            >
                              <Images size={16} aria-hidden="true" />
                              <span>从照片选择</span>
                            </button>

                            <button
                              type="button"
                              disabled={evidenceUploading || evidenceLoading}
                              onClick={() =>
                                evidenceFileInputRef.current?.click()
                              }
                              className="flex h-16 px-2.5 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border bg-card text-[11px] text-muted-foreground hover:border-primary/60 hover:text-foreground transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <ImagePlus size={16} aria-hidden="true" />
                              <span>
                                {evidenceUploading ? '上传中' : '上传新照片'}
                              </span>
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
                            <div className="rounded-md border border-border bg-card p-2.5 space-y-2">
                              <div className="flex items-center justify-between text-[12px] text-muted-foreground">
                                <span>选择个人照片栏中的照片引用到此事件</span>
                                <button
                                  type="button"
                                  onClick={() => setGalleryPickerOpen(false)}
                                  className="text-muted-foreground hover:text-foreground cursor-pointer"
                                >
                                  收起
                                </button>
                              </div>
                              {uniqueGalleryItems.length === 0 ? (
                                <p className="text-[12px] text-placeholder py-1">
                                  照片栏暂无照片，可直接点击右侧「上传新照片」
                                </p>
                              ) : (
                                <div className="grid grid-cols-6 gap-1.5">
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
                                    const busy =
                                      togglingAssetId === gItem.asset.id;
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
                                          'relative aspect-square rounded overflow-hidden border transition-all cursor-pointer disabled:opacity-60',
                                          selected
                                            ? 'border-primary ring-2 ring-primary/30'
                                            : 'border-border hover:border-primary/60',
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
                        <p className="text-[12px] text-muted-foreground">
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
