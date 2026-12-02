import React, { useEffect, useState } from 'react';
import { Calendar, Camera, ChevronDown, ChevronUp, X } from 'lucide-react';
import { cn } from '../../../lib/utils';
import type { LineageGraphIndex } from '../domain/lineageGraphIndex';
import { usePersonDetailController } from '../hooks/usePersonDetailController';
import { usePersonExtendedData } from '../hooks/usePersonExtendedData';
import type { PersonRecord } from '../types';
import { PersonAddressesSection } from './PersonAddressesSection';
import {
  PersonAddressModal,
  type AddressModalContext,
} from './PersonAddressModal';
import { PersonAliasModal } from './PersonAliasModal';
import { PersonAliasSection } from './PersonAliasSection';
import { PersonAttributesSection } from './PersonAttributesSection';
import { PersonAvatarPortrait } from './PersonAvatarPortrait';
import { PersonDeleteBar } from './PersonDeleteBar';
import { PersonEventModal } from './PersonEventModal';
import { PersonEventsSection } from './PersonEventsSection';
import { PersonFamilySection } from './PersonFamilySection';
import { PersonGallerySection } from './PersonGallerySection';
import { PersonPortraitModal } from './PersonPortraitModal';
import { PersonVitalEditModal } from './PersonVitalEditModal';
import { PersonVitalsSection } from './PersonVitalsSection';

type DrawerTab = 'overview' | 'life' | 'archive';

interface PersonDetailPanelProps {
  projectId?: string;
  person: PersonRecord | null;
  allPersons: PersonRecord[];
  graphIndex?: LineageGraphIndex;
  clanSurname?: string;
  onSelectPerson?: (personId: string) => void;
  onUpdatePerson: (id: string, updates: Partial<PersonRecord>) => void;
  onDeletePerson: (id: string) => void;
  width: number;
  onClose?: () => void;
  onUploadPortrait?: (
    blob: Blob,
    contentType: string,
  ) => Promise<{ key: string; url: string }>;
}

