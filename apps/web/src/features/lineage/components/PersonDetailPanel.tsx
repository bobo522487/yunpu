import React from 'react';
import { Calendar, Camera, ChevronDown, ChevronUp, X } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { usePersonDetailController } from '../hooks/usePersonDetailController';
import {
  buildLineageGraphIndex,
  getPrimaryParent,
  type LineageGraphIndex,
} from '../domain/lineageGraphIndex';
import type { PersonRecord } from '../types';
import { resolvePersonDisplayName } from '../utils/personTimeline';
import { PersonAliasModal } from './PersonAliasModal';
import { PersonAliasSection } from './PersonAliasSection';
import { PersonAvatarPortrait } from './PersonAvatarPortrait';
import { PersonDeleteBar } from './PersonDeleteBar';
import { PersonEventModal } from './PersonEventModal';
import { PersonEventsSection } from './PersonEventsSection';
import { PersonFamilySection } from './PersonFamilySection';
import { PersonPortraitModal } from './PersonPortraitModal';
import { PersonVitalEditModal } from './PersonVitalEditModal';
import { PersonVitalsSection } from './PersonVitalsSection';

interface PersonDetailPanelProps {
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
    contentType: string
  ) => Promise<{ key: string; url: string }>;
}

export const PersonDetailPanel: React.FC<PersonDetailPanelProps> = ({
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
    portraitModalOpen,
    setPortraitModalOpen,
    eventEditContext,
    setEventEditContext,
    vitalQuickEditField,
    setVitalQuickEditField,
    aliasEditContext,
    setAliasEditContext,
    vitalsExpanded,
    setVitalsExpanded,
    personalEventsExpanded,
    setPersonalEventsExpanded,
    otherInfoExpanded,
    setOtherInfoExpanded,
    familyExpanded,
    setFamilyExpanded,
    confirmDeleteSelf,
    setConfirmDeleteSelf,
    displayName,
    romanizedDisplay,
    relationshipSubtitle,
    headerBirthLine,
    familyModel,
    personalEvents,
    aliasItems,
    openVitalBirthEventModal,
    openVitalDeathEventModal,
    openCreateEventModal,
    openCreateCoupleEventModal,
    openEditCoupleEventModal,
    openEditPersonalEventModal,
    handleUnifiedEventSubmit,
    handleUnifiedEventDelete,
    openCreateAliasModal,
    openEditAliasModal,
    handleAliasSave,
    handleAliasDelete,
  } = usePersonDetailController({
    person,
    allPersons,
    graphIndex,
    clanSurname,
    onUpdatePerson,
  });

  const effectiveGraphIndex =
    graphIndex ?? buildLineageGraphIndex({ persons: [], relations: [] });

  if (!person) return null;

  const isRoot = graphIndex
    ? person.generation === 1 && !getPrimaryParent(graphIndex, person.id)
    : person.generation === 1;

  return (
    <aside
      style={{ width }}
      aria-label="人物详情抽屉"
      className="h-full max-w-[calc(100%-48px)] bg-card text-foreground border-l border-border flex flex-col overflow-hidden shrink-0 relative z-20"
    >
      {/* 1. 头部：肖像按钮与基本摘要 */}
      <div className="shrink-0 bg-[var(--surface-subtle)] border-b border-border px-5 pt-4 pb-4 relative">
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
              onClick={() => setPortraitModalOpen(true)}
              title={person.avatarUrl ? '管理肖像照片' : '添加肖像照片'}
              aria-label={person.avatarUrl ? '管理肖像照片' : '添加肖像照片'}
              className="group relative rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <PersonAvatarPortrait
                avatarUrl={person.avatarUrl}
                displayName={displayName}
                gender={person.gender}
                sizeClass="w-[72px] h-[72px]"
                textClass="text-[24px]"
              />
              <span
                className={cn(
                  'absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-card border border-border text-muted-foreground group-hover:text-primary group-hover:border-primary flex items-center justify-center shadow-xs transition-all duration-150',
                  person.avatarUrl
                    ? 'opacity-0 scale-90 pointer-events-none group-hover:opacity-100 group-hover:scale-100 group-focus-visible:opacity-100 group-focus-visible:scale-100'
                    : 'opacity-100 scale-100'
                )}
              >
                <Camera size={12} aria-hidden="true" />
              </span>
            </button>
          </div>

          <div className="min-w-0 flex-1 pt-0.5">
            <h2 className="yp-h2 truncate">{displayName}</h2>
            <div className="text-[13px] text-muted-foreground truncate mt-0.5">
              {relationshipSubtitle}
            </div>
            {headerBirthLine && (
              <div className="mt-1.5 flex items-center gap-1.5 text-[12px] text-muted-foreground tabular-nums">
                <Calendar
                  size={13}
                  className="shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="truncate">{headerBirthLine}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 2. 可滚动浏览区：基本资料 → 个人事件 → 其他资料 → 传记简介 → 家庭成员（ADR-0038） */}
      <div className="flex-1 min-h-0 overflow-y-auto bg-card">
        {/* 区块 1：基本资料 */}
        <PersonVitalsSection
          person={person}
          displayName={displayName}
          romanizedDisplay={romanizedDisplay}
          expanded={vitalsExpanded}
          onToggleExpand={() => setVitalsExpanded((prev) => !prev)}
          onQuickEditVital={setVitalQuickEditField}
          onOpenBirthEvent={openVitalBirthEventModal}
          onOpenDeathEvent={openVitalDeathEventModal}
        />

        {/* 区块 2：个人事件（教育 / 职业 / 迁居 / 其他） */}
        <PersonEventsSection
          events={personalEvents}
          expanded={personalEventsExpanded}
          onToggleExpand={() => setPersonalEventsExpanded((prev) => !prev)}
          onCreateEvent={openCreateEventModal}
          onEditEvent={openEditPersonalEventModal}
        />

        {/* 区块 3：其他资料（别名） */}
        <PersonAliasSection
          aliasItems={aliasItems}
          expanded={otherInfoExpanded}
          onToggleExpand={() => setOtherInfoExpanded((prev) => !prev)}
          onCreateAlias={openCreateAliasModal}
          onEditAlias={openEditAliasModal}
        />

        {/* 区块 4：传记简介 */}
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

        {/* 区块 5：家庭成员（亲属关系只读展现；配偶行承载婚离事件入口） */}
        {familyModel?.hasAnyFamily && (
          <section
            data-testid="section-card-family"
            className="px-5 py-4"
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                aria-expanded={familyExpanded}
                onClick={() => setFamilyExpanded((prev) => !prev)}
                className="flex items-center gap-1.5 text-left py-1 rounded text-[14px] font-semibold text-foreground hover:text-primary transition-colors cursor-pointer"
              >
                <span>家庭成员</span>
                {familyExpanded ? (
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

            {familyExpanded && (
              <div className="mt-3">
                <PersonFamilySection
                  key={person.id}
                  model={familyModel}
                  isWide={width >= 540}
                  onSelectPerson={(targetId) => onSelectPerson?.(targetId)}
                  onAddCoupleEvent={openCreateCoupleEventModal}
                  onEditCoupleEvent={openEditCoupleEventModal}
                />
              </div>
            )}
          </section>
        )}
      </div>

      {/* 3. 底部固定安全操作栏：删除人物 */}
      <PersonDeleteBar
        isRoot={isRoot}
        displayName={displayName}
        confirming={confirmDeleteSelf}
        onStartConfirm={() => setConfirmDeleteSelf(true)}
        onCancelConfirm={() => setConfirmDeleteSelf(false)}
        onConfirmDelete={() => {
          setConfirmDeleteSelf(false);
          onDeletePerson(person.id);
        }}
      />

      {/* 肖像照片管理弹窗 */}
      <PersonPortraitModal
        isOpen={portraitModalOpen}
        person={person}
        displayName={displayName}
        onClose={() => setPortraitModalOpen(false)}
        onUploadPortrait={onUploadPortrait}
        onUpdateAvatar={(updates) => onUpdatePerson(person.id, updates)}
      />

      {/* 个人事件 / 夫妻婚离事件编辑弹窗 */}
      <PersonEventModal
        context={eventEditContext}
        personDisplayName={
          eventEditContext && eventEditContext.targetPersonId !== person.id
            ? resolvePersonDisplayName(
                allPersons.find(
                  (p) => p.id === eventEditContext.targetPersonId
                ) || person,
                clanSurname,
                effectiveGraphIndex
              )
            : displayName
        }
        allPersons={allPersons}
        onClose={() => setEventEditContext(null)}
        onSubmit={handleUnifiedEventSubmit}
        onDelete={handleUnifiedEventDelete}
      />

      {/* 基本资料快捷编辑弹窗 */}
      <PersonVitalEditModal
        field={vitalQuickEditField}
        person={person}
        allPersons={allPersons}
        clanSurname={clanSurname}
        graphIndex={effectiveGraphIndex}
        onClose={() => setVitalQuickEditField(null)}
        onSave={(updates) => onUpdatePerson(person.id, updates)}
      />

      {/* 别名结构化编辑弹窗 */}
      <PersonAliasModal
        context={aliasEditContext}
        onClose={() => setAliasEditContext(null)}
        onSave={handleAliasSave}
        onDelete={handleAliasDelete}
      />
    </aside>
  );
};
