import React, { useCallback, useMemo } from 'react';
import type { ProjectRecord } from '@yunpu/shared';
import { errorMessage } from '../../../lib/api';
import { uploadArticleAssetRequest } from '../../articles/api';
import {
  BookStyleWorkbench,
  type FamilyWorkbenchSource,
} from '../../books/workbench';
import PageError from '../../dashboard/components/PageError';
import PageSkeleton from '../../dashboard/components/PageSkeleton';
import { useFamilyLayoutPersistence } from '../../dashboard/useFamilyLayoutPersistence';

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
  const { layoutQuery, serverLayout, saveError, persist, refresh } =
    useFamilyLayoutPersistence({
      projectId,
      canEdit,
    });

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
    refresh(onRefreshProject);
  }, [onRefreshProject, refresh]);

  const source = useMemo<FamilyWorkbenchSource>(
    () => ({
      scope: 'family',
      entityKey: projectId,
      projectId,
      familyName: project.name || '',
      hallName: project.hallName || '',
      junwang: project.junwang || '',
      initialLayout: serverLayout,
      persist,
    }),
    [
      projectId,
      project.name,
      project.hallName,
      project.junwang,
      serverLayout,
      persist,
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
