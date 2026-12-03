import React, { useEffect, useMemo, useState } from 'react';
import { Camera, ChevronDown, Sunrise, Sunset, Trash2, X } from 'lucide-react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { cn } from '../../../lib/utils';
import { getPersonDateDisplay } from '../../date-input';
import { getPersonPlaceDisplay } from '../../place-input';
import type { LineageGraphIndex } from '../domain/lineageGraphIndex';
import { usePersonDetailController } from '../hooks/usePersonDetailController';
import { usePersonExtendedData } from '../hooks/usePersonExtendedData';
import type { PersonRecord } from '../types';
import {
  calculateAgeDisplay,
  formatVitalGenderText,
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
import { PersonVitalEditModal } from './PersonVitalEditModal';

type SectionKey = 'biography' | 'family' | 'facts' | 'attributes' | 'gallery';

const COLLAPSE_STORAGE_KEY = 'yunpu:person-drawer:collapsed';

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
  person: PersonRecord | null;
  allPersons: PersonRecord[];
  graphIndex?: LineageGraphIndex;
  clanSurname?: string;
  onSelectPerson?: (personId: string) => void;
  onUpdatePerson: (
    id: string,
    updates: Partial<PersonRecord>,
  ) => Promise<boolean> | void;
  onDeletePerson: (id: string) => void;
  mutationError?: string | null;
  onClearMutationError?: () => void;
  width: number;
  onClose?: () => void;
  onUploadPortrait?: (
    blob: Blob,
    contentType: string,
  ) => Promise<{ key: string; url: string }>;
}

/**
 * 人物详情抽屉（ADR-0043）：
 * 单页 5 个可折叠段落（传记 → 关系 → 事实 → 属性 → 照片），
 * 字号对齐 domain.css 全站排版阶梯，删除操作收入右上角「更多」菜单与二次确认弹窗。
 */
