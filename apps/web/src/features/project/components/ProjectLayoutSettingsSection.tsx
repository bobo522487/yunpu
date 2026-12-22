import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { RotateCcw, Save } from 'lucide-react';
import { toast } from 'sonner';
import {
  composeBookLayoutConfig,
  createEmptyBookSections,
  DEFAULT_FAMILY_LAYOUT,
  extractFamilyLayoutConfig,
  type FamilyLayoutConfigInput,
} from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import { ApiError, errorMessage } from '../../../lib/api';
import { invalidateBooksList } from '../../books/queries';
import { BookLayoutStep } from '../../books/components/BookLayoutStep';
import type { BookLayoutConfig, BookRecord } from '../../books/types';
import PageError from '../../dashboard/components/PageError';
import PageSkeleton from '../../dashboard/components/PageSkeleton';
import { updateFamilyLayoutConfig } from '../../dashboard/api';
import { classifyFamilyMutationError } from '../../dashboard/familyMutationError';
import {
  dashboardKeys,
  invalidateVisibleProjects,
  useFamilyLayoutConfigQuery,
} from '../../dashboard/queries';

export interface ProjectLayoutSettingsSectionProps {
  projectId: string;
  projectName: string;
  hallName?: string | null;
  canEdit: boolean;
}

type SaveError = {
  message: string;
  canRefresh: boolean;
};

/**
 * 家族级 1:1 统一版式设置分区（ADR-0154）：
 * - 全家族所有谱书、谱文排版预览与切片共享此版式配置；
 * - 仅 owner / admin 可保存修改，editor 只读预览；
 * - 修改仅作用于后续新生成的谱书版本，不改变历史已固化的 BookEdition。
 */
export const ProjectLayoutSettingsSection: React.FC<
  ProjectLayoutSettingsSectionProps
> = ({ projectId, projectName, hallName, canEdit }) => {
  const queryClient = useQueryClient();
  const layoutQuery = useFamilyLayoutConfigQuery(projectId);
  const record = layoutQuery.data;

  const baseLayout = useMemo<FamilyLayoutConfigInput>(
    () =>
      record?.layoutConfig
        ? extractFamilyLayoutConfig(record.layoutConfig)
        : { ...DEFAULT_FAMILY_LAYOUT },
    [record?.layoutConfig],
  );

  const [draft, setDraft] = useState<{
    projectId: string;
    version: number;
    layout: FamilyLayoutConfigInput;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<SaveError | null>(null);

  const currentLayout =
    draft &&
    draft.projectId === projectId &&
    draft.version === (record?.version ?? 1)
      ? draft.layout
      : baseLayout;

  const isDirty =
    JSON.stringify(currentLayout) !== JSON.stringify(baseLayout);

  const previewBook = useMemo<BookRecord>(() => {
    const composedLayout = composeBookLayoutConfig(currentLayout, {}, 1);
    const defaultTitle = projectName ? `${projectName}家谱` : '家族宗谱';
    return {
      id: `family-layout-preview-${projectId}`,
      projectId,
      folderId: null,
      bookName: defaultTitle,
      headerName: defaultTitle,
      hallName: hallName?.trim() || '',
      volumeNo: '卷一',
      editor: '',
      compilationDate: new Date().toISOString().slice(0, 10),
      sections: createEmptyBookSections(),
      publishingMeta: {},
      startPageNo: 1,
      layoutConfig: composedLayout,
      seq: 0,
      version: 1,
      createdAt: '',
      updatedAt: '',
    };
  }, [currentLayout, hallName, projectId, projectName]);

  const handleLayoutPatch = (patch: Partial<BookLayoutConfig>) => {
    if (!canEdit) return;
    const merged = extractFamilyLayoutConfig({
      ...currentLayout,
      ...patch,
    });
    setDraft({
      projectId,
      version: record?.version ?? 1,
      layout: merged,
    });
    if (saveError) setSaveError(null);
  };

  const handleReset = () => {
    setDraft(null);
    setSaveError(null);
  };

  const handleSave = async () => {
    if (!canEdit || !isDirty || !record) return;
    setSaving(true);
    setSaveError(null);
    try {
      const updated = await updateFamilyLayoutConfig(projectId, {
        version: record.version,
        layoutConfig: currentLayout,
      });
      queryClient.setQueryData(
        dashboardKeys.familyLayoutConfig(projectId),
        updated,
      );
      await Promise.all([
        invalidateBooksList(queryClient, projectId),
        invalidateVisibleProjects(queryClient),
      ]);
      setDraft(null);
      toast.success('已保存家族版式设置');
    } catch (err) {
      const classified = classifyFamilyMutationError(
        err instanceof ApiError ? err.code : undefined,
        '家族版式设置已被他人修改，请刷新后重试',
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

  if (layoutQuery.isPending) {
    return <PageSkeleton variant="form" />;
  }

  if (layoutQuery.error || !record) {
    return <PageError onRetry={() => void layoutQuery.refetch()} />;
  }

  return (
    <div
      data-testid="project-layout-settings-section"
      className="flex flex-col gap-3 min-h-[640px]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
        <div className="min-w-0 space-y-0.5">
          {!canEdit ? (
            <p
              role="status"
              className="text-xs font-medium text-muted-foreground"
            >
              仅家族所有者与管理者可修改家族版式设置，当前为只读模式。
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">
              全家族所有谱书、谱文预览与印刷导出均统一继承此处版式；修改不会影响历史已生成的谱书版本。
            </p>
          )}
          {saveError && (
            <div
              role="alert"
              className="flex flex-wrap items-center gap-2 pt-1 text-xs text-destructive"
            >
              <span>{saveError.message}</span>
              {saveError.canRefresh && (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  onClick={() => {
                    setDraft(null);
                    setSaveError(null);
                    void layoutQuery.refetch();
                  }}
                  className="h-auto p-0 text-xs text-destructive underline"
                >
                  刷新最新配置
                </Button>
              )}
            </div>
          )}
        </div>

        {canEdit && (
          <div className="flex items-center gap-2 shrink-0">
            {isDirty && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={saving}
                onClick={handleReset}
                className="h-8 gap-1.5 text-xs"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                还原
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              disabled={saving || !isDirty}
              onClick={() => void handleSave()}
              data-testid="save-family-layout-button"
              className="h-8 gap-1.5 text-xs"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? '保存中…' : '保存版式设置'}
            </Button>
          </div>
        )}
      </div>

      <div className="flex-1 min-h-[580px] rounded-xl border border-border overflow-hidden flex flex-col">
        <BookLayoutStep
          book={previewBook}
          onLayoutPatch={handleLayoutPatch}
          readOnly={!canEdit}
        />
      </div>
    </div>
  );
};
