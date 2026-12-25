import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  DEFAULT_FAMILY_LAYOUT,
  extractFamilyLayoutConfig,
  type FamilyLayoutConfigInput,
  type ProjectRecord,
} from '@yunpu/shared';
import { ApiError, errorMessage } from '../../../lib/api';
import { uploadArticleAssetRequest } from '../../articles/api';
import { invalidateBooksList } from '../../books/queries';
import {
  BookStyleWorkbench,
  type FamilyWorkbenchSource,
  type WorkbenchSaveError,
} from '../../books/workbench';
import PageError from '../../dashboard/components/PageError';
import PageSkeleton from '../../dashboard/components/PageSkeleton';
import { updateFamilyLayoutConfig } from '../../dashboard/api';
import { classifyFamilyMutationError } from '../../dashboard/familyMutationError';
import {
  dashboardKeys,
  invalidateVisibleProjects,
  useFamilyLayoutConfigQuery,
} from '../../dashboard/queries';

export interface FamilyLayoutSettingsSectionProps {
  project: ProjectRecord;
  canEdit: boolean;
  readonlyReason?: string | null;
  initialFocus?: 'profile' | 'front_matter' | 'layout';
  onRefreshProject: () => void;
}

/**
 * 家族默认版式设置（薄 adapter）：
 * 仅负责把家族级 layoutConfig 查询、版本冲突处理与图片上传适配到 BookStyleWorkbench 三栏上下文工作台（ADR-0191）。
 */
export const FamilyLayoutSettingsSection: React.FC<
  FamilyLayoutSettingsSectionProps
> = ({
  project,
  canEdit,
  readonlyReason,
  initialFocus,
  onRefreshProject,
}) => {
  const projectId = project.id;
  const queryClient = useQueryClient();
  const layoutQuery = useFamilyLayoutConfigQuery(projectId);
  const layoutRecord = layoutQuery.data;

  const [saveError, setSaveError] = useState<WorkbenchSaveError | null>(null);
  const layoutVersionRef = useRef<number>(layoutRecord?.version ?? 1);
  useEffect(() => {
    if (layoutRecord?.version !== undefined) {
      layoutVersionRef.current = layoutRecord.version;
    }
  }, [layoutRecord?.version]);

  useEffect(() => {
    setSaveError(null);
  }, [projectId]);

  const initialLayout = useMemo<FamilyLayoutConfigInput>(
    () =>
      layoutRecord?.layoutConfig
        ? extractFamilyLayoutConfig(layoutRecord.layoutConfig)
        : { ...DEFAULT_FAMILY_LAYOUT },
    [layoutRecord],
  );

  const persistLayout = useCallback(
    async (nextLayout: FamilyLayoutConfigInput): Promise<boolean> => {
      if (!canEdit || !layoutRecord) return true;
      setSaveError(null);
      try {
        const updated = await updateFamilyLayoutConfig(projectId, {
          version: layoutVersionRef.current,
          layoutConfig: nextLayout,
        });
        layoutVersionRef.current = updated.version;
        queryClient.setQueryData(
          dashboardKeys.familyLayoutConfig(projectId),
          updated,
        );
        void Promise.all([
          invalidateBooksList(queryClient, projectId),
          invalidateVisibleProjects(queryClient),
          queryClient.invalidateQueries({
            queryKey: dashboardKeys.project(projectId),
          }),
        ]);
        return true;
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
        return false;
      }
    },
    [canEdit, layoutRecord, projectId, queryClient],
  );

  const uploadAsset = useCallback(
    async (file: File, assetTitle: string): Promise<string | undefined> => {
      const res = await uploadArticleAssetRequest(
        projectId,
        file,
        file.type || 'image/png',
        { title: assetTitle },
      );
      return res.url;
    },
    [projectId],
  );

  const handleRefreshLatest = useCallback(() => {
    setSaveError(null);
    onRefreshProject();
    void layoutQuery.refetch();
  }, [onRefreshProject, layoutQuery]);

  const source = useMemo<FamilyWorkbenchSource>(
    () => ({
      scope: 'family',
      entityKey: projectId,
      projectId,
      familyName: project.name || '',
      hallName: project.hallName || '',
      junwang: project.junwang || '',
      initialLayout,
      persist: persistLayout,
    }),
    [
      projectId,
      project.name,
      project.hallName,
      project.junwang,
      initialLayout,
      persistLayout,
    ],
  );

  if (layoutQuery.isPending) {
    return <PageSkeleton variant="form" />;
  }

  if (layoutQuery.isError) {
    return (
      <PageError
        message={errorMessage(layoutQuery.error)}
        onRetry={() => void layoutQuery.refetch()}
      />
    );
  }

  return (
    <BookStyleWorkbench
      source={source}
      canEdit={canEdit}
      readonlyReason={readonlyReason}
      saveError={saveError}
      onRefreshLatest={handleRefreshLatest}
      uploadAsset={uploadAsset}
      initialSection={initialFocus === 'layout' ? 'global' : 'cover'}
      headerBadge="默认版式"
      containerTestId="project-unified-settings-section"
    />
  );
};
