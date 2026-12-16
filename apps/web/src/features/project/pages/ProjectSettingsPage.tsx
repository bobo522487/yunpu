import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Trash2, Upload } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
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
  useProjectMembersQuery,
  useProjectQuery,
} from '../../dashboard/queries';
import { uploadProjectMediaRequest } from '../../lineage/api';
import { ApiError, errorMessage } from '../../../lib/api';
import { resolveProjectCapabilities } from '@yunpu/shared';
import {
  FamilyProfileFields,
  validateFamilyProfile,
  type FamilyFieldErrors,
  type FamilyProfileFormValues,
} from '../components/FamilyProfileFields';
import { ProjectCollaboratorsSection } from '../components/ProjectCollaboratorsSection';

const MAX_ICON_BYTES = 5 * 1024 * 1024;
const SUPPORTED_ICON_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

type SettingsTab = 'general' | 'members';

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

  const [activeTab, setActiveTab] = useState<SettingsTab>('general');

  const projectQuery = useProjectQuery(activeProjectId);
  const membersQuery = useProjectMembersQuery(activeProjectId);
  const activeProject = projectQuery.data;
  const expectedVersion = activeProject?.version;
  const memberCount = membersQuery.data?.items?.length;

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

  useEffect(() => {
    if (projectQuery.isPending || !activeProject || canAccessSettings) {
      redirectedRef.current = false;
      return;
    }
    if (redirectedRef.current) return;
    redirectedRef.current = true;
    toast.info('当前角色仅有查看权限，无法访问家族设置');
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
        {/* 页头：极简标题与当前家族名 */}
        <header className="mb-6">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            家族设置
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {activeProject.name}
          </p>
        </header>

        {/* 顶部极简下划线 Tab 导航 */}
        <nav
          role="tablist"
          aria-label="家族设置分区"
          className="mb-8 flex items-center gap-6 border-b border-border"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'general'}
            onClick={() => setActiveTab('general')}
            className={`relative cursor-pointer pb-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              activeTab === 'general'
                ? 'text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            基本信息
            {activeTab === 'general' && (
              <span className="absolute inset-x-0 bottom-0 h-[2px] bg-primary" />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'members'}
            onClick={() => setActiveTab('members')}
            className={`relative inline-flex cursor-pointer items-center gap-1.5 pb-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              activeTab === 'members'
                ? 'text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <span>协作成员</span>
            {typeof memberCount === 'number' && (
              <span className="rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-normal tabular-nums text-muted-foreground">
                {memberCount}
              </span>
            )}
            {activeTab === 'members' && (
              <span className="absolute inset-x-0 bottom-0 h-[2px] bg-primary" />
            )}
          </button>
        </nav>

        {/* Tab 1：基本信息 */}
        {activeTab === 'general' && (
          <div role="tabpanel" className="space-y-10">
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
                  <div className="flex items-center gap-4 min-w-0">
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
                    <div className="flex items-center gap-2 shrink-0">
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

            {/* 危险操作：极简低饱和底部分割行（仅所有者可见） */}
            {canDelete && (
              <section className="border-t border-border pt-6">
                {deleteError && (
                  <p
                    role="alert"
                    className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
                  >
                    {deleteError}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-sm font-medium text-foreground">
                      删除当前家族
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      永久移除「{activeProject.name}」及全部谱系、谱文与谱书，此操作不可撤销。
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={deleting}
                    onClick={() => {
                      setDeleteError(null);
                      setConfirmDelete(true);
                    }}
                    className="gap-1.5 border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    删除家族
                  </Button>
                </div>
              </section>
            )}
          </div>
        )}

        {/* Tab 2：协作成员 */}
        {activeTab === 'members' && (
          <div role="tabpanel">
            <ProjectCollaboratorsSection
              projectId={activeProjectId}
              projectName={activeProject.name}
              canManageMembers={canManageMembers}
            />
          </div>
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
