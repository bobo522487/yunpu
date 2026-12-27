import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  ChevronRight,
  Crosshair,
  Lock,
  MoreVertical,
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
import { Textarea } from '@/components/ui/textarea';
import { cn } from '../../../lib/utils';
import type { PersonDto } from '../api';
import type { LineageGraphIndex } from '../domain/lineageGraphIndex';
import type { PersonAggregateMutation } from '../domain/lineageSession';
import { usePersonDetailController } from '../hooks/usePersonDetailController';
import type { LineageFocusedPersonDetail } from '../hooks/useLineageSession';
import { resolveEventDisplayTitle } from '../utils/personEvents';
import { ChildrenRankModal } from './ChildrenRankModal';
import {
  PersonAttributeSubView,
  resolveAttributeSubViewTitle,
} from './PersonAttributeSubView';
import { PersonAvatarPortrait } from './PersonAvatarPortrait';
import { PersonBasicInfoSection } from './PersonBasicInfoSection';
import {
  PersonEventSubView,
  resolveEventSubViewTitle,
} from './PersonEventSubView';
import { PersonEventsSection } from './PersonEventsSection';
import { PersonFamilySection } from './PersonFamilySection';
import { PersonGallerySection } from './PersonGallerySection';
import {
  InspectorDrillButton,
  InspectorPropertyRow,
  InspectorSection,
} from './PersonInspectorPrimitives';
import { PersonPortraitModal } from './PersonPortraitModal';
import { PersonVitalsSection } from './PersonVitalsSection';

export interface PersonSelfBindingBadge {
  isSelfBound: boolean;
  kinshipTitle: string | null;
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
 * NocoDB 风格扁平人物属性检查器（ADR-0198）：
 * - 固定 40px 单行面包屑顶栏（一级人名 / 二级下钻路径 + 定位 / ⋮ 更多 / 关闭）；
 * - 顶部随内容滚动的无标题身份摘要块（1px 底部分割线，无性别彩条）；
 * - 纯白底面上以 gap-5（20px）平铺 6 个无框无折叠分组：
 *   基本资料 → 详细资料 → 事件 → 家庭成员（下钻入口）→ 传记 → 照片；
 * - 出生/死亡/安葬、详细资料、事件、家庭成员均在面板内以面包屑方式下钻编辑。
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
  const [familySubViewOpen, setFamilySubViewOpen] = useState(false);

  const relationTitlesByPersonId = useMemo(
    () => new Map(allPersons.map((p) => [p.id, p.relationTitle])),
    [allPersons],
  );

  useEffect(() => {
    setFamilySubViewOpen(false);
  }, [person?.id]);

  if (!person) return null;

  const { gender, avatarUrl, lifespanText, generation } = header;
  const topErrorMessage = mutationError || personDetail.actionError;
  const isSelfBound = Boolean(selfBinding?.isSelfBound);
  const hasMoreMenuActions = !readOnly || Boolean(onAdminBindMember);

  const activeSubViewLabel: string | null = events.editContext
    ? resolveEventSubViewTitle(events.editContext)
    : attributes.modalContext
      ? resolveAttributeSubViewTitle(attributes.modalContext)
      : familySubViewOpen
        ? '家庭成员'
        : null;

  const handleReturnToRoot = () => {
    setFamilySubViewOpen(false);
    events.closeEdit();
    attributes.closeModal();
  };

  const openFamilySubView = () => {
    events.closeEdit();
    attributes.closeModal();
    setFamilySubViewOpen(true);
  };

  const familyCount = family.model?.totalMemberCount ?? 0;
  const showFamilySection = Boolean(
    family.model && (!readOnly || family.model.hasAnyFamily),
  );

