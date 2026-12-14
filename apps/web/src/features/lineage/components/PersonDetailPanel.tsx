import React, { useEffect, useMemo, useState } from 'react';
import { Camera, ChevronDown, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { cn } from '../../../lib/utils';
import type { PersonDto } from '../api';
import type { LineageGraphIndex } from '../domain/lineageGraphIndex';
import type { PersonAggregateMutation } from '../domain/lineageSession';
import {
  generatePersonBiography,
  isBiographyManuallyEdited,
} from '../domain/personBiographyGenerator';
import {
  canBindPersonAsSelf,
  type PersonSelfBindingState,
} from '../domain/lineageSelfBinding';
import { usePersonDetailController } from '../hooks/usePersonDetailController';
import type { UsePersonDetailResult } from '../hooks/usePersonDetail';
import { getGenderBarClass } from '../utils/lineageTheme';
import { formatAliasItemDisplayName } from '../utils/personAliases';
import {
  formatPersonGregorianLifespan,
  formatVitalGenderText,
  getPersonAvatarUrl,
  getPersonGender,
  getPersonGeneration,
  getPersonGivenName,
} from '../utils/personDisplay';
import {
  PersonAttributeModal,
  type AttributeModalContext,
} from './PersonAttributeModal';
import { PersonAttributesSection } from './PersonAttributesSection';
import { PersonAvatarPortrait } from './PersonAvatarPortrait';
import { PersonEventModal, type SpouseOption } from './PersonEventModal';
import { PersonFactsSection } from './PersonFactsSection';
import { PersonFamilySection } from './PersonFamilySection';
import { PersonGallerySection } from './PersonGallerySection';
import { PersonPortraitModal } from './PersonPortraitModal';
import {
  PersonRelationModal,
  type RelationEditContext,
} from './PersonRelationModal';
import { PersonVitalEditModal } from './PersonVitalEditModal';

type SectionKey =
  | 'biography'
  | 'basic'
  | 'attributes'
  | 'family'
  | 'events'
  | 'gallery';

const COLLAPSE_STORAGE_KEY = 'yunpu:person-drawer:collapsed:v3';

function loadCollapsedSections(): Partial<Record<SectionKey, boolean>> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(COLLAPSE_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<Record<SectionKey, boolean>>;
  } catch {
    return {};
  }
}

interface PersonDetailPanelProps {
  projectId?: string;
  person: PersonDto | null;
  personDetail: UsePersonDetailResult;
  allPersons: PersonDto[];
  graphIndex?: LineageGraphIndex;
  clanSurname?: string;
  onSelectPerson?: (personId: string) => void;
  onUpdatePersonAggregate: (
    id: string,
    mutation: PersonAggregateMutation,
  ) => Promise<boolean> | void;
  onDeletePerson: (id: string) => void;
  mutationError?: string | null;
  onClearMutationError?: () => void;
  width: number;
  onClose?: () => void;
  selfBinding?: PersonSelfBindingState;
  readOnly?: boolean;
}

/**
 * 人物详情抽屉（ADR-0087 六段式）：
 * 顺序为「[行传] → [基本] → [属性]（空态默认折叠）→ [家庭]（默认折叠，点击编辑关系）→ [事件] → [照片]」；
 * 头部带性别色条、肖像、姓名/世代/排行/称谓徽章与生卒|年龄展示。
 */
