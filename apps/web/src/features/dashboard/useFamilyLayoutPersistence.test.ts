import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { DEFAULT_FAMILY_LAYOUT } from '@yunpu/shared';
import { ApiError } from '../../lib/api';
import { dashboardKeys } from './queries';
import {
  DEFAULT_FAMILY_LAYOUT_CONFLICT_MESSAGE,
  DEFAULT_FAMILY_LAYOUT_PERSISTENCE_ADAPTER,
  executeFamilyLayoutPersist,
} from './useFamilyLayoutPersistence';

describe('useFamilyLayoutPersistence / executeFamilyLayoutPersist', () => {
  it('persists layout with optimistic version, updates query cache, and triggers invalidation', async () => {
    const queryClient = new QueryClient();
    const updatedRecord = {
      projectId: 'proj-1',
      version: 4,
      layoutConfig: { ...DEFAULT_FAMILY_LAYOUT, paperSize: 'd16_210x285' as const },
      updatedAt: '2027-01-01T00:00:00.000Z',
    };
    const updateLayout = vi.fn().mockResolvedValue(updatedRecord);
    const invalidateAfterSave = vi.fn().mockResolvedValue(undefined);

    const result = await executeFamilyLayoutPersist({
      projectId: 'proj-1',
      version: 3,
      nextLayout: updatedRecord.layoutConfig,
      queryClient,
      adapter: { updateLayout, invalidateAfterSave },
    });

    expect(result).toEqual({ ok: true, updated: updatedRecord });
    expect(updateLayout).toHaveBeenCalledWith('proj-1', {
      version: 3,
      layoutConfig: updatedRecord.layoutConfig,
    });
    expect(
      queryClient.getQueryData(dashboardKeys.familyLayoutConfig('proj-1')),
    ).toEqual(updatedRecord);
    expect(invalidateAfterSave).toHaveBeenCalledWith(queryClient, 'proj-1');
  });

  it('classifies version_conflict errors with canRefresh=true and unified default message', async () => {
    const queryClient = new QueryClient();
    const updateLayout = vi
      .fn()
      .mockRejectedValue(new ApiError('stale version', 'VERSION_CONFLICT', 409));
    const invalidateAfterSave = vi.fn();

    const result = await executeFamilyLayoutPersist({
      projectId: 'proj-1',
      version: 3,
      nextLayout: { ...DEFAULT_FAMILY_LAYOUT },
      queryClient,
      adapter: { updateLayout, invalidateAfterSave },
    });

    expect(result).toEqual({
      ok: false,
      error: {
        message: DEFAULT_FAMILY_LAYOUT_CONFLICT_MESSAGE,
        canRefresh: true,
      },
    });
    expect(invalidateAfterSave).not.toHaveBeenCalled();
  });

  it('classifies non-conflict errors with canRefresh=false and surfaces error message', async () => {
    const queryClient = new QueryClient();
    const updateLayout = vi
      .fn()
      .mockRejectedValue(new ApiError('服务暂时不可用', 'internal_error', 500));

    const result = await executeFamilyLayoutPersist({
      projectId: 'proj-1',
      version: 3,
      nextLayout: { ...DEFAULT_FAMILY_LAYOUT },
      queryClient,
      adapter: { updateLayout, invalidateAfterSave: vi.fn() },
    });

    expect(result).toEqual({
      ok: false,
      error: {
        message: '服务暂时不可用',
        canRefresh: false,
      },
    });
  });

  it('default invalidation adapter invalidates books list, visible projects, and project detail', async () => {
    const queryClient = new QueryClient();
    const invalidateSpy = vi
      .spyOn(queryClient, 'invalidateQueries')
      .mockResolvedValue(undefined);

    await DEFAULT_FAMILY_LAYOUT_PERSISTENCE_ADAPTER.invalidateAfterSave(
      queryClient,
      'proj-42',
    );

    expect(invalidateSpy).toHaveBeenCalledTimes(4);
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: dashboardKeys.project('proj-42'),
    });
  });
});
