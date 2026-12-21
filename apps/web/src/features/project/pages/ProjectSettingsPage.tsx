import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { FamilyIcon } from '@/components/common/FamilyIcon';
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
import { resolveProjectCapabilities, type MemberInvitePolicy } from '@yunpu/shared';
import {
  FamilyProfileFields,
  validateFamilyProfile,
  type FamilyFieldErrors,
  type FamilyProfileFormValues,
} from '../components/FamilyProfileFields';
import {
  ProjectClanBindingsSection,
  ProjectClanRequestsSection,
} from '../components/ProjectClanMembersSection';
import { ProjectAnnouncementsSection } from '../components/ProjectAnnouncementsSection';
import { ProjectCollaboratorsSection } from '../components/ProjectCollaboratorsSection';
import {
  parseFamilyManagementSection,
  resolveVisibleFamilyManagementSection,
  type FamilyManagementSection,
} from '../familyManagementSection';

const MAX_ICON_BYTES = 5 * 1024 * 1024;
const SUPPORTED_ICON_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

const SECTION_TITLES: Record<FamilyManagementSection, string> = {
  info: '家族信息',
  collaborators: '协作管理',
  'clan-requests': '族人申请',
  'clan-bindings': '族人绑定',
  announcements: '家族公告',
  danger: '删除家族',
};

type SettingsDraft = FamilyProfileFormValues & {
  iconKey: string | null;
  memberInvitePolicy: MemberInvitePolicy;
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

  const rawSection = useLocation({
    select: (location) =>
      (location.search as Record<string, unknown> | undefined)?.section,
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
    canEdit,
    canDeleteProject: canDelete,
    canManageMembers,
    settingsReadonlyReason: readonlyReason,
  } = access;
  const redirectedRef = useRef(false);

  const activeSection = resolveVisibleFamilyManagementSection(
    parseFamilyManagementSection(rawSection),
    canDelete,
  );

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
      memberInvitePolicy: activeProject?.memberInvitePolicy ?? 'invite_only',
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
        ...(canManageMembers
          ? { memberInvitePolicy: values.memberInvitePolicy }
          : {}),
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
      // ADR-0031：只有 VERSION_CONFLICT 才提供「刷新最新数据」；其它错误展示原始指引。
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

  if (projectQuery.isPending) {
    return (
      <div className="flex-1 h-full overflow-y-auto bg-background">
        <div className="mx-auto max-w-3xl px-6 py-8 md:px-10">
          <PageSkeleton variant="form" />
        </div>
      </div>
    );
  }

  if (projectQuery.error || !activeProject) {
    return (
      <div className="flex-1 h-full overflow-y-auto bg-background">
        <div className="mx-auto max-w-3xl px-6 py-8 md:px-10">
          <PageError onRetry={() => void projectQuery.refetch()} />
        </div>
      </div>
    );
  }

  if (!canAccessSettings) {
    return null;
  }

  return (
    <div className="flex-1 h-full overflow-y-auto bg-background">
      <div className="mx-auto max-w-3xl px-6 py-8 md:px-10">
        {/* 页头：当前管理分区标题与家族名 */}
        <header className="mb-8 border-b border-border/70 pb-5">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            {SECTION_TITLES[activeSection]}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {activeProject.name}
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
                {/* 家族图标行：紧凑单行 */}
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/70 pb-6">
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
                        <p role="alert" className="mt-1 text-xs text-destructive">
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

                {/* 家族档案字段（紧凑双列网格） */}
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

                <div className="mt-6 space-y-2 border-t border-border/60 pt-5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="settings-member-invite-policy"
                      className="text-sm font-medium text-foreground"
                    >
                      成员邀请策略
                    </label>
                    {!canManageMembers && (
                      <span className="text-[11px] text-muted-foreground">
                        仅家族所有者可调整
                      </span>
                    )}
                  </div>
                  <select
                    id="settings-member-invite-policy"
                    value={values.memberInvitePolicy}
                    disabled={!canManageMembers || saving}
                    onChange={(e) =>
                      handleFieldsChange({
                        memberInvitePolicy: e.target
                          .value as MemberInvitePolicy,
                      })
                    }
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <option value="invite_only">
                      允许已绑定族人邀请亲友（统一由管理员审批）
                    </option>
                    <option value="delegated_approval">
                      允许已绑定族人邀请并开放直系委托审批（仅限配偶/父母/兄妹/直系后代）
                    </option>
                    <option value="disabled">
                      禁止普通成员邀请（仅家族所有者可发邀请，立即拦截已有成员链接）
                    </option>
                  </select>
                  <p className="text-xs text-muted-foreground">
                    开启后，已完成本人绑定的族人可在小程序转发受限邀请卡；受邀人仍须经手机号自助认证或管理员人工审核后方可入族。
                  </p>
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
                <div className="flex items-center justify-end gap-2.5 border-t border-border/60 pt-5">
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

        {/* 分区 2：协作管理 */}
        {activeSection === 'collaborators' && (
          <ProjectCollaboratorsSection
            projectId={activeProjectId}
            projectName={activeProject.name}
            canManageMembers={canManageMembers}
          />
        )}

        {/* 分区 3a：族人管理 / 族人申请 */}
        {activeSection === 'clan-requests' && (
          <ProjectClanRequestsSection
            projectId={activeProjectId}
            projectName={activeProject.name}
            canManageMembers={canManageMembers}
          />
        )}

        {/* 分区 3b：族人管理 / 族人绑定 */}
        {activeSection === 'clan-bindings' && (
          <ProjectClanBindingsSection
            projectId={activeProjectId}
            projectName={activeProject.name}
            canManageMembers={canManageMembers}
          />
        )}

        {/* 分区 3c：家族公告（仅所有者可见，ADR-0139） */}
        {activeSection === 'announcements' && canDelete && (
          <ProjectAnnouncementsSection projectId={activeProjectId} />
        )}

        {/* 分区 4：删除家族（仅所有者可见） */}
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
