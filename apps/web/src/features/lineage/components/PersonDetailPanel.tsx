import React from 'react';
import { Calendar, Camera, ChevronDown, ChevronUp, X } from 'lucide-react';
import { cn } from '../../../lib/utils';
import type { LineageGraphIndex } from '../domain/lineageGraphIndex';
import { usePersonDetailController } from '../hooks/usePersonDetailController';
import type { PersonRecord } from '../types';
import { PersonAliasModal } from './PersonAliasModal';
import { PersonAliasSection } from './PersonAliasSection';
import { PersonAvatarPortrait } from './PersonAvatarPortrait';
import { PersonDeleteBar } from './PersonDeleteBar';
import { PersonEventModal } from './PersonEventModal';
import { PersonEventsSection } from './PersonEventsSection';
import { PersonExtendedSection } from './PersonExtendedSection';
import { PersonFamilySection } from './PersonFamilySection';
import { PersonPortraitModal } from './PersonPortraitModal';
import { PersonVitalEditModal } from './PersonVitalEditModal';
import { PersonVitalsSection } from './PersonVitalsSection';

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
    contentType: string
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

  if (!person) return null;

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
                    : 'opacity-100 scale-100'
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

      {/* 2. 可滚动浏览区：基本资料 → 个人事件 → 其他资料 → 传记简介 → 家庭成员（ADR-0038） */}
      <div className="flex-1 min-h-0 overflow-y-auto bg-card">
        {/* 区块 1：基本资料 */}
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

        {/* 区块 2：个人事件（教育 / 职业 / 迁居 / 其他） */}
        <PersonEventsSection
          events={events.items}
          expanded={events.expanded}
          onToggleExpand={events.toggle}
          onCreateEvent={events.openCreate}
          onEditEvent={events.openEditPersonal}
        />

        {/* 区块 3：其他资料（别名） */}
        <PersonAliasSection
          aliasItems={aliases.items}
          expanded={aliases.expanded}
          onToggleExpand={aliases.toggle}
          onCreateAlias={aliases.openCreate}
          onEditAlias={aliases.openEdit}
        />

        {/* 区块 3.5：档案属性、地址与图片图集（Phase 2） */}
        {projectId && (
          <PersonExtendedSection projectId={projectId} personId={person.id} />
        )}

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

      {/* 3. 底部固定安全操作栏：删除人物 */}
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

      {/* 个人事件 / 夫妻婚离事件编辑弹窗 */}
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
    </aside>
  );
};
