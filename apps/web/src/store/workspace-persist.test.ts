import assert from 'node:assert/strict';
import { test } from 'vitest';
import { migrateWorkspaceState, useWorkspaceStore } from './useWorkspaceStore.ts';

test('v1 里的种子项目、旧工作区、activeProjectId 与旧本地字辈草稿全部清理', () => {
  const next = migrateWorkspaceState(
    {
      projects: [
        {
          id: 'proj-chen-yimen',
          workspaceId: 'ws-personal',
          projectState: '0',
          defaultTableId: 'clan_members',
          updatedAt: '刚刚',
        },
      ],
      activeProjectId: 'proj-chen-yimen',
      workspaces: [{ id: 'ws-personal', name: '个人空间' }],
      zibeiByProject: { 'proj-1': ['仁'] },
    },
    1,
  ) as Record<string, unknown>;

  assert.equal('projects' in next, false);
  assert.equal('workspaces' in next, false);
  assert.equal('activeWorkspaceId' in next, false);
  assert.equal('zibeiByProject' in next, false);
  assert.equal(next.activeProjectId, '');
});

test('v4 升级至 v5 剥离历史服务端镜像字段与旧本地字辈缓存并保留 activeProjectId', () => {
  const next = migrateWorkspaceState(
    {
      projects: [{ id: 'p-1', name: '旧镜像' }],
      workspaces: [{ id: 'org-1', name: '旧组织' }],
      activeWorkspaceId: 'org-1',
      activeProjectId: 'p-1',
      zibeiByProject: { 'p-1': ['仁', '义'] },
    },
    4,
  ) as Record<string, unknown>;

  assert.equal('projects' in next, false);
  assert.equal('workspaces' in next, false);
  assert.equal('activeWorkspaceId' in next, false);
  assert.equal('zibeiByProject' in next, false);
  assert.equal(next.activeProjectId, 'p-1');
});

test('useWorkspaceStore 仅保留本地界面状态，不持有服务端实体镜像或本地字辈草稿', () => {
  const state = useWorkspaceStore.getState() as unknown as Record<string, unknown>;
  assert.equal('workspaces' in state, false);
  assert.equal('projects' in state, false);
  assert.equal('notifications' in state, false);
  assert.equal('searchQuery' in state, false);
  assert.equal('zibeiByProject' in state, false);
  assert.equal('hydrateFromApi' in state, false);
  assert.equal('syncProject' in state, false);
  assert.equal('syncWorkspaceProjects' in state, false);
});