  return (
    <aside
      style={{ width }}
      aria-label="人物详情抽屉"
      className="h-full max-w-[calc(100vw-20px)] bg-white dark:bg-card text-[#1F293A] dark:text-foreground border-l border-[#E7E7E9] dark:border-border flex flex-col overflow-hidden shrink-0 relative z-20"
    >
      {/* NocoDB 风格 40px 固定单行面包屑顶栏 */}
      <div
        data-testid="person-inspector-header"
        className="h-[40px] shrink-0 px-4 bg-white dark:bg-card border-b border-[#E7E7E9] dark:border-border flex items-center justify-between gap-2"
      >
        <nav
          aria-label="属性面板导航"
          data-testid="person-inspector-breadcrumb"
          className="flex items-center gap-1 min-w-0 text-[13px] leading-[18px]"
        >
          {activeSubViewLabel ? (
            <>
              <button
                type="button"
                data-testid="person-inspector-breadcrumb-root"
                onClick={handleReturnToRoot}
                className="font-medium text-[#4A5268] dark:text-muted-foreground hover:text-[#1F293A] dark:hover:text-foreground truncate cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
              >
                {header.displayName}
              </button>
              <ChevronRight
                size={13}
                aria-hidden="true"
                className="shrink-0 text-[#9CA3AF]"
              />
              <span className="font-[550] text-[#1F293A] dark:text-foreground shrink-0 truncate">
                {activeSubViewLabel}
              </span>
            </>
          ) : (
            <span className="font-[550] text-[#1F293A] dark:text-foreground truncate">
              {header.displayName}
            </span>
          )}
        </nav>

        <div className="flex items-center gap-0.5 shrink-0">
          {onFocusPerson && (
            <button
              type="button"
              aria-label="画布定位此人"
              title="画布定位"
              onClick={() => onFocusPerson(person.id)}
              className="w-[26px] h-[26px] rounded-[6px] flex items-center justify-center text-[#6A7184] hover:bg-[#F3F4F6] hover:text-[#1F293A] dark:hover:bg-[var(--surface-hover)] dark:hover:text-foreground transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Crosshair size={14} aria-hidden="true" />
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
                  className="w-[26px] h-[26px] rounded-[6px] flex items-center justify-center text-[#6A7184] hover:bg-[#F3F4F6] hover:text-[#1F293A] dark:hover:bg-[var(--surface-hover)] dark:hover:text-foreground transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <MoreVertical size={15} aria-hidden="true" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-40">
                {onAdminBindMember && (
                  <>
                    <DropdownMenuItem
                      data-testid="person-drawer-admin-bind-item"
                      onSelect={() => onAdminBindMember(person.id)}
                    >
                      绑定成员
                    </DropdownMenuItem>
                    {!readOnly && <DropdownMenuSeparator />}
                  </>
                )}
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
                    <DropdownMenuItem
                      variant="destructive"
                      disabled={header.isRoot}
                      onSelect={() => deleteDialog.setOpen(true)}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                      <span>{header.isRoot ? '始祖不可删除' : '删除此人'}</span>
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
              className="w-[26px] h-[26px] rounded-[6px] flex items-center justify-center text-[#6A7184] hover:bg-[#F3F4F6] hover:text-[#1F293A] dark:hover:bg-[var(--surface-hover)] dark:hover:text-foreground transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X size={15} strokeWidth={2} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* 纯白可滚动主体（底部 64px 留白，无固定保存栏） */}
      <div className="flex-1 min-h-0 overflow-y-auto [scrollbar-gutter:stable] bg-white dark:bg-card pb-16">
        {personDetail.detailError && (
          <div className="px-3 pt-3">
            <div
              role="alert"
              className="rounded-[8px] border border-destructive/25 bg-destructive/10 text-destructive px-3 py-2 text-[12px] flex items-center justify-between gap-2"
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
          </div>
        )}

        {topErrorMessage && (
          <div className="px-3 pt-3">
            <div
              role="alert"
              className="rounded-[8px] border border-destructive/25 bg-destructive/10 text-destructive px-3 py-2 text-[12px] flex items-center justify-between gap-2"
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
                <X size={13} aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {person.privacyRestricted === 'private' ? (
          <div className="p-3">
            <div
              data-testid="person-privacy-private-notice"
              className="rounded-[8px] border border-[#E7E7E9] dark:border-border bg-[#FAFAFB] dark:bg-muted/30 px-5 py-10 text-center space-y-2.5"
            >
              <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Lock className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="text-[13px] font-medium text-[#1F293A] dark:text-foreground">
                该用户已设置隐私，隐藏了个人信息
              </p>
              <p className="text-[12px] text-[#6A7184]">
                仅本人与管理员可查看完整资料
              </p>
            </div>
          </div>
        ) : events.editContext ? (
          <div className="p-3">
            <PersonEventSubView
              projectId={projectId}
              context={events.editContext}
              personDisplayName={events.targetDisplayName}
              allPersons={allPersons}
              spouseOptions={events.spouseOptions}
              personMediaItems={personDetail.mediaItems}
              onPersonMediaChanged={() => void personDetail.retryMedia()}
              errorMessage={mutationError}
              onClose={events.closeEdit}
              onSubmit={events.submit}
              onDelete={events.remove}
            />
          </div>
        ) : attributes.modalContext ? (
          <div className="p-3">
            <PersonAttributeSubView
              context={attributes.modalContext}
              actionError={mutationError}
              onClose={attributes.closeModal}
              onSaveAlias={aliases.save}
              onDeleteAlias={aliases.remove}
              onCreateAttribute={attributes.create}
              onUpdateAttribute={attributes.update}
              onDeleteAttribute={attributes.remove}
            />
          </div>
        ) : familySubViewOpen && family.model ? (
          <div data-testid="person-family-subview" className="p-3">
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
          </div>
        ) : (
          <>
            {/* 顶部无标题身份摘要块（NocoDB 同款单条 1px 底部分割线） */}
            <div
              data-testid="person-identity-summary"
              className="p-3 border-b border-[#E7E7E9] dark:border-border"
            >
              <div className="flex items-center gap-3">
                {readOnly ? (
                  <div className="relative rounded-full shrink-0">
                    <PersonAvatarPortrait
                      avatarUrl={avatarUrl}
                      displayName={header.displayName}
                      gender={gender}
                      sizeClass="w-10 h-10"
                      textClass="text-[15px]"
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
                      sizeClass="w-10 h-10"
                      textClass="text-[15px]"
                    />
                    <span
                      className={cn(
                        'absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-white dark:bg-card border border-[#E7E7E9] dark:border-border text-[#6A7184] group-hover:text-primary flex items-center justify-center transition-opacity',
                        avatarUrl
                          ? 'opacity-0 group-hover:opacity-100'
                          : 'opacity-100',
                      )}
                    >
                      <Camera size={9} aria-hidden="true" />
                    </span>
                  </button>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                    <span className="text-[14px] font-semibold text-[#1F293A] dark:text-foreground truncate">
                      {header.displayName}
                    </span>
                    {generation !== null && (
                      <span
                        data-testid="header-generation-badge"
                        className="inline-flex items-center px-1.5 py-0.5 rounded bg-[#F3F4F6] dark:bg-muted text-[11px] font-medium text-[#4A5268] dark:text-muted-foreground leading-none tabular-nums shrink-0"
                      >
                        {generation}世
                      </span>
                    )}
                    {header.rankBadge && (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-[#F3F4F6] dark:bg-muted text-[11px] font-medium text-[#4A5268] dark:text-muted-foreground leading-none shrink-0">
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
                    <span className="text-[12px] text-[#6A7184] dark:text-muted-foreground tabular-nums leading-none">
                      {lifespanText}
                    </span>
                    {pendingBindRequest?.isThisPerson ? (
                      <span className="inline-flex items-center gap-1.5 text-[11.5px] leading-none">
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
                            className="text-[#6A7184] hover:text-destructive underline-offset-2 hover:underline cursor-pointer disabled:opacity-50"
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

            {/* 扁平无框分组流（gap-5 = 20px，零组间分割线） */}
            <div className="p-3 flex flex-col gap-5">
              {person.privacyRestricted === 'partial' && (
                <div
                  data-testid="person-privacy-partial-notice"
                  className="flex items-start gap-2 rounded-[8px] border border-amber-500/30 bg-amber-500/8 px-2.5 py-2 text-[12px] text-amber-800 dark:text-amber-300"
                >
                  <ShieldAlert
                    className="h-4 w-4 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>已设置部分可见，敏感信息已隐藏</span>
                </div>
              )}

              {/* 1. 基本资料（行内直编 + 分段控件 + 生卒葬下钻） */}
              <PersonVitalsSection
                readOnly={readOnly}
                person={person}
                clanSurname={clanSurname}
                graphIndex={effectiveGraphIndex}
                onSaveVitalMutation={(mutation) =>
                  onUpdatePersonAggregate(person.id, mutation)
                }
                onEditBirth={vitals.openBirthEvent}
                onEditDeath={vitals.openDeathEvent}
                onEditBurial={vitals.openBurialEvent}
              />

              {/* 2. 详细资料（称谓 + 属性，点击下钻） */}
              <PersonBasicInfoSection
                readOnly={readOnly}
                aliases={detailSections.aliases}
                attributes={detailSections.attributes}
                onCreateBasicInfo={attributes.openCreate}
                onEditAlias={attributes.openEditAlias}
                onEditAttribute={attributes.openEdit}
              />

              {/* 3. 事件（点击下钻） */}
              <PersonEventsSection
                readOnly={readOnly}
                events={detailSections.events}
                onCreateEvent={events.openCreate}
                onEditPersonalEvent={events.openEditPersonal}
                onEditCoupleEvent={events.openEditCouple}
              />

              {/* 4. 家庭成员（一级摘要计数入口，点击下钻） */}
              {showFamilySection && (
                <InspectorSection testId="section-family" title="家庭成员">
                  <InspectorPropertyRow label="成员">
                    <InspectorDrillButton
                      testId="family-drill-trigger"
                      value={
                        familyCount > 0 ? `共 ${familyCount} 位` : '暂无家庭成员'
                      }
                      ariaLabel="查看与编辑家庭成员"
                      onClick={openFamilySubView}
                    />
                  </InspectorPropertyRow>
                </InspectorSection>
              )}

              {/* 5. 传记（一级扁平直编，失焦自动保存） */}
              <InspectorSection
                testId="section-biography"
                title="传记"
                action={
                  !readOnly && biography.auto ? (
                    <button
                      type="button"
                      disabled={biography.saving}
                      onClick={() => void biography.regenerateDraft()}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[6px] text-[12px] font-medium text-[#6A7184] hover:text-primary hover:bg-primary/8 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw size={11.5} aria-hidden="true" />
                      <span>自动生成</span>
                    </button>
                  ) : undefined
                }
              >
                {readOnly ? (
                  biography.displayed ? (
                    <p
                      data-testid="biography-readonly-content"
                      className="text-[13px] text-[#374151] dark:text-foreground leading-[20px] whitespace-pre-wrap break-words"
                    >
                      {biography.displayed}
                    </p>
                  ) : (
                    <div className="text-[12.5px] text-[#9CA3AF]">暂无传记</div>
                  )
                ) : (
                  <Textarea
                    data-testid="biography-inline-textarea"
                    rows={4}
                    value={biography.draft}
                    placeholder="填写人物传记，失焦自动保存…"
                    disabled={biography.saving}
                    onChange={(e) => biography.setDraft(e.target.value)}
                    onBlur={() => void biography.commit()}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                        e.currentTarget.blur();
                      }
                    }}
                    className="w-full rounded-[8px] border border-[#E7E7E9] dark:border-border bg-white dark:bg-card px-2.5 py-2 text-[13px] text-[#1F293A] dark:text-foreground leading-[20px] placeholder:text-[#9CA3AF] focus-visible:outline-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary/20 resize-y disabled:opacity-60"
                  />
                )}
              </InspectorSection>

              {/* 6. 照片 */}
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
            </div>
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

          {onReorderChildren &&
            rankReorderTarget &&
            (() => {
              const target =
                rankReorderTarget === 'children'
                  ? family.model
                    ? {
                        parentId: person.id,
                        rows: family.model.children,
                        title: `调整${header.displayName}的儿女排行`,
                      }
                    : null
                  : family.model?.siblingReorder
                    ? {
                        parentId: family.model.siblingReorder.parentId,
                        rows: family.model.siblingReorder.rows,
                        title: `调整${header.displayName}的兄妹排行`,
                      }
                    : null;
              if (!target) return null;
              return (
                <ChildrenRankModal
                  open
                  onClose={() => setRankReorderTarget(null)}
                  title={target.title}
                  childrenRows={target.rows.map((row) => ({
                    id: row.personId,
                    displayName: row.displayName,
                    gender: row.gender,
                    birthYear: row.birthYear,
                    birthOrder: row.birthOrder,
                    relationTitle:
                      relationTitlesByPersonId.get(row.personId) ?? null,
                  }))}
                  onSave={async (orderedIds) => {
                    const ok = await onReorderChildren(
                      target.parentId,
                      orderedIds,
                    );
                    if (ok !== false) {
                      setRankReorderTarget(null);
                    }
                  }}
                />
              );
            })()}
        </>
      )}
    </aside>
  );
};
