import { Textarea } from '@/components/ui/textarea';
import React, { useMemo, useState } from 'react';
import {
  Camera,
  Crosshair,
  Lock,
  MoreHorizontal,
  RefreshCw,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '../../../lib/utils';
import type { PersonDto } from '../api';
import type { LineageGraphIndex } from '../domain/lineageGraphIndex';
import type { PersonAggregateMutation } from '../domain/lineageSession';
export interface PersonSelfBindingBadge {
  isSelfBound: boolean;
  kinshipTitle: string | null;
}
import { usePersonDetailController } from '../hooks/usePersonDetailController';
import type { LineageFocusedPersonDetail } from '../hooks/useLineageSession';
import { getGenderBarClass } from '../utils/lineageTheme';
import { ChildrenRankModal } from './ChildrenRankModal';
import { PersonAttributeModal } from './PersonAttributeModal';
import { PersonAvatarPortrait } from './PersonAvatarPortrait';
import {
  PersonEditableItem,
  PersonInlineAddButton,
} from './PersonEditableItem';
import { PersonEventModal } from './PersonEventModal';
import { PersonFamilySection } from './PersonFamilySection';
import { resolveEventDisplayTitle } from '../utils/personEvents';
import { PersonGallerySection } from './PersonGallerySection';
import { PersonBasicInfoSection } from './PersonBasicInfoSection';
import { PersonEventsSection } from './PersonEventsSection';
import { PersonPortraitModal } from './PersonPortraitModal';
import { PersonSectionCard } from './PersonSectionCard';
import { PersonVitalEditModal } from './PersonVitalEditModal';
import { PersonVitalsSection } from './PersonVitalsSection';

type SectionKey = 'vitals' | 'basicInfo' | 'events' | 'family' | 'biography' | 'gallery';

const COLLAPSE_STORAGE_KEY = 'yunpu:person-drawer:collapsed:v5';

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
  personDetail: LineageFocusedPersonDetail;
  allPersons: PersonDto[];
  graphIndex?: LineageGraphIndex;
  clanSurname?: string;
  onSelectPerson?: (personId: string) => void;
  onFocusPerson?: (personId: string) => void;
  onUpdatePersonAggregate: (
    id: string,
    mutation: PersonAggregateMutation,
  ) => Promise<boolean> | void;
  onReorderChildren?: (
    personId: string,
    childIds: string[],
  ) => Promise<boolean> | void;
  onDeletePerson: (id: string) => void;
  mutationError?: string | null;
  onClearMutationError?: () => void;
  width: number;
  onClose?: () => void;
  selfBinding?: PersonSelfBindingBadge;
  readOnly?: boolean;
  onAddSpouse?: (personId: string) => void;
  onAddChild?: (personId: string) => void;
  onAddParent?: (personId: string) => void;
  canSelfBindDirect?: boolean;
  canRequestBind?: boolean;
  pendingBindRequest?: { id: string; isThisPerson: boolean } | null;
  bindingBusy?: boolean;
  onSelfBind?: (personId: string) => void;
  onRequestBind?: (personId: string) => void;
  onWithdrawBindRequest?: (requestId: string) => void;
  onAdminBindMember?: (personId: string) => void;
}

/**
 * 人物详情抽屉（ADR-0091 6 段式分区卡片）：
 * 头部 2 行高密度布局 + 条件「···」更多菜单；
 * 纯白底面上依次渲染 6 张圆角细边框分区卡：
 * ① [基本资料] → ② [详细资料]（空态默认折叠）→ ③ [事件]（空态默认折叠）→ ④ [家庭成员]（默认折叠）→ ⑤ [传记] → ⑥ [照片]。
 */