export const PersonDetailPanel: React.FC<PersonDetailPanelProps> = ({
  projectId,
  person,
  allPersons,
  graphIndex,
  clanSurname = '',
  onSelectPerson,
  onUpdatePerson,
  onDeletePerson,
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
    deleteBar,
  } = usePersonDetailController({
    person,
    allPersons,
    graphIndex,
    clanSurname,
    onUpdatePerson,
  });

  const extended = usePersonExtendedData(projectId, person?.id ?? null);

  const [activeTab, setActiveTab] = useState<DrawerTab>('overview');
  const [addressesExpanded, setAddressesExpanded] = useState(true);
  const [attributesExpanded, setAttributesExpanded] = useState(true);
  const [galleryExpanded, setGalleryExpanded] = useState(true);
  const [addressModalCtx, setAddressModalCtx] =
    useState<AddressModalContext | null>(null);

  // 切换人物时重置弹窗；离开「档案」Tab 时立即清空内存明文（ADR-0042）
  useEffect(() => {
    setAddressModalCtx(null);
  }, [person?.id]);

  const handleSelectTab = (nextTab: DrawerTab) => {
    if (activeTab === 'archive' && nextTab !== 'archive') {
      extended.clearRevealed();
    }
    setActiveTab(nextTab);
  };

  if (!person) return null;

  const lifeCount = events.items.length + extended.addresses.length;
  const archiveCount =
    aliases.items.length +
    extended.attributes.length +
    extended.mediaItems.length;

  const tabs: Array<{ id: DrawerTab; label: string; count?: number }> = [
    { id: 'overview', label: '概览' },
    { id: 'life', label: '生平', count: lifeCount },
    { id: 'archive', label: '档案', count: archiveCount },
  ];

  return (
    <aside
      style={{ width }}
      aria-label="人物详情抽屉"
      className="h-full max-w-[calc(100%-48px)] bg-card text-foreground border-l border-border flex flex-col overflow-hidden shrink-0 relative z-20"
    >
      {/* 1. 固定头部：肖像按钮与基本摘要 */}
      <div className="shrink-0 bg-[var(--surface-subtle)] border-b border-border px-5 pt-4 pb-3.5 relative">
        {onClose && (
          <button
            type="button"
            aria-label="关闭人物抽屉"
            onClick={onClose}
            className="absolute top-3.5 right-3.5 w-8 h-8 rounded-md flex items-center justify-center text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground transition-colors cursor-pointer"
          >
            <X size={18} strokeWidth={2} aria-hidden="true" />
          </button>
        )}

        <div className="flex items-start gap-3.5 pr-10">
          <div className="relative shrink-0">
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => portrait.setOpen(true)}
              title={person.avatarUrl ? '管理肖像照片' : '添加肖像照片'}
              aria-label={person.avatarUrl ? '管理肖像照片' : '添加肖像照片'}
              className="group relative rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <PersonAvatarPortrait
                avatarUrl={person.avatarUrl}
                displayName={header.displayName}
                gender={person.gender}
                sizeClass="w-[72px] h-[72px]"
                textClass="text-[24px]"
              />
              <span
                className={cn(
                  'absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-card border border-border text-muted-foreground group-hover:text-primary group-hover:border-primary flex items-center justify-center shadow-xs transition-all duration-150',
                  person.avatarUrl
                    ? 'opacity-0 scale-90 pointer-events-none group-hover:opacity-100 group-hover:scale-100 group-focus-visible:opacity-100 group-focus-visible:scale-100'
                    : 'opacity-100 scale-100',
                )}
              >
                <Camera size={12} aria-hidden="true" />
              </span>
            </button>
          </div>

          <div className="min-w-0 flex-1 pt-0.5">
            <h2 className="yp-h2 truncate">{header.displayName}</h2>
            <div className="text-[13px] text-muted-foreground truncate mt-0.5">
              {header.relationshipSubtitle}
            </div>
            {header.headerBirthLine && (
              <div className="mt-1.5 flex items-center gap-1.5 text-[12px] text-muted-foreground tabular-nums">
                <Calendar
                  size={13}
                  className="shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="truncate">{header.headerBirthLine}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 2. 紧贴头部的 3 档谱牒轻 Tab 栏（ADR-0042） */}
      <div
        role="tablist"
        aria-label="人物档案分区"
        className="shrink-0 bg-card border-b border-border px-5 flex items-center gap-5"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`person-tab-${tab.id}`}
              onClick={() => handleSelectTab(tab.id)}
              className={cn(
                'relative py-2.5 text-[13.5px] font-medium transition-colors cursor-pointer flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-t',
                active
                  ? 'text-foreground font-semibold'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && tab.count > 0 && (
                <span
                  className={cn(
                    'text-[11.5px] font-mono tabular-nums',
                    active ? 'text-primary' : 'text-muted-foreground/80',
                  )}
                >
                  {tab.count}
                </span>
              )}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-[2px] bg-primary rounded-full"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* 3. 可滚动内容区 */}
      <div className="flex-1 min-h-0 overflow-y-auto bg-card">
        {extended.errorMessage && activeTab !== 'overview' && (
          <div
            role="alert"
            className="mx-5 mt-3 rounded-md bg-destructive/10 text-destructive px-3 py-2 text-[12px] flex items-center justify-between gap-2"
          >
            <span>{extended.errorMessage}</span>
            <button
              type="button"
              aria-label="关闭提示"
              onClick={extended.clearError}
              className="shrink-0 opacity-75 hover:opacity-100 cursor-pointer"
            >
              <X size={13} aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Tab 1：概览（基本资料 → 传记简介 → 家庭成员） */}
        {activeTab === 'overview' && (
          <div role="tabpanel" aria-label="概览">
            <PersonVitalsSection
              person={person}
              displayName={header.displayName}
              romanizedDisplay={header.romanizedDisplay}
              expanded={vitals.expanded}
              onToggleExpand={vitals.toggle}
              onQuickEditVital={vitals.openEdit}
              onOpenBirthEvent={vitals.openBirthEvent}
              onOpenDeathEvent={vitals.openDeathEvent}
            />

            {person.biography?.trim() && (
              <section className="px-5 py-4 border-b border-border/70">
                <div className="text-[14px] font-semibold text-foreground mb-2">
                  传记简介
                </div>
                <p className="text-[13px] text-foreground leading-relaxed whitespace-pre-wrap">
                  {person.biography.trim()}
                </p>
              </section>
            )}

            {family.model?.hasAnyFamily && (
              <section
                data-testid="section-card-family"
                className="px-5 py-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    aria-expanded={family.expanded}
                    onClick={family.toggle}
                    className="flex items-center gap-1.5 text-left py-1 rounded text-[14px] font-semibold text-foreground hover:text-primary transition-colors cursor-pointer"
                  >
                    <span>家庭成员</span>
                    {family.expanded ? (
                      <ChevronUp
                        size={14}
                        className="text-muted-foreground"
                        aria-hidden="true"
                      />
                    ) : (
                      <ChevronDown
                        size={14}
                        className="text-muted-foreground"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                </div>

                {family.expanded && (
                  <div className="mt-3">
                    <PersonFamilySection
                      key={person.id}
                      model={family.model}
                      isWide={width >= 540}
                      onSelectPerson={(targetId) => onSelectPerson?.(targetId)}
                      onAddCoupleEvent={events.openCreateCouple}
                      onEditCoupleEvent={events.openEditCouple}
                    />
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        {/* Tab 2：生平（左侧年份标尺时间轴生平事件 → 地址记录） */}
        {activeTab === 'life' && (
          <div role="tabpanel" aria-label="生平">
            <PersonEventsSection
              events={events.items}
              expanded={events.expanded}
              onToggleExpand={events.toggle}
              onCreateEvent={events.openCreate}
              onEditEvent={events.openEditPersonal}
            />

            {projectId && (
              <PersonAddressesSection
                addresses={extended.addresses}
                loading={extended.loading}
                expanded={addressesExpanded}
                onToggleExpand={() => setAddressesExpanded((v) => !v)}
                onCreateAddress={() => setAddressModalCtx({ mode: 'create' })}
                onEditAddress={(address) =>
                  setAddressModalCtx({ mode: 'edit', address })
                }
              />
            )}
          </div>
        )}

        {/* Tab 3：档案（名号与别名 → 证件与扩展属性 → 人物图集） */}
        {activeTab === 'archive' && (
          <div role="tabpanel" aria-label="档案">
            <PersonAliasSection
              aliasItems={aliases.items}
              expanded={aliases.expanded}
              onToggleExpand={aliases.toggle}
              onCreateAlias={aliases.openCreate}
              onEditAlias={aliases.openEdit}
            />

            {projectId && (
              <>
                <PersonAttributesSection
                  attributes={extended.attributes}
                  loading={extended.loading}
                  revealed={extended.revealed}
                  revealingId={extended.revealingId}
                  nowMs={extended.nowMs}
                  expanded={attributesExpanded}
                  onToggleExpand={() => setAttributesExpanded((v) => !v)}
                  onToggleReveal={extended.toggleRevealAttribute}
                  onCreate={extended.createAttribute}
                  onUpdate={extended.updateAttribute}
                  onDelete={extended.deleteAttribute}
                />

                <PersonGallerySection
                  projectId={projectId}
                  items={extended.mediaItems}
                  loading={extended.loading}
                  expanded={galleryExpanded}
                  onToggleExpand={() => setGalleryExpanded((v) => !v)}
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
              </>
            )}
          </div>
        )}
      </div>

      {/* 4. 底部固定安全操作栏：删除人物 */}
      <PersonDeleteBar
        isRoot={header.isRoot}
        displayName={header.displayName}
        confirming={deleteBar.confirming}
        onStartConfirm={deleteBar.startConfirm}
        onCancelConfirm={deleteBar.cancelConfirm}
        onConfirmDelete={() => {
          deleteBar.cancelConfirm();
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

      {/* 生平事件 / 夫妻事件编辑弹窗 */}
      <PersonEventModal
        context={events.editContext}
        personDisplayName={events.targetDisplayName}
        allPersons={allPersons}
        onClose={events.closeEdit}
        onSubmit={events.submit}
        onDelete={events.remove}
      />

      {/* 基本资料快捷编辑弹窗 */}
      <PersonVitalEditModal
        field={vitals.quickEditField}
        person={person}
        allPersons={allPersons}
        clanSurname={clanSurname}
        graphIndex={effectiveGraphIndex}
        onClose={vitals.closeEdit}
        onSave={(updates) => onUpdatePerson(person.id, updates)}
      />

      {/* 别名结构化编辑弹窗 */}
      <PersonAliasModal
        context={aliases.editContext}
        onClose={aliases.closeEdit}
        onSave={aliases.save}
        onDelete={aliases.remove}
      />

      {/* 地址结构化编辑弹窗（复用 PlaceInput + DateInput） */}
      {projectId && (
        <PersonAddressModal
          context={addressModalCtx}
          personDisplayName={header.displayName}
          onClose={() => setAddressModalCtx(null)}
          onCreate={extended.createAddress}
          onUpdate={extended.updateAddress}
          onDelete={extended.deleteAddress}
        />
      )}
    </aside>
  );
};
