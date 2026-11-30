import React from 'react'
import { Calendar, Camera, ChevronDown, ChevronUp, X } from 'lucide-react'
import { cn } from '../../../lib/utils'
import type { DetailGraphIndex } from '../domain/detailGraphIndex'
import { getParents, getSpouses } from '../domain/lineageGraphIndex'
import { usePersonDetailController } from '../hooks/usePersonDetailController'
import type { PersonRecord } from '../types'
import { resolvePersonDisplayName } from '../utils/personTimeline'
import { PersonAliasModal } from './PersonAliasModal'
import { PersonAliasSection } from './PersonAliasSection'
import { PersonAvatarPortrait } from './PersonAvatarPortrait'
import { PersonDeleteBar } from './PersonDeleteBar'
import { PersonEventModal } from './PersonEventModal'
import { PersonFamilySection } from './PersonFamilySection'
import { PersonPortraitModal } from './PersonPortraitModal'
import { PersonTimelineSection } from './PersonTimelineSection'
import { PersonVitalEditModal } from './PersonVitalEditModal'
import { PersonVitalsSection } from './PersonVitalsSection'

interface PersonDetailPanelProps {
  person: PersonRecord | null
  index: DetailGraphIndex
  clanSurname?: string
  onSelectPerson?: (personId: string) => void
  onUpdatePerson: (id: string, updates: Partial<PersonRecord>) => void
  onCommitPersons?: (persons: PersonRecord[]) => void
  onDeletePerson: (id: string) => void
  width: number
  onClose?: () => void
  onUploadPortrait?: (
    blob: Blob,
    contentType: string
  ) => Promise<{ key: string; url: string }>
}