export const PersonDetailPanel: React.FC<PersonDetailPanelProps> = ({
  projectId,
  person,
  personDetail,
  allPersons,
  graphIndex,
  clanSurname = '',
  onSelectPerson,
  onUpdatePersonAggregate,
  onDeletePerson,
  mutationError,
  onClearMutationError,
  width,
  onClose,
  selfBinding,
  readOnly = false,
}) => {
  const {
    effectiveGraphIndex,
    header,
    vitals,
    events,
    aliases,
    family,
    portrait,
  } = usePersonDetailController({
    projectId,
    person,
    allPersons,
    graphIndex,
    clanSurname,
    onUpdatePersonAggregate,
  });

  const [collapsedMap, setCollapsedMap] = useState<
    Partial<Record<SectionKey, boolean>>
  >(loadCollapsedSections);
  const [attributesManualCollapsed, setAttributesManualCollapsed] = useState<
    boolean | null
  >(null);

  const [attributeModalCtx, setAttributeModalCtx] =
    useState<AttributeModalContext | null>(null);
  const [relationModalCtx, setRelationModalCtx] =
    useState<RelationEditContext | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const [editingBio, setEditingBio] = useState(false);
  const [bioExpanded, setBioExpanded] = useState(false);
  const [bioDraft, setBioDraft] = useState('');
  const [savingBio, setSavingBio] = useState(false);

  const isSectionCollapsed = (key: SectionKey): boolean => {
    if (key in collapsedMap) return Boolean(collapsedMap[key]);
    return key === 'family';
  };

  const toggleSection = (key: SectionKey) => {
    setCollapsedMap((prev) => {
      const current = key in prev ? Boolean(prev[key]) : key === 'family';
      const next = { ...prev, [key]: !current };
      try {
        window.localStorage.setItem(COLLAPSE_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  useEffect(() => {
    setAttributeModalCtx(null);
    setRelationModalCtx(null);
    setDeleteDialogOpen(false);
    setEditingBio(false);
    setBioExpanded(false);
    setSavingBio(false);
    setAttributesManualCollapsed(null);
    setBioDraft(person?.biography ?? '');
  }, [person?.id]);

  useEffect(() => {
    if (!editingBio) {
      setBioDraft(person?.biography ?? '');
    }
  }, [person?.biography, editingBio]);

  const autoBiography = useMemo(() => {
    if (!person) return '';
    return generatePersonBiography(person, allPersons, effectiveGraphIndex, {
      clanSurname,
    });
  }, [person, allPersons, effectiveGraphIndex, clanSurname]);

  const spouseOptions = useMemo<SpouseOption[]>(() => {
    if (!family.model) return [];
    const options: SpouseOption[] = [];
    for (const unit of family.model.coupleUnits) {
      if (!unit.relationId) continue;
      const spouseName = unit.topItem.isFocus
        ? (unit.bottomItem?.displayName ?? '')
        : unit.topItem.displayName;
      if (spouseName) {
        options.push({ relationId: unit.relationId, spouseName });
      }
    }
    return options;
  }, [family.model]);

  if (!person) return null;

  const gender = getPersonGender(person);
  const avatarUrl = getPersonAvatarUrl(projectId, person);
  const lifespanText = formatPersonGregorianLifespan(person);
  const genderStripeClass = getGenderBarClass(gender);
  const generation = getPersonGeneration(person.id, effectiveGraphIndex);
  const givenName = getPersonGivenName(person);

  const displayedBiography = person.biography?.trim() || autoBiography;
  const isLongBiography =
    displayedBiography.length > 120 || displayedBiography.includes('\n');

  const startEditBio = () => {
    setBioDraft(person.biography?.trim() || autoBiography);
    setEditingBio(true);
    if (isSectionCollapsed('biography')) {
      toggleSection('biography');
    }
  };

  const regenerateBioDraft = () => {
    setBioDraft(autoBiography);
  };

  const commitBio = async () => {
    if (savingBio) return;
    const trimmed = bioDraft.trim();
    const isManual =
      trimmed.length > 0 && trimmed !== autoBiography.trim();
    const currentManual = isBiographyManuallyEdited(person);
    if (
      trimmed === (person.biography?.trim() ?? '') &&
      isManual === currentManual
    ) {
      setEditingBio(false);
      return;
    }
    setSavingBio(true);
    try {
      const result = await onUpdatePersonAggregate(person.id, {
        person: {
          biography: trimmed || null,
          biographyManual: isManual,
        },
      });
      if (result !== false) {
        setEditingBio(false);
      }
    } finally {
      setSavingBio(false);
    }
  };

  const cancelBio = () => {
    if (savingBio) return;
    setEditingBio(false);
    setBioDraft(person.biography ?? '');
  };

  const bioCollapsed = isSectionCollapsed('biography');
  const basicCollapsed = isSectionCollapsed('basic');
  const attributesCollapsed =
    attributesManualCollapsed !== null
      ? attributesManualCollapsed
      : personDetail.attributes.length === 0;
  const familyCollapsed = isSectionCollapsed('family');
  const eventsCollapsed = isSectionCollapsed('events');
  const galleryCollapsed = isSectionCollapsed('gallery');

  const topErrorMessage = mutationError || personDetail.actionError;

  const hasRelationTitle = Boolean(person.relationTitle?.trim());
  const hasGenerationWord = Boolean(person.generationWord?.trim());

  return (
    <aside
      style={{ width }}
      aria-label="人物详情抽屉"
      className="h-full max-w-[calc(100%-48px)] bg-card text-foreground border-l border-border flex flex-col overflow-hidden shrink-0 relative z-20"
    >
      {/* 头部：顶部性别色条 + 肖像 + 姓名/世代/排行/称谓徽章 + 生卒|年龄 + 右上角删除与关闭 */}
      <div className="shrink-0 bg-[var(--surface-subtle)] border-b border-border relative">
        <div
          aria-hidden="true"
          className={cn('h-[3px] w-full', genderStripeClass)}
        />
        <div className="px-6 py-4 relative">
          <div className="absolute top-3.5 right-3.5 flex items-center gap-1">
            {!readOnly && (
              <button
                type="button"
                disabled={header.isRoot}
                aria-label={header.isRoot ? '始祖不可删除' : '删除此人'}
                title={header.isRoot ? '始祖不可删除' : '删除此人'}
                onClick={() => setDeleteDialogOpen(true)}
                className="w-8 h-8 rounded-md flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Trash2 size={16} aria-hidden="true" />
              </button>
            )}

            {onClose && (
              <button
                type="button"
                aria-label="关闭人物抽屉"
                onClick={onClose}
                className="w-8 h-8 rounded-md flex items-center justify-center text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X size={17} strokeWidth={2} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-3.5 pr-16">
            {readOnly ? (
              <div className="relative rounded-full shrink-0">
                <PersonAvatarPortrait
                  avatarUrl={avatarUrl}
                  displayName={header.displayName}
                  gender={gender}
                  sizeClass="w-14 h-14"
                  textClass="text-[20px]"
                />
              </div>
            ) : (
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => portrait.setOpen(true)}
                aria-label="管理肖像"
                className="group relative rounded-full shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <PersonAvatarPortrait
                  avatarUrl={avatarUrl}
                  displayName={header.displayName}
                  gender={gender}
                  sizeClass="w-14 h-14"
                  textClass="text-[20px]"
                />
                <span
                  className={cn(
                    'absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-card border border-border text-muted-foreground group-hover:text-primary flex items-center justify-center transition-opacity',
                    avatarUrl
                      ? 'opacity-0 group-hover:opacity-100'
                      : 'opacity-100',
                  )}
                >
                  <Camera size={11} aria-hidden="true" />
                </span>
              </button>
            )}

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                {readOnly ? (
                  <span className="yp-h2 truncate text-left px-1 -mx-1">
                    {header.displayName}
                  </span>
                ) : (
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    onClick={() => vitals.openEdit('name')}
                    className="yp-h2 truncate text-left rounded px-1 -mx-1 hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {header.displayName}
                  </button>
                )}
                {generation !== null && (
                  <span
                    data-testid="header-generation-badge"
                    className="inline-flex items-center px-1.5 py-0.5 rounded bg-muted text-[11px] font-medium text-muted-foreground leading-none tabular-nums shrink-0"
                  >
                    第 {generation} 世
                  </span>
                )}
                {header.rankBadge && (
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-muted text-[11px] font-medium text-muted-foreground leading-none shrink-0">
                    {header.rankBadge}
                  </span>
                )}
                {selfBinding?.isSelfBound ? (
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-600/15 text-emerald-700 dark:text-emerald-400 text-[11px] font-semibold leading-none shrink-0">
                    我
                  </span>
                ) : selfBinding?.kinshipTitle ? (
                  <span
                    className="inline-flex items-center px-1.5 py-0.5 rounded bg-primary/10 text-primary text-[11px] font-medium leading-none shrink-0"
                    title={`相对于我的亲属称谓：${selfBinding.kinshipTitle}`}
                  >
                    {selfBinding.kinshipTitle}
                  </span>
                ) : null}
              </div>

              <div className="mt-1 flex items-center gap-2 flex-wrap">
                <span className="text-[13px] text-muted-foreground tabular-nums leading-none">
                  {lifespanText}
                </span>
                {selfBinding?.isSelfBound ? (
                  <button
                    type="button"
                    disabled={selfBinding.busy}
                    onClick={selfBinding.onUnbindSelf}
                    className="text-[11px] text-muted-foreground hover:text-destructive underline underline-offset-2 cursor-pointer disabled:opacity-50"
                  >
                    解除本人绑定
                  </button>
                ) : selfBinding &&
                  canBindPersonAsSelf({
                    hasSelfBinding: selfBinding.hasSelfBinding,
                    isSelfBound: selfBinding.isSelfBound,
                    isLiving: person.isLiving,
                  }) ? (
                  <button
                    type="button"
                    disabled={selfBinding.busy}
                    onClick={() => selfBinding.onBindSelf(person)}
                    title={
                      selfBinding.canDirectBind
                        ? '直接将此人物绑定为我'
                        : '通过预留手机号短信验证码绑定为我'
                    }
                    className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline underline-offset-2 cursor-pointer disabled:opacity-50"
                  >
                    绑定为我
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 主内容流（ADR-0087 六段式）：行传 → 基本 → 属性（空态默认折叠）→ 家庭（默认折叠）→ 事件 → 照片 */}
      <div className="flex-1 min-h-0 overflow-y-auto [scrollbar-gutter:stable] bg-card">
        {personDetail.detailError && (
          <div
            role="alert"
            className="mx-6 mt-3 rounded-md bg-destructive/10 text-destructive px-3 py-2 text-[13px] flex items-center justify-between gap-2"
          >
            <span>完整档案加载失败：{personDetail.detailError}</span>
            <button
              type="button"
              disabled={personDetail.detailStatus === 'loading'}
              onClick={() => void personDetail.retryDetail()}
              className="shrink-0 font-medium underline hover:no-underline cursor-pointer disabled:opacity-50"
            >
              {personDetail.detailStatus === 'loading' ? '重试中…' : '重试'}
            </button>
          </div>
        )}

        {topErrorMessage && (
          <div
            role="alert"
            className="mx-6 mt-3 rounded-md bg-destructive/10 text-destructive px-3 py-2 text-[13px] flex items-center justify-between gap-2"
          >
            <span>{topErrorMessage}</span>
            <button
              type="button"
              aria-label="关闭"
              onClick={() => {
                if (mutationError) onClearMutationError?.();
                if (personDetail.actionError) personDetail.clearActionError();
              }}
              className="shrink-0 cursor-pointer"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        )}

        {/* 1. 行传（置顶导语） */}
        <section
          data-testid="section-card-biography"
          className="px-6 py-4 border-b border-border/60"
        >
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              aria-expanded={!bioCollapsed}
              onClick={() => toggleSection('biography')}
              className="inline-flex items-center gap-1.5 yp-h3 text-foreground hover:text-primary transition-colors cursor-pointer"
            >
              <ChevronDown
                size={15}
                aria-hidden="true"
                className={cn(
                  'text-muted-foreground transition-transform duration-[var(--motion-fast)]',
                  bioCollapsed ? '-rotate-90' : '',
                )}
              />
              <span>行传</span>
            </button>

            {!editingBio && !readOnly && (
              <button
                type="button"
                aria-label="编辑行传"
                onClick={startEditBio}
                className="inline-flex items-center px-2 py-0.5 rounded text-[13px] font-medium text-primary hover:bg-[var(--surface-active)] transition-colors cursor-pointer"
              >
                编辑
              </button>
            )}
          </div>

          <div
            data-state={bioCollapsed ? 'closed' : 'open'}
            className="yp-accordion-grid"
          >
            <div className="yp-accordion-inner">
              <div className="mt-2.5">
                {!readOnly && editingBio ? (
                  <div className="space-y-2">
                    <textarea
                      autoFocus
                      rows={4}
                      value={bioDraft}
                      onChange={(e) => setBioDraft(e.target.value)}
                      disabled={savingBio}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                          void commitBio();
                        }
                        if (e.key === 'Escape') {
                          cancelBio();
                        }
                      }}
                      className="w-full rounded-md border border-border bg-card px-3 py-2 text-[14px] text-foreground leading-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring resize-y disabled:opacity-60"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        disabled={savingBio || !autoBiography}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={regenerateBioDraft}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-border bg-card text-[13px] text-foreground hover:bg-[var(--surface-hover)] cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw size={13} aria-hidden="true" />
                        <span>重新自动生成</span>
                      </button>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={savingBio}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={cancelBio}
                          className="px-3 py-1 rounded-md border border-border bg-card text-[13px] text-foreground hover:bg-[var(--surface-hover)] cursor-pointer disabled:opacity-50"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          disabled={savingBio}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => void commitBio()}
                          className="px-3 py-1 rounded-md bg-primary text-primary-foreground text-[13px] font-medium cursor-pointer disabled:opacity-50"
                        >
                          {savingBio ? '保存中…' : '保存'}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="border-l-2 border-primary/25 pl-3 py-0.5">
                    {displayedBiography ? (
                      <>
                        {readOnly ? (
                          <p
                            className={cn(
                              'text-[14px] text-foreground leading-6 whitespace-pre-wrap',
                              isLongBiography && !bioExpanded && 'line-clamp-4',
                            )}
                          >
                            {displayedBiography}
                          </p>
                        ) : (
                          <button
                            type="button"
                            onClick={startEditBio}
                            className="w-full text-left rounded-sm hover:text-primary/90 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <p
                              className={cn(
                                'text-[14px] text-foreground leading-6 whitespace-pre-wrap',
                                isLongBiography && !bioExpanded && 'line-clamp-4',
                              )}
                            >
                              {displayedBiography}
                            </p>
                          </button>
                        )}
                        {isLongBiography && (
                          <button
                            type="button"
                            onClick={() => setBioExpanded((prev) => !prev)}
                            className="mt-1 text-[12px] font-medium text-primary hover:underline underline-offset-2 cursor-pointer"
                          >
                            {bioExpanded ? '收起' : '展开全文'}
                          </button>
                        )}
                      </>
                    ) : readOnly ? (
                      <span className="text-[14px] text-placeholder">
                        暂无行传
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={startEditBio}
                        className="text-[14px] text-placeholder hover:text-primary transition-colors cursor-pointer"
                      >
                        添加行传
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 2. 基本（无背景无阴影、自适应 2 列、仅展示可编辑核心字段 + 非空排行/字辈） */}
        <section
          data-testid="section-card-basic"
          className="px-6 py-4 border-b border-border/60"
        >
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              aria-expanded={!basicCollapsed}
              onClick={() => toggleSection('basic')}
              className="inline-flex items-center gap-1.5 yp-h3 text-foreground hover:text-primary transition-colors cursor-pointer"
            >
              <ChevronDown
                size={15}
                aria-hidden="true"
                className={cn(
                  'text-muted-foreground transition-transform duration-[var(--motion-fast)]',
                  basicCollapsed ? '-rotate-90' : '',
                )}
              />
              <span>基本</span>
            </button>

            {!readOnly && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="新增名号"
                  aria-haspopup="dialog"
                  onClick={() => setAttributeModalCtx({ mode: 'create_alias' })}
                  className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded text-[13px] font-medium text-muted-foreground hover:text-primary hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                >
                  <Plus size={13} aria-hidden="true" />
                  <span>名号</span>
                </button>
                <button
                  type="button"
                  aria-label="编辑基本资料"
                  aria-haspopup="dialog"
                  onClick={() => vitals.openEdit('name')}
                  className="inline-flex items-center px-2 py-0.5 rounded text-[13px] font-medium text-primary hover:bg-[var(--surface-active)] transition-colors cursor-pointer"
                >
                  编辑
                </button>
              </div>
            )}
          </div>

          <div
            data-state={basicCollapsed ? 'closed' : 'open'}
            className="yp-accordion-grid"
          >
            <div className="yp-accordion-inner">
              <dl className="mt-2.5 grid grid-cols-2 gap-x-6 gap-y-3">
                <div className="min-w-0">
                  <dt className="text-[12px] text-muted-foreground">姓氏</dt>
                  <dd className="mt-0.5 text-[14px] font-medium text-foreground truncate">
                    {person.surname || '—'}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[12px] text-muted-foreground">名字</dt>
                  <dd className="mt-0.5 text-[14px] font-medium text-foreground truncate">
                    {givenName || '—'}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[12px] text-muted-foreground">性别</dt>
                  <dd className="mt-0.5 text-[14px] font-medium text-foreground">
                    {formatVitalGenderText(person.sex)}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[12px] text-muted-foreground">状态</dt>
                  <dd className="mt-0.5 text-[14px] font-medium text-foreground">
                    {person.isLiving ? '在世' : '已故'}
                  </dd>
                </div>
                {hasRelationTitle && (
                  <div className="min-w-0">
                    <dt className="text-[12px] text-muted-foreground">排行</dt>
                    <dd className="mt-0.5 text-[14px] font-medium text-foreground truncate">
                      {person.relationTitle}
                    </dd>
                  </div>
                )}
                {hasGenerationWord && (
                  <div className="min-w-0">
                    <dt className="text-[12px] text-muted-foreground">字辈</dt>
                    <dd className="mt-0.5 text-[14px] font-medium text-foreground truncate">
                      {person.generationWord}
                    </dd>
                  </div>
                )}
              </dl>

              {aliases.items.length > 0 && (
                <div className="mt-3 pt-2.5 border-t border-border/40 grid grid-cols-2 gap-x-6 gap-y-2">
                  {aliases.items.map((item, idx) => {
                    const aliasName = formatAliasItemDisplayName(item);
                    const isLongAlias = aliasName.length > 10;
                    const inner = (
                      <>
                        <span className="block text-[12px] text-muted-foreground truncate">
                          {item.type || '名号'}
                        </span>
                        <span className="mt-0.5 block text-[14px] font-medium text-foreground break-words">
                          {aliasName}
                        </span>
                      </>
                    );
                    if (readOnly) {
                      return (
                        <div
                          key={item.id || `alias-${idx}`}
                          data-testid="basic-alias-item"
                          className={cn(
                            'min-w-0 text-left',
                            isLongAlias && 'col-span-2',
                          )}
                        >
                          {inner}
                        </div>
                      );
                    }
                    return (
                      <button
                        key={item.id || `alias-${idx}`}
                        type="button"
                        data-testid="basic-alias-item"
                        aria-haspopup="dialog"
                        onClick={() =>
                          setAttributeModalCtx({
                            mode: 'edit_alias',
                            index: idx,
                            alias: item,
                          })
                        }
                        className={cn(
                          'min-w-0 text-left rounded-md px-1.5 py-1 -mx-1.5 hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          isLongAlias && 'col-span-2',
                        )}
                      >
                        {inner}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* 3. 属性（无内容时默认折叠，标题栏常驻 + 新增） */}
        <PersonAttributesSection
          readOnly={readOnly}
          attributes={personDetail.attributes}
          collapsed={attributesCollapsed}
          onToggleCollapse={() =>
            setAttributesManualCollapsed(!attributesCollapsed)
          }
          onCreate={() => setAttributeModalCtx({ mode: 'create' })}
          onEditAttribute={(attribute) =>
            setAttributeModalCtx({ mode: 'edit_attribute', attribute })
          }
        />

        {/* 4. 家庭（默认折叠，点击配偶/父母/子女弹窗编辑关系，兄弟姐妹不可点击） */}
        {family.model?.hasAnyFamily && (
          <section
            data-testid="section-card-family"
            className="px-6 py-4 border-b border-border/60"
          >
            <button
              type="button"
              aria-expanded={!familyCollapsed}
              onClick={() => toggleSection('family')}
              className="inline-flex items-center gap-1.5 yp-h3 text-foreground hover:text-primary transition-colors cursor-pointer"
            >
              <ChevronDown
                size={15}
                aria-hidden="true"
                className={cn(
                  'text-muted-foreground transition-transform duration-[var(--motion-fast)]',
                  familyCollapsed ? '-rotate-90' : '',
                )}
              />
              <span>家庭</span>
              {familyCollapsed && family.model.totalMemberCount > 0 && (
                <span className="text-[12px] font-mono font-normal text-muted-foreground tabular-nums">
                  {family.model.totalMemberCount}
                </span>
              )}
            </button>

            <div
              data-state={familyCollapsed ? 'closed' : 'open'}
              className="yp-accordion-grid"
            >
              <div className="yp-accordion-inner">
                <div className="mt-2.5">
                  <PersonFamilySection
                    key={person.id}
                    model={family.model}
                    isWide={width >= 520}
                    readOnly={readOnly}
                    onSelectPerson={(targetId) => onSelectPerson?.(targetId)}
                    onEditRelation={(item) =>
                      setRelationModalCtx({
                        targetItem: item,
                        focusDisplayName: header.displayName,
                      })
                    }
                  />
                </div>
              </div>
            </div>
          </section>
        )}

        {/* 5. 事件 */}
        <PersonFactsSection
          readOnly={readOnly}
          person={person}
          personalEvents={events.items}
          familyModel={family.model}
          collapsed={eventsCollapsed}
          onToggleCollapse={() => toggleSection('events')}
          onEditBirth={vitals.openBirthEvent}
          onEditDeath={vitals.openDeathEvent}
          onEditPersonalEvent={events.openEditPersonal}
          onEditCoupleEvent={events.openEditCouple}
          onCreateFact={events.openCreate}
        />

        {/* 6. 照片 */}
        {projectId && (
          <PersonGallerySection
            readOnly={readOnly}
            projectId={projectId}
            personName={header.displayName}
            items={personDetail.mediaItems}
            loading={personDetail.mediaStatus === 'loading'}
            errorMessage={personDetail.mediaError}
            actionError={personDetail.actionError}
            onRetry={() => void personDetail.retryMedia()}
            collapsed={galleryCollapsed}
            onToggleCollapse={() => toggleSection('gallery')}
            onUploadFile={async (file) => {
              const entry = await personDetail.uploadGalleryImage(file);
              if (!entry) {
                throw new Error(
                  personDetail.session.getSnapshot().actionError ||
                    '上传图片失败，请重试',
                );
              }
              return entry;
            }}
            onSetAsAvatar={personDetail.setGalleryItemAsAvatar}
            onDeleteLink={personDetail.deleteMediaLink}
          />
        )}
      </div>

      {!readOnly && (
        <>
          <ConfirmDialog
            open={deleteDialogOpen}
            onOpenChange={setDeleteDialogOpen}
            destructive
            title={`删除「${header.displayName}」`}
            desc="删除后将同时移除该人物的相关关系与档案记录，此操作无法撤销。"
            cancelBtnText="取消"
            confirmText="确认删除"
            handleConfirm={() => {
              setDeleteDialogOpen(false);
              onDeletePerson(person.id);
            }}
          />

          <PersonPortraitModal
            isOpen={portrait.open}
            projectId={projectId}
            person={person}
            displayName={header.displayName}
            mediaItems={personDetail.mediaItems}
            actionError={personDetail.actionError}
            onClose={() => portrait.setOpen(false)}
            onUploadAvatar={personDetail.uploadAndSetAvatar}
            onRemoveAvatar={personDetail.removeActiveAvatar}
            onDeleteMediaLink={personDetail.deleteMediaLink}
          />

          <PersonEventModal
            context={events.editContext}
            personDisplayName={events.targetDisplayName}
            allPersons={allPersons}
            spouseOptions={spouseOptions}
            errorMessage={mutationError}
            onClose={events.closeEdit}
            onSubmit={events.submit}
            onDelete={events.remove}
          />

          <PersonVitalEditModal
            field={vitals.quickEditField}
            person={person}
            clanSurname={clanSurname}
            graphIndex={effectiveGraphIndex}
            errorMessage={mutationError}
            onClose={vitals.closeEdit}
            onSave={(mutation) => onUpdatePersonAggregate(person.id, mutation)}
          />

          <PersonAttributeModal
            context={attributeModalCtx}
            actionError={topErrorMessage}
            onClose={() => setAttributeModalCtx(null)}
            onSaveAlias={aliases.save}
            onDeleteAlias={aliases.remove}
            onCreateAttribute={
              projectId
                ? async (payload) => {
                    const created = await personDetail.createAttribute(payload);
                    if (created) {
                      setAttributesManualCollapsed(false);
                    }
                    return created;
                  }
                : undefined
            }
            onUpdateAttribute={
              projectId ? personDetail.updateAttribute : undefined
            }
            onDeleteAttribute={
              projectId ? personDetail.deleteAttribute : undefined
            }
          />

          <PersonRelationModal
            context={relationModalCtx}
            errorMessage={mutationError}
            onClose={() => setRelationModalCtx(null)}
            onNavigateToPerson={onSelectPerson}
            onSave={(patch) =>
              onUpdatePersonAggregate(person.id, {
                relations: { update: [patch] },
              })
            }
            onDelete={(relationId) =>
              onUpdatePersonAggregate(person.id, {
                relations: { deleteIds: [relationId] },
              })
            }
          />
        </>
      )}
    </aside>
  );
};
