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
  role: 'viewer' as string | undefined,
  orgStatus: 'active' as string | undefined,
  projectQuery: {} as {
    data?: Record<string, unknown>;
    isPending: boolean;
    error: unknown;
    refetch: () => void;
  },
}));

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-router')>();
  return { ...actual, useNavigate: () => mocks.navigate };
});

vi.mock('../../../hooks/useProjectId', () => ({
  useProjectId: () => 'p1',
}));

vi.mock('../../dashboard/queries', () => ({
  useCurrentOrganizationId: () => 'org1',
  useOrganizationQuery: () => ({
    data: { myRole: mocks.role, status: mocks.orgStatus },
  }),
  useProjectQuery: () => mocks.projectQuery,
  useOrganizationProjectActions: () => ({
    updateProject: mocks.updateProject,
    deleteProject: mocks.deleteProject,
  }),
}));

vi.mock('sonner', () => ({
  toast: { success: mocks.toastSuccess },
}));

const project = {
  id: 'p1',
  organizationId: 'org1',
  name: '清河张氏',
  status: 'planning',
  surname: '张',
  ancestor: '张公',
  hallName: '百忍堂',
  originText: '河北清河',
  description: '清河张氏家族档案',
  colorTheme: 'sky',
  projectLevel: 1,
  iconKey: null,
  version: 3,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function renderPage() {
  return render(<ProjectSettingsPage />);
}

beforeEach(() => {
  mocks.navigate.mockReset();
  mocks.updateProject.mockReset();
  mocks.deleteProject.mockReset();
  mocks.refetch.mockReset();
  mocks.toastSuccess.mockReset();
  mocks.role = 'viewer';
  mocks.orgStatus = 'active';
  mocks.projectQuery = {
    data: { ...project },
    isPending: false,
    error: null,
    refetch: mocks.refetch,
  };
});

describe('ProjectSettingsPage 权限门控与状态守卫', () => {
  it('viewer 可查看档案但只读：无保存按钮、无上传控件、无危险区', async () => {
    await renderPage();

    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('当前角色仅有查看权限，无法编辑家族档案，请联系组织管理员');
    await expect.element(page.getByPlaceholder('如：清河张氏')).toBeDisabled();
    await expect
      .element(page.getByRole('button', { name: '保存更改' }))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole('button', { name: /上传图片|更换图片/ }))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole('button', { name: '删除家族' }))
      .not.toBeInTheDocument();
  });

  it('editor 可编辑保存但看不到危险区，未修改时保存按钮禁用', async () => {
    mocks.role = 'editor';
    await renderPage();

    await expect
      .element(page.getByRole('status'))
      .not.toBeInTheDocument();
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

  it('admin 可见危险区', async () => {
    mocks.role = 'admin';
    await renderPage();

    await expect
      .element(page.getByRole('button', { name: '删除家族' }))
      .toBeInTheDocument();
  });

  it('组织归档时所有人只读且不显示危险区', async () => {
    mocks.role = 'admin';
    mocks.orgStatus = 'archived';
    await renderPage();

    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('组织已归档，家族档案仅支持查看');
    await expect
      .element(page.getByRole('button', { name: '保存更改' }))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole('button', { name: '删除家族' }))
      .not.toBeInTheDocument();
  });

  it('加载中不闪现空表单，渲染 form 骨架', async () => {
    mocks.projectQuery = {
      data: undefined,
      isPending: true,
      error: null,
      refetch: mocks.refetch,
    };
    await renderPage();

    await expect
      .element(page.getByLabelText('加载中'))
      .toBeInTheDocument();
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
    mocks.role = 'admin';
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

  it('名称不匹配时禁用删除确认，匹配后触发 deleteProject 并跳回列表', async () => {
    mocks.role = 'admin';
    mocks.deleteProject.mockResolvedValueOnce(undefined);
    await renderPage();

    await userEvent.click(page.getByRole('button', { name: '删除家族' }));
    await expect.element(page.getByRole('dialog')).toBeInTheDocument();
    await expect
      .element(
        page.getByText(
          '此操作将永久移除该家族项目及其下全部谱系、谱文与谱书且不可撤销，请输入家族名称「清河张氏」确认。',
        ),
      )
      .toBeInTheDocument();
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

  it('删除接口报错时关闭弹窗并在危险区展示 role=alert', async () => {
    mocks.role = 'admin';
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