export const PersonDetailPanel: React.FC<PersonDetailPanelProps> = ({
  person,
  index,
  clanSurname = '',
  onSelectPerson,
  onUpdatePerson,
  onCommitPersons,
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
    otherInfoExpanded,
    setOtherInfoExpanded,
    familyExpanded,
    setFamilyExpanded,
    timelineExpanded,
    setTimelineExpanded,
    confirmDeleteSelf,
    setConfirmDeleteSelf,
    displayName,
    romanizedDisplay,
    relationshipSubtitle,
    headerBirthLine,
    familyModel,
    timelineEvents,
    aliasItems,
    openVitalBirthEventModal,
    openVitalDeathEventModal,
    openCreateEventModal,
    openEditTimelineEventModal,
    handleUnifiedEventSubmit,
    handleUnifiedEventDelete,
    openCreateAliasModal,
    openEditAliasModal,
    handleAliasSave,
    handleAliasDelete,
  } = usePersonDetailController({
    person,
    index,
    clanSurname,
    onUpdatePerson,
    onCommitPersons,
  })

  if (!person) return null

  const allPersons = index.allPersons as PersonRecord[]
  const isSpouseNode =
    getSpouses(index, person.id).length > 0 &&
    getParents(index, person.id).length === 0
  const isRoot = person.generation === 1 && !isSpouseNode

  return (
    <aside
      style={{ width }}
      aria-label='人物详情抽屉'
      className='relative z-20 flex h-full max-w-[calc(100%-48px)] shrink-0 flex-col overflow-hidden border-l border-border bg-card text-foreground'
    >
      {/* 1. Header — Portrait Button opens PersonPortraitModal */}
      <div className='relative shrink-0 border-b border-border bg-[var(--surface-subtle)] px-5 pt-4 pb-4'>
        {onClose && (
          <button
            type='button'
            aria-label='关闭人物抽屉'
            onClick={onClose}
            className='absolute top-3.5 right-3.5 flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-[var(--surface-hover)] hover:text-foreground'
          >
            <X size={18} strokeWidth={2} aria-hidden='true' />
          </button>
        )}

        <div className='flex items-start gap-3.5 pr-10'>
          <div className='relative shrink-0'>
            <button
              type='button'
              aria-haspopup='dialog'
              onClick={() => setPortraitModalOpen(true)}
              title={person.avatarUrl ? '管理肖像照片' : '添加肖像照片'}
              aria-label={person.avatarUrl ? '管理肖像照片' : '添加肖像照片'}
              className='group relative cursor-pointer rounded-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
            >
              <PersonAvatarPortrait
                avatarUrl={person.avatarUrl}
                displayName={displayName}
                gender={person.gender}
                sizeClass='w-[72px] h-[72px]'
                textClass='text-[24px]'
              />
              <span
                className={cn(
                  'absolute -right-0.5 -bottom-0.5 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-xs transition-all duration-150 group-hover:border-primary group-hover:text-primary',
                  person.avatarUrl
                    ? 'pointer-events-none scale-90 opacity-0 group-hover:scale-100 group-hover:opacity-100 group-focus-visible:scale-100 group-focus-visible:opacity-100'
                    : 'scale-100 opacity-100'
                )}
              >
                <Camera size={12} aria-hidden='true' />
              </span>
            </button>
          </div>

          <div className='min-w-0 flex-1 pt-0.5'>
            <h2 className='yp-h2 truncate'>{displayName}</h2>
            <div className='mt-0.5 truncate text-[13px] text-muted-foreground'>
              {relationshipSubtitle}
            </div>
            {headerBirthLine && (
              <div className='mt-1.5 flex items-center gap-1.5 text-[12px] text-muted-foreground tabular-nums'>
                <Calendar
                  size={13}
                  className='shrink-0 text-muted-foreground'
                  aria-hidden='true'
                />
                <span className='truncate'>{headerBirthLine}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 2. Scrollable Browse Workspace */}
      <div className='min-h-0 flex-1 overflow-y-auto bg-card'>
        {/* Section 1: 基本资料 */}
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

        {/* Section 2: 其他资料（别名） */}
        <PersonAliasSection
          aliasItems={aliasItems}
          expanded={otherInfoExpanded}
          onToggleExpand={() => setOtherInfoExpanded((prev) => !prev)}
          onCreateAlias={openCreateAliasModal}
          onEditAlias={openEditAliasModal}
        />

        {/* 传记简介 */}
        {person.biography?.trim() && (
          <section className='border-b border-border/70 px-5 py-4'>
            <div className='mb-2 text-[14px] font-semibold text-foreground'>
              传记简介
            </div>
            <p className='text-[13px] leading-relaxed whitespace-pre-wrap text-foreground'>
              {person.biography.trim()}
            </p>
          </section>
        )}

        {/* Section 3: 家庭成员（纯只读展现；无任何家庭关系时不渲染） */}
        {familyModel?.hasAnyFamily && (
          <section
            data-testid='section-card-family'
            className='border-b border-border/70 px-5 py-4'
          >
            <div className='flex items-center justify-between gap-2'>
              <button
                type='button'
                aria-expanded={familyExpanded}
                onClick={() => setFamilyExpanded((prev) => !prev)}
                className='flex cursor-pointer items-center gap-1.5 rounded py-1 text-left text-[14px] font-semibold text-foreground transition-colors hover:text-primary'
              >
                <span>家庭成员</span>
                {familyExpanded ? (
                  <ChevronUp
                    size={14}
                    className='text-muted-foreground'
                    aria-hidden='true'
                  />
                ) : (
                  <ChevronDown
                    size={14}
                    className='text-muted-foreground'
                    aria-hidden='true'
                  />
                )}
              </button>
            </div>

            {familyExpanded && (
              <div className='mt-3'>
                <PersonFamilySection
                  key={person.id}
                  model={familyModel}
                  isWide={width >= 540}
                  onSelectPerson={(targetId) => onSelectPerson?.(targetId)}
                />
              </div>
            )}
          </section>
        )}

        {/* Section 4: 时间线 */}
        <PersonTimelineSection
          events={timelineEvents}
          expanded={timelineExpanded}
          onToggleExpand={() => setTimelineExpanded((prev) => !prev)}
          onCreateEvent={openCreateEventModal}
          onEditEvent={openEditTimelineEventModal}
          onSelectPerson={onSelectPerson}
        />
      </div>

      {/* 4. Fixed Bottom Safe Zone Action Bar — Delete Person Only */}
      <PersonDeleteBar
        isRoot={isRoot}
        displayName={displayName}
        confirming={confirmDeleteSelf}
        onStartConfirm={() => setConfirmDeleteSelf(true)}
        onCancelConfirm={() => setConfirmDeleteSelf(false)}
        onConfirmDelete={() => {
          setConfirmDeleteSelf(false)
          onDeletePerson(person.id)
        }}
      />

      {/* Portrait Gallery & Cropper Modal */}
      <PersonPortraitModal
        isOpen={portraitModalOpen}
        person={person}
        displayName={displayName}
        onClose={() => setPortraitModalOpen(false)}
        onUploadPortrait={onUploadPortrait}
        onUpdateAvatar={(updates) => onUpdatePerson(person.id, updates)}
      />

      {/* Unified Event Editor Modal */}
      <PersonEventModal
        context={eventEditContext}
        personDisplayName={
          eventEditContext && eventEditContext.targetPersonId !== person.id
            ? resolvePersonDisplayName(
                allPersons.find(
                  (p) => p.id === eventEditContext.targetPersonId
                ) || person,
                clanSurname
              )
            : displayName
        }
        allPersons={allPersons}
        onClose={() => setEventEditContext(null)}
        onSubmit={handleUnifiedEventSubmit}
        onDelete={handleUnifiedEventDelete}
      />

      {/* Quick Name / Gender Dialog for Vitals Card */}
      <PersonVitalEditModal
        field={vitalQuickEditField}
        person={person}
        clanSurname={clanSurname}
        onClose={() => setVitalQuickEditField(null)}
        onSave={(updates) => onUpdatePerson(person.id, updates)}
      />

      {/* Structured Alias Editor Modal (mirrors Name modal layout) */}
      <PersonAliasModal
        context={aliasEditContext}
        onClose={() => setAliasEditContext(null)}
        onSave={handleAliasSave}
        onDelete={handleAliasDelete}
      />
    </aside>
  )
}
