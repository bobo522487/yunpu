import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { resolveProjectCapabilities } from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import { FamilyIcon } from '@/components/common/FamilyIcon';
import { cn } from '@/lib/utils';
import ConfirmDialog from '../../dashboard/components/ConfirmDialog';
import PageError from '../../dashboard/components/PageError';
import PageSkeleton from '../../dashboard/components/PageSkeleton';
import { classifyFamilyMutationError } from '../../dashboard/familyMutationError';
import {
  formatGenealogyPlace,
  parsePlaceText,
} from '../../place-input';
import { useProjectId } from '../../../hooks/useProjectId';
import { deleteProject, updateProject } from '../../dashboard/api';
import {
  dashboardKeys,
  invalidateVisibleProjects,
  useProjectQuery,
} from '../../dashboard/queries';
import { uploadProjectMediaRequest } from '../../lineage/api';
import { ApiError, errorMessage } from '../../../lib/api';
import {
  FamilyProfileFields,
  validateFamilyProfile,
  type FamilyFieldErrors,
  type FamilyProfileFormValues,
} from '../components/FamilyProfileFields';
import { ProjectAnnouncementsSection } from '../components/ProjectAnnouncementsSection';
import { ProjectCollaboratorsSection } from '../components/ProjectCollaboratorsSection';
import { ProjectFrontMatterSettingsSection } from '../components/ProjectFrontMatterSettingsSection';
import { ProjectLayoutSettingsSection } from '../components/ProjectLayoutSettingsSection';
import { ProjectMembersDirectorySection } from '../components/ProjectMembersDirectorySection';
import { ProjectRequestsWorkbenchSection } from '../components/ProjectRequestsWorkbenchSection';
import { ProjectStatsSection } from '../components/ProjectStatsSection';
import {
  isWideFamilyManagementSection,
  parseFamilyManagementSearch,
  resolveVisibleFamilyManagementSection,
  type FamilyManagementSection,
  type RequestsWorkbenchTab,
} from '../familyManagementSection';

const MAX_ICON_BYTES = 5 * 1024 * 1024;
const SUPPORTED_ICON_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

const SECTION_META: Record<
  FamilyManagementSection,
  { title: string; subtitle: string }
> = {
  info: {
    title: '家族信息',
    subtitle: '维护家族徽标、姓氏、郡望、堂号与始迁地等基础档案。',
  },
  front_matter: {
    title: '封面与扉页',
    subtitle: '统一设定全家族谱书的封面模板、扉页风格、书名体例与公共版权默认信息。',
  },
  layout: {
    title: '版式设置',
    subtitle: '配置全家族统一的谱书版式、纸张尺寸、页眉与谱系排版规范。',
  },
  members: {
    title: '家族成员',
    subtitle: '查看全体已入族账号、角色与谱系本人绑定状态。',
  },
  requests: {
    title: '申请管理',
    subtitle: '统一处理入族待审批、发起邀请与邀请策略、以及族人身份绑定。',
  },
  collaborators: {
    title: '协作管理',
    subtitle: '管理家族编委权限，分配编辑者或查看者角色。',
  },
  announcements: {
    title: '家族公告',
    subtitle: '发布与置顶家族重要通知，同步推送至小程序家族页。',
  },
  stats: {
    title: '数据统计',
    subtitle: '全家族收录族人规模、支系世代分布与资料完整度一览。',
  },
  danger: {
    title: '删除家族',
    subtitle: '永久删除当前家族及其全部谱系、谱文与谱书数据。',
  },
};

type SettingsDraft = FamilyProfileFormValues & {
  iconKey: string | null;
};

type SaveError = {
  message: string;
  /** 仅版本冲突提供刷新入口（ADR-0031）。 */
  canRefresh: boolean;
};

const ProjectSettingsPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const activeProjectId = useProjectId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const rawSearch = useLocation({
    select: (location) =>
      (location.search as Record<string, unknown> | undefined) ?? {},
  });

  const projectQuery = useProjectQuery(activeProjectId);
  const activeProject = projectQuery.data;
  const expectedVersion = activeProject?.version;

  const access = useMemo(
    () => resolveProjectCapabilities(activeProject?.myRole),
    [activeProject?.myRole],
  );
  const {
    canAccessSettings,
    canEditFamilyInfo: canEdit,
    canEditFamilyLayout,
    canDeleteProject: canDelete,
    canManageMembers,
    settingsReadonlyReason,
  } = access;
  const readonlyReason =
    settingsReadonlyReason ??
    (!canEdit ? '仅家族所有者与管理者可修改家族信息，当前为只读模式' : null);
  const redirectedRef = useRef(false);

  const parsedSearch = useMemo(
    () => parseFamilyManagementSearch(rawSearch),
    [rawSearch],
  );
  const activeSection = resolveVisibleFamilyManagementSection(
    parsedSearch.section ?? 'info',
    canDelete,
  );
  const activeRequestsTab: RequestsWorkbenchTab = parsedSearch.tab ?? 'pending';

  useEffect(() => {
    if (projectQuery.isPending || !activeProject || canAccessSettings) {
      redirectedRef.current = false;
      return;
    }
    if (redirectedRef.current) return;
    redirectedRef.current = true;
    toast.info('当前角色仅有查看权限，无法访问家族管理');
    void navigate({
      to: '/projects/$projectId/lineage',
      params: { projectId: activeProjectId },
      replace: true,
    });
  }, [
    projectQuery.isPending,
    activeProject,
    canAccessSettings,
    navigate,
    activeProjectId,
  ]);

  const baseValues = useMemo<SettingsDraft>(
    () => ({
      familyName: activeProject?.name || '',
      familySurname: activeProject?.surname || '',
      ancestor: activeProject?.ancestor || '',
      junwang: activeProject?.junwang || '',
      hallName: activeProject?.hallName || '',
      regionPlace: parsePlaceText(activeProject?.originText ?? undefined),
      description: activeProject?.description || '',
      iconKey: activeProject?.iconKey ?? null,
    }),
    [activeProject],
  );

  const [draft, setDraft] = useState<{
    projectId: string;
    values: SettingsDraft;
  } | null>(null);
  const values =
    draft && draft.projectId === activeProjectId ? draft.values : baseValues;

  const [errors, setErrors] = useState<FamilyFieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<SaveError | null>(null);
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const [iconError, setIconError] = useState<string | null>(null);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const isDirty = JSON.stringify(values) !== JSON.stringify(baseValues);

  const handleFieldsChange = (patch: Partial<SettingsDraft>) => {
    setDraft((prev) => {
      const current =
        prev && prev.projectId === activeProjectId ? prev.values : baseValues;
      return { projectId: activeProjectId, values: { ...current, ...patch } };
    });
    if (saveError) setSaveError(null);
  };

  const handleResetDraft = () => {
    setDraft(null);
    setErrors({});
    setSaveError(null);
    setIconError(null);
  };

  const handleRequestsTabChange = (tab: RequestsWorkbenchTab) => {
    void navigate({
      to: '/projects/$projectId/settings',
      params: { projectId: activeProjectId },
      search: tab === 'pending' ? { section: 'requests' } : { section: 'requests', tab },
      replace: true,
    });
  };

  const handleIconFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeProjectId || !canEdit) return;

    const mime = file.type === 'image/jpg' ? 'image/jpeg' : file.type;
    if (!SUPPORTED_ICON_TYPES.has(mime)) {
      setIconError('仅支持 PNG、JPEG、WEBP 或 GIF 图片');
      return;
    }
    if (file.size > MAX_ICON_BYTES) {
      setIconError('图标图片大小不能超过 5MB');
      return;
    }

    setUploadingIcon(true);
    setIconError(null);
    try {
      const uploaded = await uploadProjectMediaRequest(
        activeProjectId,
        file,
        mime,
      );
      handleFieldsChange({ iconKey: uploaded.key });
    } catch (err) {
      setIconError(errorMessage(err));
    } finally {
      setUploadingIcon(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProjectId || !canEdit || !isDirty) return;

    const nextErrors = validateFamilyProfile(values);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSaving(true);
    setSaveError(null);

    const trimmedName = values.familyName.trim();
    const trimmedSurname = values.familySurname.trim();
    const trimmedAncestor = values.ancestor.trim();
    const trimmedJunwang = values.junwang.trim();
    const trimmedHall = values.hallName.trim();
    const formattedRegion = formatGenealogyPlace(values.regionPlace).trim();
    const trimmedDesc = values.description.trim();

    try {
      const updated = await updateProject(activeProjectId, {
        name: trimmedName,
        surname: trimmedSurname || null,
        ancestor: trimmedAncestor || null,
        junwang: trimmedJunwang || null,
        hallName: trimmedHall || null,
        originText: formattedRegion || null,
        description: trimmedDesc || null,
        iconKey: values.iconKey,
        version: expectedVersion ?? 1,
      });

      queryClient.setQueryData(dashboardKeys.project(activeProjectId), updated);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: dashboardKeys.project(activeProjectId),
        }),
        invalidateVisibleProjects(queryClient),
      ]);
      setDraft(null);
      toast.success('已保存更改');
    } catch (err) {
      const classified = classifyFamilyMutationError(
        err instanceof ApiError ? err.code : undefined,
        '项目已被他人修改，请刷新后重试',
      );
      setSaveError({
        message:
          classified.kind === 'version_conflict'
            ? classified.message
            : errorMessage(err),
        canRefresh: classified.kind === 'version_conflict',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRefreshLatest = () => {
    setDraft(null);
    setErrors({});
    setSaveError(null);
    void projectQuery.refetch();
  };

  const handleDelete = async () => {
    if (!activeProjectId || !canDelete) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteProject(activeProjectId);
      await invalidateVisibleProjects(queryClient);
      setConfirmDelete(false);
      toast.success('已删除家族项目');
      await navigate({ to: '/projects' });
    } catch (err) {
      setConfirmDelete(false);
      setDeleteError(errorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const containerWidthClass =
    activeSection === 'layout'
      ? 'max-w-none'
      : isWideFamilyManagementSection(activeSection)
        ? 'max-w-5xl'
        : 'max-w-3xl';

  if (projectQuery.isPending) {
    return (
      <div className="flex-1 h-full overflow-y-auto bg-background">
        <div className={cn('mx-auto px-6 py-8 md:px-10', containerWidthClass)}>
          <PageSkeleton variant="form" />
        </div>
      </div>
    );
  }

  if (projectQuery.error || !activeProject) {
    return (
      <div className="flex-1 h-full overflow-y-auto bg-background">
        <div className={cn('mx-auto px-6 py-8 md:px-10', containerWidthClass)}>
          <PageError onRetry={() => void projectQuery.refetch()} />
        </div>
      </div>
    );
  }

  if (!canAccessSettings) {
    return null;
  }

  const meta = SECTION_META[activeSection];

  return (
    <div className="flex-1 h-full overflow-y-auto bg-background">
      <div className={cn('mx-auto px-6 py-8 md:px-10', containerWidthClass)}>
        {/* 统一页头：分区标题 + 所属家族 + 一行说明 */}
        <header className="mb-7 border-b border-border pb-5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-foreground">
              {meta.title}
            </h1>
            <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
              {activeProject.name}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {meta.subtitle}
          </p>
        </header>

        {/* 分区 1：家族信息 */}
        {activeSection === 'info' && (
          <div className="space-y-8">
            {!canEdit && readonlyReason && (
              <p
                role="status"
                className="border-l-2 border-border pl-3 text-xs text-muted-foreground"
              >
                {readonlyReason}
              </p>
            )}

            <form
              onSubmit={(e) => void handleSave(e)}
              noValidate
              className="space-y-6"
            >
              <fieldset disabled={!canEdit} className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-4">
                  <div className="flex min-w-0 items-center gap-4">
                    <FamilyIcon
                      project={{
                        id: activeProjectId,
                        name: values.familyName || activeProject.name,
                        surname: values.familySurname,
                        iconKey: values.iconKey,
                      }}
                      size="lg"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-foreground">
                        家族图标
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        支持 PNG / JPEG / WEBP，不超过 5MB
                      </p>
                      {iconError && (
                        <p
                          role="alert"
                          className="mt-1 text-xs text-destructive"
                        >
                          {iconError}
                        </p>
                      )}
                    </div>
                  </div>

                  {canEdit && (
                    <div className="flex shrink-0 items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        onChange={(e) => void handleIconFileChange(e)}
                        disabled={saving || uploadingIcon}
                        className="hidden"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={saving || uploadingIcon}
                        onClick={() => fileInputRef.current?.click()}
                        className="h-8 gap-1.5 text-xs"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        {uploadingIcon
                          ? '上传中...'
                          : values.iconKey
                            ? '更换图标'
                            : '上传图标'}
                      </Button>

                      {values.iconKey && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={saving || uploadingIcon}
                          onClick={() => {
                            setIconError(null);
                            handleFieldsChange({ iconKey: null });
                          }}
                          className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          恢复默认
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-border bg-card p-5">
                  <FamilyProfileFields
                    values={values}
                    errors={errors}
                    onChange={handleFieldsChange}
                    onClearError={(field) =>
                      setErrors((prev) => ({ ...prev, [field]: undefined }))
                    }
                    disabled={!canEdit || saving}
                    idPrefix="settings-family"
                  />
                </div>
              </fieldset>

              {saveError && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
                >
                  <span>{saveError.message}</span>
                  {saveError.canRefresh && (
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      onClick={handleRefreshLatest}
                      className="h-auto p-0 text-xs text-destructive underline"
                    >
                      刷新最新数据
                    </Button>
                  )}
                </div>
              )}

              {canEdit && (
                <div className="flex items-center justify-end gap-2.5 border-t border-border pt-5">
                  {isDirty && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={saving || uploadingIcon}
                      onClick={handleResetDraft}
                    >
                      还原
                    </Button>
                  )}
                  <Button
                    type="submit"
                    size="sm"
                    disabled={saving || uploadingIcon || !isDirty}
                  >
                    {saving ? '保存中...' : '保存更改'}
                  </Button>
                </div>
              )}
            </form>
          </div>
        )}

        {/* 分区 1.2：封面与扉页设置（ADR-0155） */}
        {activeSection === 'front_matter' && (
          <ProjectFrontMatterSettingsSection
            projectId={activeProjectId}
            projectName={activeProject.name}
            hallName={activeProject.hallName}
            junwang={activeProject.junwang}
            canEdit={canEditFamilyLayout}
          />
        )}

        {/* 分区 1.5：家族版式设置（ADR-0154） */}
        {activeSection === 'layout' && (
          <ProjectLayoutSettingsSection
            projectId={activeProjectId}
            projectName={activeProject.name}
            hallName={activeProject.hallName}
            canEdit={canEditFamilyLayout}
          />
        )}

        {/* 分区 2：家族成员 */}
        {activeSection === 'members' && (
          <ProjectMembersDirectorySection projectId={activeProjectId} />
        )}

        {/* 分区 3：申请管理（待审批 + 邀请入族 + 已绑定认领） */}
        {activeSection === 'requests' && (
          <ProjectRequestsWorkbenchSection
            projectId={activeProjectId}
            projectName={activeProject.name}
            projectVersion={expectedVersion ?? 1}
            memberInvitePolicy={activeProject.memberInvitePolicy ?? 'invite_only'}
            canManageMembers={canManageMembers}
            activeTab={activeRequestsTab}
            onTabChange={handleRequestsTabChange}
          />
        )}

        {/* 分区 4：协作管理 */}
        {activeSection === 'collaborators' && (
          <ProjectCollaboratorsSection
            projectId={activeProjectId}
            projectName={activeProject.name}
            canManageMembers={canManageMembers}
          />
        )}

        {/* 分区 5：家族公告（owner & editor 均可管理，ADR-0143 §4） */}
        {activeSection === 'announcements' && (
          <ProjectAnnouncementsSection projectId={activeProjectId} />
        )}

        {/* 分区 6：数据统计 */}
        {activeSection === 'stats' && (
          <ProjectStatsSection projectId={activeProjectId} />
        )}

        {/* 分区 7：删除家族（仅族长可见） */}
        {activeSection === 'danger' && canDelete && (
          <section className="space-y-5">
            {deleteError && (
              <p
                role="alert"
                className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
              >
                {deleteError}
              </p>
            )}

            <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-5">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
                <div className="min-w-0 space-y-2">
                  <h2 className="text-sm font-semibold text-foreground">
                    永久删除「{activeProject.name}」
                  </h2>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    删除后将永久移除该家族项目及其下全部数据，且无法恢复：
                  </p>
                  <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                    <li>全部谱系结构、族人档案、亲属关系与照片媒体</li>
                    <li>全部谱文篇章、谱书编排与历史版本</li>
                    <li>全部协作成员权限、待处理邀请与族人绑定记录</li>
                  </ul>
                  <div className="pt-3">
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={deleting}
                      onClick={() => {
                        setDeleteError(null);
                        setConfirmDelete(true);
                      }}
                      className="gap-1.5"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      删除家族
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        <ConfirmDialog
          open={confirmDelete}
          title="删除家族"
          description={`此操作将永久移除该家族项目及其下全部谱系、谱文与谱书且不可撤销，请输入家族名称「${activeProject.name}」确认。`}
          confirmLabel="确认删除"
          danger
          pending={deleting}
          confirmTextMatch={activeProject.name}
          confirmInputLabel="请输入家族名称以确认删除"
          confirmInputPlaceholder="请输入家族名称"
          onConfirm={() => void handleDelete()}
          onCancel={() => setConfirmDelete(false)}
        />
      </div>
    </div>
  );
};

export default ProjectSettingsPage;