export const PersonDetailPanel: React.FC<PersonDetailPanelProps> = ({
  projectId,
  person,
  personDetail,
  allPersons,
  graphIndex,
  clanSurname = '',
  onSelectPerson: _onSelectPerson,
  onFocusPerson,
  onUpdatePersonAggregate,
  onReorderChildren,
  onDeletePerson,
  mutationError,
  onClearMutationError,
  width,
  onClose,
  selfBinding,
  readOnly = false,
  onAddSpouse,
  onAddChild,
  onAddParent,
  canSelfBindDirect = false,
  canRequestBind = false,
  pendingBindRequest = null,
  bindingBusy = false,
  onSelfBind,
  onRequestBind,
  onWithdrawBindRequest,
  onAdminBindMember,
}) => {
  const {
    effectiveGraphIndex,
    header,
    detailSections,
    biography,
    vitals,
    events,
    aliases,
    attributes,
    family,
    portrait,
    deleteDialog,
  } = usePersonDetailController({
    projectId,
    person,
    allPersons,
    graphIndex,
    clanSurname,
    attributes: personDetail.attributes,
    onUpdatePersonAggregate,
  });

  const [rankReorderTarget, setRankReorderTarget] = useState<
    'children' | 'siblings' | null
  >(null);
  const relationTitlesByPersonId = useMemo(
    () => new Map(allPersons.map((p) => [p.id, p.relationTitle])),
    [allPersons],
  );
  const [collapsedMap, setCollapsedMap] = useState<
    Partial<Record<SectionKey, boolean>>
  >(loadCollapsedSections);
  const [basicInfoCollapseOverride, setBasicInfoCollapseOverride] = useState<{
    personId: string;
    collapsed: boolean;
  } | null>(null);
  const [eventsCollapseOverride, setEventsCollapseOverride] = useState<{
    personId: string;
    collapsed: boolean;
  } | null>(null);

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

  if (!person) return null;

  const { gender, avatarUrl, lifespanText, generation } = header;
  const genderStripeClass = getGenderBarClass(gender);

  const handleStartEditBio = () => {
    biography.startEdit();
    if (isSectionCollapsed('biography')) {
      toggleSection('biography');
    }
  };

  const vitalsCollapsed = isSectionCollapsed('vitals');
  const basicInfoCount = detailSections.basicInfoCount;
  const basicInfoCollapsed =
    basicInfoCollapseOverride && basicInfoCollapseOverride.personId === person.id
      ? basicInfoCollapseOverride.collapsed
      : basicInfoCount === 0;
  const eventsCollapsed =
    eventsCollapseOverride && eventsCollapseOverride.personId === person.id
      ? eventsCollapseOverride.collapsed
      : detailSections.events.length === 0;
  const familyCollapsed = isSectionCollapsed('family');
  const bioCollapsed = isSectionCollapsed('biography');
  const galleryCollapsed = isSectionCollapsed('gallery');

  const topErrorMessage = mutationError || personDetail.actionError;

  const isSelfBound = Boolean(selfBinding?.isSelfBound);
  const hasMoreMenuActions = !readOnly || Boolean(onAdminBindMember);

  return (
    <aside
      style={{ width }}
      aria-label="人物详情抽屉"
      className="h-full max-w-[calc(100vw-20px)] bg-card text-foreground border-l border-border flex flex-col overflow-hidden shrink-0 relative z-20"
    >
      {/* 紧凑 2 行头部：3px 性别色条 + 44px 肖像 + 姓名/徽章/生卒摘要 + 右上角定位/更多/关闭 */}
      <div className="shrink-0 bg-card border-b border-border relative">
        <div
          aria-hidden="true"
          className={cn('h-[3px] w-full', genderStripeClass)}
        />
        <div className="px-4 py-3 relative">
          <div className="absolute top-2.5 right-2.5 flex items-center gap-0.5">
            {onFocusPerson && (
              <button
                type="button"
                aria-label="画布定位此人"
                title="画布定位"
                onClick={() => onFocusPerson(person.id)}
                className="w-8 h-8 rounded-md flex items-center justify-center text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground transition-colors duration-[var(--motion-fast)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Crosshair size={15} aria-hidden="true" />
              </button>
            )}

            {hasMoreMenuActions && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    data-testid="person-drawer-more-trigger"
                    aria-label="更多操作"
                    title="更多操作"
                    className="w-8 h-8 rounded-md flex items-center justify-center text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground transition-colors duration-[var(--motion-fast)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <MoreHorizontal size={16} aria-hidden="true" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-40">
                  {!readOnly && (
                    <>
                      {onAddSpouse && (
                        <DropdownMenuItem
                          data-testid="person-drawer-add-spouse-item"
                          onSelect={() => onAddSpouse(person.id)}
                        >
                          添加配偶
                        </DropdownMenuItem>
                      )}
                      {onAddChild && (
                        <DropdownMenuItem
                          data-testid="person-drawer-add-child-item"
                          onSelect={() => onAddChild(person.id)}
                        >
                          添加子女
                        </DropdownMenuItem>
                      )}
                      {onAddParent && (
                        <DropdownMenuItem
                          data-testid="person-drawer-add-parent-item"
                          onSelect={() => onAddParent(person.id)}
                        >
                          添加父母
                        </DropdownMenuItem>
                      )}
                      {(onAddSpouse || onAddChild || onAddParent) && (
                        <DropdownMenuSeparator />
                      )}
                      {onAdminBindMember && (
                        <>
                          <DropdownMenuItem
                            data-testid="person-drawer-admin-bind-item"
                            onSelect={() => onAdminBindMember(person.id)}
                          >
                            绑定成员
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                        </>
                      )}
                      <DropdownMenuItem
                        variant="destructive"
                        disabled={header.isRoot}
                        onSelect={() => deleteDialog.setOpen(true)}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                        <span>
                          {header.isRoot ? '始祖不可删除' : '删除此人'}
                        </span>
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {onClose && (
              <button
                type="button"
                aria-label="关闭人物抽屉"
                onClick={onClose}
                className="w-8 h-8 rounded-md flex items-center justify-center text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground transition-colors duration-[var(--motion-fast)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X size={16} strokeWidth={2} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 pr-24">
            {readOnly ? (
              <div className="relative rounded-full shrink-0">
                <PersonAvatarPortrait
                  avatarUrl={avatarUrl}
                  displayName={header.displayName}
                  gender={gender}
                  sizeClass="w-11 h-11"
                  textClass="text-[17px]"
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
                  sizeClass="w-11 h-11"
                  textClass="text-[17px]"
                />
                <span
                  className={cn(
                    'absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-card border border-border text-muted-foreground group-hover:text-primary flex items-center justify-center transition-opacity',
                    avatarUrl
                      ? 'opacity-0 group-hover:opacity-100'
                      : 'opacity-100',
                  )}
                >
                  <Camera size={10} aria-hidden="true" />
                </span>
              </button>
            )}

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                {readOnly ? (
                  <span className="yp-h2 truncate text-left px-0.5 -mx-0.5">
                    {header.displayName}
                  </span>
                ) : (
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    onClick={() => vitals.openEdit('name')}
                    className="yp-h2 truncate text-left rounded px-0.5 -mx-0.5 hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {header.displayName}
                  </button>
                )}
                {generation !== null && (
                  <span
                    data-testid="header-generation-badge"
                    className="inline-flex items-center px-1.5 py-0.5 rounded bg-muted text-[11px] font-medium text-muted-foreground leading-none tabular-nums shrink-0"
                  >
                    {generation}世
                  </span>
                )}
                {header.rankBadge && (
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-muted text-[11px] font-medium text-muted-foreground leading-none shrink-0">
                    {header.rankBadge}
                  </span>
                )}
                {isSelfBound ? (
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
                <span className="text-[12px] text-muted-foreground tabular-nums leading-none">
                  {lifespanText}
                </span>
                {pendingBindRequest?.isThisPerson ? (
                  <span className="inline-flex items-center gap-1.5 text-[12px] leading-none">
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                      审批中
                    </span>
                    {onWithdrawBindRequest && (
                      <button
                        type="button"
                        disabled={bindingBusy}
                        data-testid="person-drawer-withdraw-bind-btn"
                        onClick={() =>
                          onWithdrawBindRequest(pendingBindRequest.id)
                        }
                        className="text-muted-foreground hover:text-destructive underline-offset-2 hover:underline cursor-pointer disabled:opacity-50"
                      >
                        撤回
                      </button>
                    )}
                  </span>
                ) : canSelfBindDirect && onSelfBind ? (
                  <button
                    type="button"
                    disabled={bindingBusy}
                    data-testid="person-drawer-self-bind-btn"
                    onClick={() => onSelfBind(person.id)}
                    className="text-[12px] font-medium text-primary hover:underline underline-offset-2 leading-none cursor-pointer disabled:opacity-50"
                  >
                    绑定为我
                  </button>
                ) : canRequestBind && onRequestBind ? (
                  <button
                    type="button"
                    disabled={bindingBusy}
                    data-testid="person-drawer-request-bind-btn"
                    onClick={() => onRequestBind(person.id)}
                    className="text-[12px] font-medium text-primary hover:underline underline-offset-2 leading-none cursor-pointer disabled:opacity-50"
                  >
                    申请绑定
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 纯白底面与头部协调一致 + 6 张圆角细边框分区卡：基本资料 → 详细资料 → 事件 → 家庭成员 → 传记 → 照片 */}
      <div className="flex-1 min-h-0 overflow-y-auto [scrollbar-gutter:stable] bg-card p-3 space-y-2.5">
        {personDetail.detailError && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/25 bg-destructive/10 text-destructive px-3 py-2 text-[13px] flex items-center justify-between gap-2"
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
            className="rounded-lg border border-destructive/25 bg-destructive/10 text-destructive px-3 py-2 text-[13px] flex items-center justify-between gap-2"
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

        {person.privacyRestricted === 'private' ? (
          <div
            data-testid="person-privacy-private-notice"
            className="rounded-xl border border-border bg-muted/30 px-5 py-10 text-center space-y-2.5"
          >
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Lock className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="text-[14px] font-medium text-foreground">
              该用户已设置隐私，隐藏了个人信息
            </p>
            <p className="text-[12px] text-muted-foreground">
              仅本人与管理员可查看完整资料
            </p>
          </div>
        ) : (
          <>
            {person.privacyRestricted === 'partial' && (
              <div
                data-testid="person-privacy-partial-notice"
                className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/8 px-3 py-2 text-[12px] text-amber-800 dark:text-amber-300"
              >
                <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>已设置部分可见，敏感信息已隐藏</span>
              </div>
            )}

        {/* 1. 基本资料 */}
        <PersonVitalsSection
          readOnly={readOnly}
          person={person}
          displayName={header.displayName}
          collapsed={vitalsCollapsed}
          onToggleCollapse={() => toggleSection('vitals')}
          onEditName={() => vitals.openEdit('name')}
          onEditGender={() => vitals.openEdit('gender')}
          onEditBirth={vitals.openBirthEvent}
          onEditDeath={vitals.openDeathEvent}
          onEditBurial={vitals.openBurialEvent}
        />

        {/* 2. 详细资料（名号 + 属性平铺展示；空态默认折叠） */}
        <PersonBasicInfoSection
          readOnly={readOnly}
          aliases={detailSections.aliases}
          attributes={detailSections.attributes}
          collapsed={basicInfoCollapsed}
          onToggleCollapse={() =>
            setBasicInfoCollapseOverride({
              personId: person.id,
              collapsed: !basicInfoCollapsed,
            })
          }
          onCreateBasicInfo={attributes.openCreate}
          onEditAlias={attributes.openEditAlias}
          onEditAttribute={attributes.openEdit}
        />

        {/* 3. 事件（非生卒葬个人事件 + 夫妻事件；空态默认折叠） */}
        <PersonEventsSection
          readOnly={readOnly}
          events={detailSections.events}
          collapsed={eventsCollapsed}
          onToggleCollapse={() =>
            setEventsCollapseOverride({
              personId: person.id,
              collapsed: !eventsCollapsed,
            })
          }
          onCreateEvent={events.openCreate}
          onEditPersonalEvent={events.openEditPersonal}
          onEditCoupleEvent={events.openEditCouple}
        />

        {/* 4. 家庭成员（默认折叠） */}
        {family.model && (!readOnly || family.model.hasAnyFamily) && (
          <PersonSectionCard
            testId="section-card-family"
            title="家庭成员"
            collapsed={familyCollapsed}
            onToggleCollapse={() => toggleSection('family')}
            collapsedCount={family.model.totalMemberCount}
          >
            <PersonFamilySection
              key={person.id}
              model={family.model}
              readOnly={readOnly}
              onUpdateRelationKind={(relationId, kind, toRoleLabel) =>
                onUpdatePersonAggregate(person.id, {
                  relations: { update: [{ id: relationId, kind, toRoleLabel }] },
                })
              }
              onReorderChildren={
                onReorderChildren
                  ? () => setRankReorderTarget('children')
                  : undefined
              }
              onReorderSiblings={
                onReorderChildren
                  ? () => setRankReorderTarget('siblings')
                  : undefined
              }
            />
          </PersonSectionCard>
        )}

        {/* 4. 传记（纯净全文 + 统一悬停编辑交互） */}
        <PersonSectionCard
          testId="section-card-biography"
          title="传记"
          collapsed={bioCollapsed}
          onToggleCollapse={() => toggleSection('biography')}
        >
          {!readOnly && biography.editing ? (
            <div className="space-y-2">
              <Textarea
                autoFocus
                rows={4}
                value={biography.draft}
                onChange={(e) => biography.setDraft(e.target.value)}
                disabled={biography.saving}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    void biography.commit();
                  }
                  if (e.key === 'Escape') {
                    biography.cancel();
                  }
                }}
                className="w-full rounded-md border border-border bg-card px-3 py-2 text-[14px] text-foreground leading-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring resize-y disabled:opacity-60"
              />
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={biography.saving || !biography.auto}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={biography.regenerateDraft}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-border bg-card text-[12px] text-foreground hover:bg-[var(--surface-hover)] cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw size={12} aria-hidden="true" />
                  <span>重新自动生成</span>
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={biography.saving}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={biography.cancel}
                    className="px-2.5 py-1 rounded-md border border-border bg-card text-[12px] text-foreground hover:bg-[var(--surface-hover)] cursor-pointer disabled:opacity-50"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    disabled={biography.saving}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => void biography.commit()}
                    className="px-2.5 py-1 rounded-md bg-primary text-primary-foreground text-[12px] font-medium cursor-pointer disabled:opacity-50"
                  >
                    {biography.saving ? '保存中…' : '保存'}
                  </button>
                </div>
              </div>
            </div>
          ) : biography.displayed ? (
            <PersonEditableItem
              testId="biography-editable-content"
              readOnly={readOnly}
              ariaHasPopup={undefined}
              ariaLabel="编辑传记"
              onClick={handleStartEditBio}
            >
              <p className="text-[14px] text-foreground leading-6 whitespace-pre-wrap break-words">
                {biography.displayed}
              </p>
            </PersonEditableItem>
          ) : readOnly ? (
            <div className="px-2 py-1 text-[13px] text-muted-foreground">
              暂无传记
            </div>
          ) : (
            <div className="px-2 py-1">
              <PersonInlineAddButton
                label="添加传记"
                testId="biography-add-button"
                onClick={handleStartEditBio}
              />
            </div>
          )}
        </PersonSectionCard>

        {/* 5. 照片 */}
        {projectId && (
          <PersonGallerySection
            readOnly={readOnly}
            projectId={projectId}
            personName={header.displayName}
            items={personDetail.mediaItems}
            eventLabelById={
              new Map<string, string>([
                ...(person.events ?? []).map(
                  (ev): [string, string] => [
                    ev.id,
                    resolveEventDisplayTitle(ev.type, ev.subType),
                  ],
                ),
                ...detailSections.events.map(
                  (ev): [string, string] => [ev.id, ev.title],
                ),
              ])
            }
            loading={personDetail.mediaStatus === 'loading'}
            errorMessage={personDetail.mediaError}
            actionError={personDetail.actionError}
            onRetry={() => void personDetail.retryMedia()}
            collapsed={galleryCollapsed}
            onToggleCollapse={() => toggleSection('gallery')}
            onUploadFile={async (file) => {
              const result = await personDetail.uploadGalleryImage(file);
              if (!result.item) {
                throw new Error(result.error || '上传图片失败，请重试');
              }
              return result.item;
            }}
            onSetAsAvatar={personDetail.setGalleryItemAsAvatar}
            onDeleteLink={personDetail.deleteMediaLink}
          />
        )}
          </>
        )}
      </div>

      {!readOnly && (
        <>
          <ConfirmDialog
            open={deleteDialog.open}
            onOpenChange={deleteDialog.setOpen}
            destructive
            title={`删除「${header.displayName}」`}
            desc="删除后将同时移除该人物的相关关系与档案记录，此操作无法撤销。"
            cancelBtnText="取消"
            confirmText="确认删除"
            handleConfirm={() => {
              deleteDialog.setOpen(false);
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
            projectId={projectId}
            context={events.editContext}
            personDisplayName={events.targetDisplayName}
            allPersons={allPersons}
            spouseOptions={events.spouseOptions}
            personMediaItems={personDetail.mediaItems}
            onPersonMediaChanged={() => void personDetail.retryMedia()}
            errorMessage={mutationError}
            onClose={events.closeEdit}
            onSubmit={async (ctx, payload) => {
              await events.submit(ctx, payload);
              if (
                payload.type !== 'birth' &&
                payload.type !== 'death' &&
                (payload.type !== 'burial' || ctx.mode === 'create')
              ) {
                setEventsCollapseOverride({ personId: person.id, collapsed: false });
              }
            }}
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

          {family.model && onReorderChildren && (
            <ChildrenRankModal
              open={
                rankReorderTarget === 'children' ||
                (rankReorderTarget === 'siblings' &&
                  Boolean(family.model.siblingReorder))
              }
              parentName={
                rankReorderTarget === 'siblings' && family.model.siblingReorder
                  ? family.model.siblingReorder.anchorParentName
                  : header.displayName
              }
              childrenRows={
                rankReorderTarget === 'siblings' && family.model.siblingReorder
                  ? family.model.siblingReorder.rows
                  : family.model.children
              }
              currentPersonId={
                rankReorderTarget === 'siblings' ? person.id : undefined
              }
              relationTitlesByPersonId={relationTitlesByPersonId}
              errorMessage={mutationError}
              onClose={() => setRankReorderTarget(null)}
              onSave={(childIds) => {
                const targetParentId =
                  rankReorderTarget === 'siblings' &&
                  family.model?.siblingReorder
                    ? family.model.siblingReorder.anchorParentId
                    : person.id;
                return onReorderChildren(targetParentId, childIds);
              }}
            />
          )}

          <PersonAttributeModal
            context={attributes.modalContext}
            actionError={topErrorMessage}
            onClose={attributes.closeModal}
            onSaveAlias={async (ctx, nextAlias) => {
              const ok = await aliases.save(ctx, nextAlias);
              if (ok) {
                setBasicInfoCollapseOverride({ personId: person.id, collapsed: false });
              }
              return ok;
            }}
            onDeleteAlias={aliases.remove}
            onCreateAttribute={async (payload) => {
              const ok = await attributes.create(payload);
              if (ok) {
                setBasicInfoCollapseOverride({ personId: person.id, collapsed: false });
              }
              return ok;
            }}
            onUpdateAttribute={attributes.update}
            onDeleteAttribute={attributes.remove}
          />
        </>
      )}
    </aside>
  );
};
