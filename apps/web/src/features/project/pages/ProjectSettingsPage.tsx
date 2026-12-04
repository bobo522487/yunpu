import React, { useMemo, useRef, useState } from 'react';
import { RotateCcw, Trash2, Upload } from 'lucide-react';
import { useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { FamilyIcon } from '@/components/common/FamilyIcon';
import ConfirmDialog from '../../dashboard/components/ConfirmDialog';
import PageError from '../../dashboard/components/PageError';
import PageSkeleton from '../../dashboard/components/PageSkeleton';
import { classifyOrganizationMutationError } from '../../dashboard/organizationMutationError';
import {
  formatGenealogyPlace,
  parsePlaceText,
} from '../../place-input';
import { useProjectId } from '../../../hooks/useProjectId';
import {
  useCurrentOrganization,
  useCurrentOrganizationId,
  useOrganizationProjectActions,
  useOrganizationQuery,
  useProjectQuery,
} from '../../dashboard/queries';
import { uploadProjectMediaRequest } from '../../lineage/api';
import { ApiError, errorMessage } from '../../../lib/api';
import { resolveProjectSettingsAccess } from '../projectSettingsAccess';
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
  const activeProjectId = useProjectId();
  const activeOrganizationId = useCurrentOrganizationId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { updateProject, deleteProject } = useOrganizationProjectActions();
  const currentOrg = useCurrentOrganization();
  const isCollaboratorOnly = Boolean(currentOrg?.isCollaboratorOnly);
  const organizationQuery = useOrganizationQuery(activeOrganizationId, {
    enabled: Boolean(activeOrganizationId) && !isCollaboratorOnly,
  });

  const projectQuery = useProjectQuery(activeProjectId, { retry: false });
  const activeProject = projectQuery.data;
  const expectedVersion = activeProject?.version;

  const effectiveRole = activeProject?.myRole ?? organizationQuery.data?.myRole;
  const effectiveOrgStatus =
    activeProject?.organizationStatus ?? organizationQuery.data?.status;
  const isOrgAdmin = activeProject?.isOrgAdmin;
  const access = useMemo(
    () =>
      resolveProjectSettingsAccess(
        effectiveRole,
        effectiveOrgStatus,
        isOrgAdmin !== undefined ? { isOrgAdmin } : undefined,
      ),
    [effectiveRole, effectiveOrgStatus, isOrgAdmin],
  );
  const { canEdit, canDelete, canManageMembers, readonlyReason } = access;

  const baseValues = useMemo<SettingsDraft>(
    () => ({
      familyName: activeProject?.name || '',
      familySurname: activeProject?.surname || '',
      ancestor: activeProject?.ancestor || '',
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
    const trimmedHall = values.hallName.trim();
    const formattedRegion = formatGenealogyPlace(values.regionPlace).trim();
    const trimmedDesc = values.description.trim();

    try {
      await updateProject(activeProjectId, {
        name: trimmedName,
        surname: trimmedSurname || null,
        ancestor: trimmedAncestor || null,
        hallName: trimmedHall || null,
        originText: formattedRegion || null,
        description: trimmedDesc || null,
        iconKey: values.iconKey,
        version: expectedVersion,
      });

      setDraft(null);
      toast.success('已保存更改');
    } catch (err) {
      // ADR-0031：只有 VERSION_CONFLICT 才提供「刷新最新数据」；其它错误展示原始指引。
      const classified = classifyOrganizationMutationError(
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
        <div className="max-w-2xl mx-auto px-4 md:px-8 py-6">
          <PageSkeleton variant="form" />
        </div>
      </div>
    );
  }

  if (projectQuery.error || !activeProject) {
    return (
      <div className="flex-1 h-full overflow-y-auto bg-background">
        <div className="max-w-2xl mx-auto px-4 md:px-8 py-6">
          <PageError onRetry={() => void projectQuery.refetch()} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 h-full overflow-y-auto bg-background">
      <div className="max-w-2xl mx-auto px-4 md:px-8 py-6 space-y-6">
        <div>
          <h1 className="yp-h1 text-foreground">家族设置</h1>
          <p className="text-[13px] text-muted-foreground mt-0.5">
            管理「{activeProject.name}」的谱牒基础档案信息。
          </p>
        </div>

        {!canEdit && readonlyReason && (
          <p
            role="status"
            className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-[13px] text-muted-foreground"
          >
            {readonlyReason}
          </p>
        )}

        {/* 基本信息：与新建家族弹窗字段保持一致 */}
        <section className="space-y-4 border-t border-border pt-6">
          <h2 className="yp-h3 text-foreground">基本信息</h2>
          <form
            onSubmit={(e) => void handleSave(e)}
            noValidate
            className="space-y-5"
          >
            {/* fieldset 统一禁用原生控件（含地区输入），避免只读态仍有可编辑字段 */}
            <fieldset disabled={!canEdit} className="space-y-5">
              <div className="space-y-3 pb-4 border-b border-border/70">
                <div className="flex items-center justify-between gap-2">
                  <Label className="block">家族图标</Label>
                  <span className="text-[11px] text-muted-foreground">
                    展示于导航条顶部、家族卡片与面包屑
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                  <FamilyIcon
                    project={{
                      id: activeProjectId,
                      name: values.familyName || activeProject.name,
                      surname: values.familySurname,
                      iconKey: values.iconKey,
                    }}
                    size="xl"
                  />

                  {canEdit && (
                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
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
                          className="h-8 gap-1.5 text-[12px] focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Upload size={13} />
                          {uploadingIcon
                            ? '上传中...'
                            : values.iconKey
                              ? '更换图片'
                              : '上传图片'}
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
                            className="h-8 gap-1.5 text-[12px] text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <RotateCcw size={13} />
                            恢复默认姓氏图标
                          </Button>
                        )}
                      </div>
                      <p className="text-[11.5px] text-muted-foreground leading-snug">
                        默认根据家族姓氏生成并自动适配当前配色预设；也可上传自定义图片（PNG/JPEG/WEBP/GIF，不超过
                        5MB）。
                      </p>
                    </div>
                  )}

                  {iconError && (
                    <p role="alert" className="text-[12px] text-destructive">
                      {iconError}
                    </p>
                  )}
                </div>
              </div>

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
                className="text-[12px] text-destructive bg-destructive/5 border border-destructive/30 rounded-md px-3 py-2 flex flex-wrap items-center gap-2"
              >
                <span>{saveError.message}</span>
                {saveError.canRefresh && (
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    onClick={handleRefreshLatest}
                    className="h-auto p-0 text-[12px] text-destructive underline focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    刷新最新数据
                  </Button>
                )}
              </div>
            )}

            {canEdit && (
              <div className="flex items-center gap-3 pt-1">
                <Button
                  type="submit"
                  size="sm"
                  disabled={saving || uploadingIcon || !isDirty}
                  className="whitespace-nowrap shrink-0 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {saving ? '保存中...' : '保存更改'}
                </Button>
              </div>
            )}
          </form>
        </section>

        {/* 家族协作成员（ADR-0075） */}
        <ProjectCollaboratorsSection
          projectId={activeProjectId}
          projectName={activeProject.name}
          canManageMembers={canManageMembers}
        />

        {/* 危险区：仅组织管理员可见 */}
        {canDelete && (
          <section className="rounded-lg border border-destructive/30 bg-destructive/5 p-5 space-y-4">
            <h2 className="yp-h3 text-foreground">危险操作</h2>

            {deleteError && (
              <p
                role="alert"
                className="text-[12px] text-destructive bg-destructive/5 border border-destructive/30 rounded-md px-3 py-2"
              >
                {deleteError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[13px] font-medium text-destructive">
                  删除当前家族
                </div>
                <div className="text-[12px] text-muted-foreground mt-0.5">
                  永久移除该家族项目及其下全部谱系、谱文与谱书且不可撤销。
                </div>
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
                className="gap-1.5 text-destructive hover:text-destructive border-destructive/30 hover:bg-destructive/10 whitespace-nowrap shrink-0 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Trash2 size={13} /> 删除家族
              </Button>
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
