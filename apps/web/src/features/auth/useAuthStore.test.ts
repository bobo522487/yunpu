import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import * as authApi from './api';
import { useAuthStore } from './useAuthStore';

describe('ADR-0078: useAuthStore（无组织、无 onboarding 极简会话状态）', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useWorkspaceStore.setState({ activeProjectId: '', zibeiByProject: {} });
    useAuthStore.setState({
      status: 'loading',
      user: null,
      error: null,
      bootstrapped: false,
    });
  });

  it('refreshSession 成功加载已登录用户', async () => {
    vi.spyOn(authApi, 'fetchSession').mockResolvedValue({
      user: { id: 'u1', email: 'u1@example.com', name: '张三' },
    });

    await useAuthStore.getState().refreshSession();
    const state = useAuthStore.getState();
    expect(state.status).toBe('authenticated');
    expect(state.user?.id).toBe('u1');
  });

  it('refreshSession 返回 null 用户时切回 anonymous', async () => {
    vi.spyOn(authApi, 'fetchSession').mockResolvedValue({ user: null });

    await useAuthStore.getState().refreshSession();
    expect(useAuthStore.getState().status).toBe('anonymous');
    expect(useAuthStore.getState().user).toBeNull();
  });

  it('signIn 成功后更新用户并清空错误', async () => {
    vi.spyOn(authApi, 'signInRequest').mockResolvedValue({
      user: { id: 'u2', email: 'u2@example.com', name: '李四' },
    });

    await useAuthStore.getState().signIn('u2@example.com', 'pass1234');
    expect(useAuthStore.getState().status).toBe('authenticated');
    expect(useAuthStore.getState().user?.name).toBe('李四');
  });

  it('signOut 与 markUnauthorized 会同步清空当前家族工作区会话', async () => {
    vi.spyOn(authApi, 'signOutRequest').mockResolvedValue({ signedOut: true });
    useWorkspaceStore.setState({ activeProjectId: 'proj-1' });
    useAuthStore.setState({
      status: 'authenticated',
      user: { id: 'u1', email: 'u1@example.com', name: '张三' },
      error: null,
    });

    await useAuthStore.getState().signOut();
    expect(useAuthStore.getState().status).toBe('anonymous');
    expect(useWorkspaceStore.getState().activeProjectId).toBe('');

    useWorkspaceStore.setState({ activeProjectId: 'proj-2' });
    useAuthStore.setState({
      status: 'authenticated',
      user: { id: 'u1', email: 'u1@example.com', name: '张三' },
      error: null,
    });
    useAuthStore.getState().markUnauthorized();
    expect(useAuthStore.getState().status).toBe('anonymous');
    expect(useWorkspaceStore.getState().activeProjectId).toBe('');
  });
});
