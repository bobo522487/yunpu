import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  DEFAULT_FAMILY_LAYOUT,
  extractFamilyLayoutConfig,
  type FamilyLayoutConfigInput,
  type FamilyLayoutConfigRecord,
  type UpdateFamilyLayoutConfigInput,
} from '@yunpu/shared';
import { ApiError, errorMessage } from '../../lib/api';
import { invalidateBooksList } from '../books/queries';
import { useAutoSaveQueue } from '../project/hooks/useAutoSaveQueue';
import { updateFamilyLayoutConfig } from './api';
import { classifyFamilyMutationError } from './familyMutationError';
import {
  dashboardKeys,
  invalidateVisibleProjects,
  useFamilyLayoutConfigQuery,
} from './queries';

export const DEFAULT_FAMILY_LAYOUT_CONFLICT_MESSAGE =
  '家族版式设置已被他人修改，请刷新后重试';

export interface FamilyLayoutSaveError {
  message: string;
  canRefresh: boolean;
}

export interface FamilyLayoutPersistenceAdapter {
  updateLayout: (
    projectId: string,
    input: UpdateFamilyLayoutConfigInput,
  ) => Promise<FamilyLayoutConfigRecord>;
  invalidateAfterSave: (
    queryClient: QueryClient,
    projectId: string,
  ) => Promise<unknown>;
}

export const DEFAULT_FAMILY_LAYOUT_PERSISTENCE_ADAPTER: FamilyLayoutPersistenceAdapter =
  {
    updateLayout: updateFamilyLayoutConfig,
    invalidateAfterSave: (queryClient, projectId) =>
      Promise.all([
        invalidateBooksList(queryClient, projectId),
        invalidateVisibleProjects(queryClient),
        queryClient.invalidateQueries({
          queryKey: dashboardKeys.project(projectId),
        }),
      ]),
  };

export type FamilyLayoutPersistResult =
  | { ok: true; updated: FamilyLayoutConfigRecord }
  | { ok: false; error: FamilyLayoutSaveError };

/**
 * 纯函数持久化执行器（local-substitutable 接缝）：
 * 统一执行乐观锁提交、Query 缓存回写、三路缓存失效与 version_conflict 分类，
 * 供 React 会话钩子与无 DOM 单元测试直接复用。
 */
export async function executeFamilyLayoutPersist(params: {
  projectId: string;
  version: number;
  nextLayout: FamilyLayoutConfigInput;
  queryClient: QueryClient;
  conflictMessage?: string;
  adapter?: Partial<FamilyLayoutPersistenceAdapter>;
}): Promise<FamilyLayoutPersistResult> {
  const {
    projectId,
    version,
    nextLayout,
    queryClient,
    conflictMessage = DEFAULT_FAMILY_LAYOUT_CONFLICT_MESSAGE,
    adapter,
  } = params;

  const updateLayout =
    adapter?.updateLayout ?? DEFAULT_FAMILY_LAYOUT_PERSISTENCE_ADAPTER.updateLayout;
  const invalidateAfterSave =
    adapter?.invalidateAfterSave ??
    DEFAULT_FAMILY_LAYOUT_PERSISTENCE_ADAPTER.invalidateAfterSave;

  try {
    const updated = await updateLayout(projectId, {
      version,
      layoutConfig: nextLayout,
    });
    queryClient.setQueryData(
      dashboardKeys.familyLayoutConfig(projectId),
      updated,
    );
    void invalidateAfterSave(queryClient, projectId);
    return { ok: true, updated };
  } catch (err) {
    const classified = classifyFamilyMutationError(
      err instanceof ApiError ? err.code : undefined,
      conflictMessage,
    );
    return {
      ok: false,
      error: {
        message:
          classified.kind === 'version_conflict'
            ? classified.message
            : errorMessage(err),
        canRefresh: classified.kind === 'version_conflict',
      },
    };
  }
}

export interface UseFamilyLayoutPersistenceOptions {
  projectId: string;
  canEdit: boolean;
  /** 关闭时不拉取家族版式配置（用于外部受控模式）。默认 true。 */
  enabled?: boolean;
  conflictMessage?: string;
  adapter?: Partial<FamilyLayoutPersistenceAdapter>;
}

