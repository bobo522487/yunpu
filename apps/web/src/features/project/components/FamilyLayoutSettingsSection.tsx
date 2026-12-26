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

import {
  DEFAULT_GENERATION_FOCUS,
  type GenerationSettingsFocus,
} from '../familyManagementSection';

export interface FamilyLayoutSettingsSectionProps {
  project: ProjectRecord;
  canEdit: boolean;
  readonlyReason?: string | null;
  activeFocus?: GenerationSettingsFocus;
  onRefreshProject: () => void;
}

/**
 * 家族「生成设置」两栏工作台（薄 adapter，ADR-0194）：
 * 由外层二级导航控制 activeFocus，隐藏内部第二层大纲，仅维护全族共性生成参数。
 */
export const FamilyLayoutSettingsSection: React.FC<
  FamilyLayoutSettingsSectionProps
> = ({
  project,
  canEdit,
  readonlyReason,
  activeFocus = DEFAULT_GENERATION_FOCUS,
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
      controlledFamilyFocus={activeFocus}
      headerBadge="共性设置"
      containerTestId="project-unified-settings-section"
    />
  );
};