export const PersonDetailPanel: React.FC<PersonDetailPanelProps> = ({
  projectId,
  person,
  allPersons,
  graphIndex,
  clanSurname = '',
  onSelectPerson,
  onUpdatePerson,
  onDeletePerson,
  mutationError,
  onClearMutationError,
  width,
  onClose,
  onUploadPortrait,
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
    person,
    allPersons,
    graphIndex,
    clanSurname,
    onUpdatePerson,
  });

  const extended = usePersonExtendedData(projectId, person?.id ?? null);

  const [collapsedMap, setCollapsedMap] = useState<
    Partial<Record<SectionKey, boolean>>
  >(loadCollapsedSections);

  const [attributeModalCtx, setAttributeModalCtx] =
    useState<AttributeModalContext | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const [editingBio, setEditingBio] = useState(false);
  const [bioDraft, setBioDraft] = useState('');
  const [savingBio, setSavingBio] = useState(false);

  const toggleSection = (key: SectionKey) => {
    setCollapsedMap((prev) => {
      const next = { ...prev, [key]: !prev[key] };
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
    setDeleteDialogOpen(false);
    setEditingBio(false);
    setSavingBio(false);
    setBioDraft(person?.biography ?? '');
  }, [person?.id]);

  useEffect(() => {
    if (!editingBio) {
      setBioDraft(person?.biography ?? '');
    }
  }, [person?.biography, editingBio]);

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

  const genderLabel = formatVitalGenderText(person.gender);
  const ageValue = calculateAgeDisplay(person);
  const birthDateText = getPersonDateDisplay(person, 'birth').trim();
  const birthPlaceText = getPersonPlaceDisplay(person, 'birth').trim();
  const birthLineText = [birthDateText, birthPlaceText].filter(Boolean).join(' ');
  const deathDateText = getPersonDateDisplay(person, 'death').trim();
  const deathPlaceText = getPersonPlaceDisplay(person, 'death').trim();
  const deathLineText = [deathDateText, deathPlaceText].filter(Boolean).join(' ');
  const showDeathLine =
    person.status === 'deceased' || Boolean(deathLineText);

  const commitBio = async () => {
    if (savingBio) return;
    const trimmed = bioDraft.trim();
    if (trimmed === (person.biography?.trim() ?? '')) {
      setEditingBio(false);
      return;
    }
    setSavingBio(true);
    try {
      const result = await onUpdatePerson(person.id, { biography: trimmed });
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

  const bioCollapsed = Boolean(collapsedMap.biography);
  const familyCollapsed = Boolean(collapsedMap.family);
  const factsCollapsed = Boolean(collapsedMap.facts);
  const attributesCollapsed = Boolean(collapsedMap.attributes);
  const galleryCollapsed = Boolean(collapsedMap.gallery);

  return (
    <aside
      style={{ width }}
      aria-label="人物详情抽屉"
      className="h-full max-w-[calc(100%-48px)] bg-card text-foreground border-l border-border flex flex-col overflow-hidden shrink-0 relative z-20"
    >
      {/* 1. 头部：肖像 + 姓名/性别/年龄 + 出生/死亡日期地点 + 右上角删除与关闭（ADR-0055） */}
      <div className="shrink-0 bg-[var(--surface-subtle)] border-b border-border px-6 py-4 relative">
        <div className="absolute top-3.5 right-3.5 flex items-center gap-1">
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

        <div className="flex items-start gap-3.5 pr-16">
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => portrait.setOpen(true)}
            aria-label="管理肖像"
            className="group relative rounded-full shrink-0 mt-0.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <PersonAvatarPortrait
              avatarUrl={person.avatarUrl}
              displayName={header.displayName}
              gender={person.gender}
              sizeClass="w-14 h-14"
              textClass="text-[20px]"
            />
            <span
              className={cn(
                'absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-card border border-border text-muted-foreground group-hover:text-primary flex items-center justify-center transition-opacity',
                person.avatarUrl
                  ? 'opacity-0 group-hover:opacity-100'
                  : 'opacity-100',
              )}
            >
              <Camera size={11} aria-hidden="true" />
            </span>
          </button>

          <div className="min-w-0 flex-1 space-y-1">
            {/* 第一行：姓名 / 性别 / 年龄 */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => vitals.openEdit('name')}
                className="yp-h2 truncate text-left rounded px-1 -mx-1 hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {header.displayName}
              </button>

              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => vitals.openEdit('gender')}
                className="inline-flex items-center px-1.5 py-0.5 rounded bg-muted text-[12px] leading-none text-muted-foreground hover:text-foreground hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {genderLabel}
              </button>

              {ageValue !== null && (
                <span className="text-[13px] text-muted-foreground tabular-nums leading-none">
                  {ageValue}岁
                </span>
              )}
            </div>

            {/* 第二行：出生日期 / 地点 */}
            <button
              type="button"
              aria-haspopup="dialog"
              aria-label="编辑出生信息"
              onClick={vitals.openBirthEvent}
              className="w-full flex items-center gap-1.5 text-left rounded px-1 -mx-1 py-0.5 text-[13px] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Sunrise
                size={13}
                aria-hidden="true"
                className="text-muted-foreground/80 shrink-0"
              />
              <span
                className={cn(
                  'min-w-0 flex-1 truncate tabular-nums',
                  birthLineText ? 'text-muted-foreground' : 'text-placeholder',
                )}
              >
                {birthLineText || '添加出生信息'}
              </span>
            </button>

            {/* 第三行：死亡日期 / 地点（若有） */}
            {showDeathLine && (
              <button
                type="button"
                aria-haspopup="dialog"
                aria-label="编辑去世信息"
                onClick={vitals.openDeathEvent}
                className="w-full flex items-center gap-1.5 text-left rounded px-1 -mx-1 py-0.5 text-[13px] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Sunset
                  size={13}
                  aria-hidden="true"
                  className="text-muted-foreground/80 shrink-0"
                />
                <span
                  className={cn(
                    'min-w-0 flex-1 truncate tabular-nums',
                    deathLineText ? 'text-muted-foreground' : 'text-placeholder',
                  )}
                >
                  {deathLineText || '添加去世信息'}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 2. 单页主内容流：传记 → 关系 → 事实 → 属性 → 照片 */}
      <div className="flex-1 min-h-0 overflow-y-auto [scrollbar-gutter:stable] bg-card">
        {(mutationError || extended.errorMessage) && (
          <div
            role="alert"
            className="mx-6 mt-3 rounded-md bg-destructive/10 text-destructive px-3 py-2 text-[13px] flex items-center justify-between gap-2"
          >
            <span>{mutationError || extended.errorMessage}</span>
            <button
              type="button"
              aria-label="关闭"
              onClick={() => {
                if (mutationError) onClearMutationError?.();
                if (extended.errorMessage) extended.clearError();
              }}
              className="shrink-0 cursor-pointer"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        )}

        {/* 1. 传记 */}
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
              <span>传记</span>
            </button>

            {!bioCollapsed && !editingBio && (
              <button
                type="button"
                aria-label="编辑传记"
                onClick={() => setEditingBio(true)}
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
              <div className="mt-2">
                {editingBio ? (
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
                    <div className="flex items-center justify-end gap-2">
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
                ) : (
                  <button
                    type="button"
                    onClick={() => setEditingBio(true)}
                    className="w-full text-left rounded-md px-2.5 py-2 hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {person.biography?.trim() ? (
                      <p className="text-[14px] text-foreground leading-6 whitespace-pre-wrap">
                        {person.biography.trim()}
                      </p>
                    ) : (
                      <span className="text-[14px] text-placeholder">
                        添加传记
                      </span>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 2. 关系 */}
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
              <span>关系</span>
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
                    onSelectPerson={(targetId) => onSelectPerson?.(targetId)}
                  />
                </div>
              </div>
            </div>
          </section>
        )}

        {/* 3. 事实 */}
        <PersonFactsSection
          person={person}
          personalEvents={events.items}
          familyModel={family.model}
          collapsed={factsCollapsed}
          onToggleCollapse={() => toggleSection('facts')}
          onEditBirth={vitals.openBirthEvent}
          onEditDeath={vitals.openDeathEvent}
          onEditPersonalEvent={events.openEditPersonal}
          onEditCoupleEvent={events.openEditCouple}
          onCreateFact={events.openCreate}
        />

        {/* 4. 属性 */}
        <PersonAttributesSection
          aliasItems={aliases.items}
          addresses={extended.addresses}
          attributes={extended.attributes}
          collapsed={attributesCollapsed}
          onToggleCollapse={() => toggleSection('attributes')}
          onCreate={() =>
            setAttributeModalCtx({
              mode: 'create',
              allowExtended: Boolean(projectId),
            })
          }
          onEditAlias={(alias, index) =>
            setAttributeModalCtx({ mode: 'edit_alias', index, alias })
          }
          onEditAddress={(address) =>
            setAttributeModalCtx({ mode: 'edit_address', address })
          }
          onEditAttribute={(attribute) =>
            setAttributeModalCtx({ mode: 'edit_attribute', attribute })
          }
        />

        {/* 5. 照片 */}
        {projectId && (
          <PersonGallerySection
            projectId={projectId}
            personName={header.displayName}
            items={extended.mediaItems}
            collapsed={galleryCollapsed}
            onToggleCollapse={() => toggleSection('gallery')}
            onUploadFile={extended.uploadGalleryImage}
            onSetAsAvatar={async (item) => {
              const updated = await extended.setGalleryItemAsAvatar(item);
              if (updated) {
                onUpdatePerson(person.id, {
                  avatarKey: updated.avatarKey,
                  avatarUrl: updated.avatarUrl,
                });
              }
            }}
            onDeleteLink={extended.deleteMediaLink}
          />
        )}
      </div>

      {/* 删除确认弹窗 */}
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

      {/* 肖像照片管理弹窗 */}
      <PersonPortraitModal
        isOpen={portrait.open}
        person={person}
        displayName={header.displayName}
        onClose={() => portrait.setOpen(false)}
        onUploadPortrait={onUploadPortrait}
        onUpdateAvatar={(updates) => onUpdatePerson(person.id, updates)}
      />

      {/* 统一事实编辑弹窗（个人 + 婚姻共享事实） */}
      <PersonEventModal
        context={events.editContext}
        personDisplayName={events.targetDisplayName}
        allPersons={allPersons}
        spouseOptions={spouseOptions}
        onClose={events.closeEdit}
        onSubmit={events.submit}
        onDelete={events.remove}
      />

      {/* 姓名 / 性别快捷编辑弹窗 */}
      <PersonVitalEditModal
        field={vitals.quickEditField}
        person={person}
        allPersons={allPersons}
        clanSurname={clanSurname}
        graphIndex={effectiveGraphIndex}
        onClose={vitals.closeEdit}
        onSave={(updates) => onUpdatePerson(person.id, updates)}
      />

      {/* 统一属性弹窗（别名 / 地址 / 普通属性） */}
      <PersonAttributeModal
        context={attributeModalCtx}
        onClose={() => setAttributeModalCtx(null)}
        onSaveAlias={aliases.save}
        onDeleteAlias={aliases.remove}
        onCreateAddress={projectId ? extended.createAddress : undefined}
        onUpdateAddress={projectId ? extended.updateAddress : undefined}
        onDeleteAddress={projectId ? extended.deleteAddress : undefined}
        onCreateAttribute={projectId ? extended.createAttribute : undefined}
        onUpdateAttribute={projectId ? extended.updateAttribute : undefined}
        onDeleteAttribute={projectId ? extended.deleteAttribute : undefined}
      />
    </aside>
  );
};