/**
 * 家族版式配置持久化会话深模块：
 * 将乐观锁版本追踪、项目切换隔离的草稿与错误状态、防抖自动保存与三路缓存失效收口在单一接口之后，
 * 由谱书内联版式面板、家族生成设置与家族预设体例三处共享。
 */
export function useFamilyLayoutPersistence({
  projectId,
  canEdit,
  enabled = true,
  conflictMessage = DEFAULT_FAMILY_LAYOUT_CONFLICT_MESSAGE,
  adapter,
}: UseFamilyLayoutPersistenceOptions) {
  const queryClient = useQueryClient();
  const layoutQuery = useFamilyLayoutConfigQuery(enabled ? projectId : null);
  const layoutRecord = layoutQuery.data;

  const [saveErrorState, setSaveErrorState] = useState<{
    projectId: string;
    message: string;
    canRefresh: boolean;
  } | null>(null);
  const [draftState, setDraftState] = useState<{
    projectId: string;
    layout: FamilyLayoutConfigInput;
  } | null>(null);

  const layoutVersionRef = useRef<number>(layoutRecord?.version ?? 1);
  useEffect(() => {
    if (layoutRecord?.version !== undefined) {
      layoutVersionRef.current = layoutRecord.version;
    }
  }, [layoutRecord?.version]);

  const serverLayout = useMemo<FamilyLayoutConfigInput>(
    () =>
      layoutRecord?.layoutConfig
        ? extractFamilyLayoutConfig(layoutRecord.layoutConfig)
        : { ...DEFAULT_FAMILY_LAYOUT },
    [layoutRecord],
  );

  const currentLayout =
    draftState && draftState.projectId === projectId
      ? draftState.layout
      : serverLayout;

  const saveError: FamilyLayoutSaveError | null =
    saveErrorState && saveErrorState.projectId === projectId
      ? {
          message: saveErrorState.message,
          canRefresh: saveErrorState.canRefresh,
        }
      : null;

  const adapterRef = useRef(adapter);
  useEffect(() => {
    adapterRef.current = adapter;
  }, [adapter]);

  const persist = useCallback(
    async (nextLayout: FamilyLayoutConfigInput): Promise<boolean> => {
      if (!canEdit || !layoutRecord) return true;
      setSaveErrorState(null);
      const result = await executeFamilyLayoutPersist({
        projectId,
        version: layoutVersionRef.current,
        nextLayout,
        queryClient,
        conflictMessage,
        adapter: adapterRef.current,
      });
      if (result.ok) {
        layoutVersionRef.current = result.updated.version;
        setDraftState((prev) => (prev?.projectId === projectId ? null : prev));
        return true;
      }
      setSaveErrorState({
        projectId,
        message: result.error.message,
        canRefresh: result.error.canRefresh,
      });
      return false;
    },
    [canEdit, conflictMessage, layoutRecord, projectId, queryClient],
  );

  const autoSave = useAutoSaveQueue(persist);
  const scheduleAutoSave = autoSave.schedule;
  const cancelAutoSave = autoSave.cancel;

  const scheduleSave = useCallback(
    (
      nextLayout: FamilyLayoutConfigInput,
      delayMs = 0,
      options?: { updateDraft?: boolean },
    ) => {
      if (options?.updateDraft !== false) {
        setDraftState({ projectId, layout: nextLayout });
      }
      scheduleAutoSave(nextLayout, delayMs);
    },
    [projectId, scheduleAutoSave],
  );

  const refresh = useCallback(
    (onAfterReset?: () => void) => {
      cancelAutoSave();
      setDraftState(null);
      setSaveErrorState(null);
      onAfterReset?.();
      void layoutQuery.refetch();
    },
    [cancelAutoSave, layoutQuery],
  );

  return {
    layoutQuery,
    layoutRecord,
    isReady: Boolean(layoutRecord),
    serverLayout,
    currentLayout,
    saveError,
    persist,
    autoSaveStatus: autoSave.status,
    scheduleSave,
    cancelPendingSave: cancelAutoSave,
    refresh,
  };
}
