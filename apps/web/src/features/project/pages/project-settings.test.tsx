import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { ApiError } from '@/lib/api';
import ProjectSettingsPage from './ProjectSettingsPage';

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  updateProject: vi.fn(),
  deleteProject: vi.fn(),
  refetch: vi.fn(),
  toastSuccess: vi.fn(),
  toastInfo: vi.fn(),
  section: undefined as string | undefined,
  myRole: 'owner' as 'owner' | 'editor' | 'viewer',
  projectQuery: {} as {
    data?: Record<string, unknown>;
    isPending: boolean;
    error: unknown;
    refetch: () => void;
  },
}));

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-router')>();
  const { createElement } = await import('react');
  return {
    ...actual,
    Link: ({
      to,
      children,
      className,
    }: {
      to?: string;
      children?: React.ReactNode;
      className?: string;
    }) => createElement('a', { href: typeof to === 'string' ? to : '#', className }, children),
    useNavigate: () => mocks.navigate,
    useLocation: ({
      select,
    }: {
      select?: (loc: {
        pathname: string;
        search: Record<string, unknown>;
      }) => unknown;
    } = {}) => {
      const loc = {
        pathname: '/projects/p1/settings',
        search: mocks.section ? { section: mocks.section } : {},
      };
      return select ? select(loc) : loc;
    },
  };
});

vi.mock('../../../hooks/useProjectId', () => ({
  useProjectId: () => 'p1',
}));

vi.mock('../../dashboard/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../dashboard/api')>();
  return {
    ...actual,
    updateProject: (...args: unknown[]) => mocks.updateProject(...args),
    deleteProject: (...args: unknown[]) => mocks.deleteProject(...args),
  };
});

vi.mock('../../dashboard/queries', () => ({
  dashboardKeys: {
    project: (id: string) => ['dashboard', 'project', id],
    projectMembers: (id: string) => ['dashboard', 'project', id, 'members'],
    projectInvites: (id: string) => ['dashboard', 'project', id, 'invites'],
    projectJoinRequests: (id: string) => [
      'dashboard',
      'project',
      id,
      'joinRequests',
    ],
  },
  invalidateVisibleProjects: vi.fn().mockResolvedValue(undefined),
  useProjectQuery: () => mocks.projectQuery,
  useProjectMembersQuery: () => ({
    data: { items: [] },
    isPending: false,
  }),
  useProjectInvitesQuery: () => ({
    data: { items: [] },
    isPending: false,
  }),
  useProjectJoinRequestsQuery: () => ({
    data: { items: [] },
    isPending: false,
  }),
}));

vi.mock('sonner', () => ({
  toast: {
    success: mocks.toastSuccess,
    info: mocks.toastInfo,
    error: vi.fn(),
  },
}));

const baseProject = {
  id: 'p1',
  name: '清河张氏',
  status: 'planning',
  surname: '张',
  ancestor: '张公',
  junwang: '清河郡',
  hallName: '百忍堂',
  originText: '河北清河',
  description: '清河张氏家族档案',
  projectLevel: 1,
  iconKey: null,
  version: 3,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

let queryClient: QueryClient;

function renderPage() {
  return render(
    <QueryClientProvider client={queryClient}>
      <ProjectSettingsPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  mocks.navigate.mockReset();
  mocks.updateProject.mockReset();
  mocks.deleteProject.mockReset();
  mocks.refetch.mockReset();
  mocks.toastSuccess.mockReset();
  mocks.toastInfo.mockReset();
  mocks.section = undefined;
  mocks.myRole = 'owner';
  mocks.projectQuery = {
    data: { ...baseProject, myRole: mocks.myRole },
    isPending: false,
    error: null,
    refetch: mocks.refetch,
  };
});

describe('ProjectSettingsPage 家族管理分区与权限门控', () => {
  it('viewer 访问家族管理时自动跳转回世系并提示', async () => {
    mocks.myRole = 'viewer';
    mocks.projectQuery.data = { ...baseProject, myRole: 'viewer' };
    await renderPage();

    await vi.waitFor(() => {
      expect(mocks.navigate).toHaveBeenCalledWith({
        to: '/projects/$projectId/lineage',
        params: { projectId: 'p1' },
        replace: true,
      });
    });
    expect(mocks.toastInfo).toHaveBeenCalledWith(
      '当前角色仅有查看权限，无法访问家族管理',
    );
  });

  it('默认展示「家族信息」分区，editor 可编辑保存但不能进入删除分区', async () => {
    mocks.myRole = 'editor';
    mocks.projectQuery.data = { ...baseProject, myRole: 'editor' };
    mocks.updateProject.mockResolvedValueOnce({
      ...baseProject,
      name: '清河张氏新版',
      version: 4,
      myRole: 'editor',
    });
    await renderPage();

    await expect
      .element(page.getByRole('heading', { name: '家族信息' }))
      .toBeInTheDocument();
    await expect.element(page.getByPlaceholder('如：清河张氏')).toBeEnabled();
    const save = page.getByRole('button', { name: '保存更改' });
    await expect.element(save).toBeDisabled();
    await expect
      .element(page.getByRole('button', { name: '删除家族' }))
      .not.toBeInTheDocument();

    await userEvent.fill(page.getByPlaceholder('如：清河张氏'), '清河张氏新版');
    await expect.element(save).toBeEnabled();
    await userEvent.click(save);
    await vi.waitFor(() => {
      expect(mocks.updateProject).toHaveBeenCalledWith(
        'p1',
        expect.objectContaining({ name: '清河张氏新版' }),
      );
    });
    expect(mocks.toastSuccess).toHaveBeenCalledWith('已保存更改');
  });

  it('editor 直接访问 section=danger 时自动回落到家族信息', async () => {
    mocks.myRole = 'editor';
    mocks.section = 'danger';
    mocks.projectQuery.data = { ...baseProject, myRole: 'editor' };
    await renderPage();

    await expect
      .element(page.getByRole('heading', { name: '家族信息' }))
      .toBeInTheDocument();
    await expect
      .element(page.getByRole('button', { name: '删除家族' }))
      .not.toBeInTheDocument();
  });

  it('支持切换至协作管理与族人管理分区', async () => {
    mocks.section = 'collaborators';
    await renderPage();
    await expect
      .element(page.getByRole('heading', { name: '协作管理' }))
      .toBeInTheDocument();
    await expect
      .element(page.getByRole('button', { name: '邀请成员' }))
      .toBeInTheDocument();

    mocks.section = 'clan-requests';
    await renderPage();
    await expect
      .element(page.getByRole('heading', { name: '族人申请' }))
      .toBeInTheDocument();

    mocks.section = 'clan-bindings';
    await renderPage();
    await expect
      .element(page.getByRole('heading', { name: '族人绑定' }))
      .toBeInTheDocument();
  });

  it('加载中不闪现空表单，渲染 form 骨架', async () => {
    mocks.projectQuery = {
      data: undefined,
      isPending: true,
      error: null,
      refetch: mocks.refetch,
    };
    await renderPage();

    await expect.element(page.getByLabelText('加载中')).toBeInTheDocument();
    await expect
      .element(page.getByPlaceholder('如：清河张氏'))
      .not.toBeInTheDocument();
  });

  it('加载失败展示 PageError 且可重试', async () => {
    mocks.projectQuery = {
      data: undefined,
      isPending: false,
      error: new Error('boom'),
      refetch: mocks.refetch,
    };
    await renderPage();

    await expect
      .element(page.getByText('加载失败，请稍后重试'))
      .toBeInTheDocument();
    await userEvent.click(page.getByRole('button', { name: '重试' }));
    expect(mocks.refetch).toHaveBeenCalledOnce();
  });

  it('409 VERSION_CONFLICT 展示 role=alert 与刷新按钮，刷新后清空草稿', async () => {
    mocks.updateProject.mockRejectedValueOnce(
      new ApiError('冲突', 'VERSION_CONFLICT', 409),
    );
    await renderPage();

    await userEvent.fill(page.getByPlaceholder('如：清河张氏'), '清河张氏新版');
    await userEvent.click(page.getByRole('button', { name: '保存更改' }));

    await expect
      .element(page.getByText('项目已被他人修改，请刷新后重试'))
      .toBeInTheDocument();
    const refresh = page.getByRole('button', { name: '刷新最新数据' });
    await expect.element(refresh).toBeInTheDocument();
    await userEvent.click(refresh);
    expect(mocks.refetch).toHaveBeenCalledOnce();
    await expect
      .element(page.getByPlaceholder('如：清河张氏'))
      .toHaveValue('清河张氏');
  });

  it('owner 进入删除家族分区：名称不匹配时禁用确认，匹配后触发 deleteProject 并跳回列表', async () => {
    mocks.section = 'danger';
    mocks.deleteProject.mockResolvedValueOnce(undefined);
    await renderPage();

    await expect
      .element(page.getByRole('heading', { name: '删除家族' }))
      .toBeInTheDocument();

    await userEvent.click(page.getByRole('button', { name: '删除家族' }));
    await expect.element(page.getByRole('dialog')).toBeInTheDocument();
    const input = page.getByRole('textbox', {
      name: '请输入家族名称以确认删除',
    });
    const confirm = page.getByRole('button', { name: '确认删除' });
    await expect.element(confirm).toBeDisabled();
    await userEvent.fill(input, '错误家族名');
    await expect.element(confirm).toBeDisabled();
    await userEvent.fill(input, '清河张氏');
    await expect.element(confirm).toBeEnabled();
    await userEvent.click(confirm);

    await vi.waitFor(() => {
      expect(mocks.deleteProject).toHaveBeenCalledWith('p1');
    });
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/projects' });
    expect(mocks.toastSuccess).toHaveBeenCalledWith('已删除家族项目');
  });

  it('删除接口报错时关闭弹窗并在删除家族分区展示 role=alert', async () => {
    mocks.section = 'danger';
    mocks.deleteProject.mockRejectedValueOnce(new Error('无权删除'));
    await renderPage();

    await userEvent.click(page.getByRole('button', { name: '删除家族' }));
    await userEvent.fill(
      page.getByRole('textbox', { name: '请输入家族名称以确认删除' }),
      '清河张氏',
    );
    await userEvent.click(page.getByRole('button', { name: '确认删除' }));

    await expect
      .element(page.getByRole('dialog'))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('无权删除');
    expect(mocks.navigate).not.toHaveBeenCalled();
  });
});
