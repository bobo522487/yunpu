import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';
import type { OrgDetail } from '../api';
import { ApiError } from '../../../lib/api';
import WorkspaceSettingsPage from './WorkspaceSettingsPage';

const mockNavigate = vi.fn();
const mockRenameOrganization = vi.fn();
const mockArchiveOrganization = vi.fn();
const mockLeaveOrganization = vi.fn();
const mockToastSuccess = vi.fn();

let mockOrgDetail: OrgDetail | null = null;
let mockOrgPending = false;
let mockOrgError: unknown = null;

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-router')>();
  return { ...actual, useNavigate: () => mockNavigate };
});

vi.mock('sonner', () => ({
  toast: {
    success: (...args: unknown[]) => mockToastSuccess(...args),
    error: vi.fn(),
  },
}));

vi.mock('../queries', () => ({
  useCurrentOrganizationId: () => 'org-1',
  useOrganizationQuery: () => ({
    data: mockOrgDetail,
    isPending: mockOrgPending,
    error: mockOrgError,
    refetch: vi.fn(),
  }),
  useOrganizationProjectActions: () => ({
    renameOrganization: mockRenameOrganization,
    archiveOrganization: mockArchiveOrganization,
    leaveOrganization: mockLeaveOrganization,
  }),
}));

function makeOrg(overrides: Partial<OrgDetail> = {}): OrgDetail {
  return {
    id: 'org-1',
    name: '义门组织',
    status: 'active',
    ownerUserId: 'user-1',
    myRole: 'editor',
    isOwner: false,
    memberCount: 5,
    pendingInviteCount: 0,
    projectCount: 2,
    ...overrides,
  };
}

async function confirmLeave(screen: Awaited<ReturnType<typeof render>>) {
  await userEvent.click(
    screen.getByRole('button', { name: /^退出组织$/ }),
  );
  await userEvent.click(
    screen.getByRole('button', { name: /^确认退出$/ }),
  );
}

describe('WorkspaceSettingsPage 组织设置与退出组织闭环', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockOrgDetail = makeOrg();
    mockOrgPending = false;
    mockOrgError = null;
    mockLeaveOrganization.mockResolvedValue({
      nextOrganization: { id: 'org-2', name: '组织乙', role: 'editor', isOwner: false },
    });
  });

  it('页头提供与成员页一致的成员管理入口', async () => {
    const screen = await render(<WorkspaceSettingsPage />);

    await expect
      .element(screen.getByRole('button', { name: /成员管理/ }))
      .toBeInTheDocument();
  });

  it('Owner 看不到退出按钮，只看到所有权转移说明与 /members 入口', async () => {
    mockOrgDetail = makeOrg({ myRole: 'admin', isOwner: true });

    const screen = await render(<WorkspaceSettingsPage />);

    await expect
      .element(screen.getByRole('button', { name: /^退出组织$/ }))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByRole('button', { name: /成员管理/ }))
      .toBeInTheDocument();
    await expect
      .element(screen.getByText(/退出组织前请先将所有权转移给其他成员/))
      .toBeInTheDocument();
    expect(mockLeaveOrganization).not.toHaveBeenCalled();
  });

  it('非 Owner 退出成功且存在下一组织时切到 /projects 并提示成功', async () => {
    const screen = await render(<WorkspaceSettingsPage />);

    await confirmLeave(screen);

    await vi.waitFor(() =>
      expect(mockLeaveOrganization).toHaveBeenCalledWith('org-1'),
    );
    expect(mockNavigate).toHaveBeenCalledWith({ to: '/projects', replace: true });
    expect(mockToastSuccess).toHaveBeenCalledWith('已退出组织');
  });

  it('非 Owner 退出成功且无组织时清状态后切到 /onboarding', async () => {
    mockLeaveOrganization.mockResolvedValue({ nextOrganization: null });
    const screen = await render(<WorkspaceSettingsPage />);

    await confirmLeave(screen);

    await vi.waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith({
        to: '/onboarding',
        replace: true,
      }),
    );
    expect(mockToastSuccess).toHaveBeenCalledWith('已退出组织');
  });

  it('退出失败（409 所有者约束）留在当前页并在危险区显示 role="alert"，不跳转', async () => {
    mockLeaveOrganization.mockRejectedValue(
      new ApiError('请先转移所有权再退出组织', 'CONFLICT', 409),
    );
    const screen = await render(<WorkspaceSettingsPage />);

    await confirmLeave(screen);

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent('请先转移所有权再退出组织');
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockToastSuccess).not.toHaveBeenCalled();
  });

  it('非管理员组织名输入禁用，且没有保存按钮，顶部只读说明为 role="status"', async () => {
    mockOrgDetail = makeOrg({ myRole: 'viewer', isOwner: false });

    const screen = await render(<WorkspaceSettingsPage />);

    const input = screen.getByRole('textbox', { name: '组织名称' });
    await expect.element(input).toBeDisabled();
    await expect
      .element(screen.getByRole('button', { name: /^保存/ }))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('只有管理员可以修改组织名称。');
  });

  it('不再渲染账号设置分区与改密表单', async () => {
    const screen = await render(<WorkspaceSettingsPage />);

    await expect
      .element(screen.getByText(/账号设置/))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByText(/修改密码/))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByRole('textbox', { name: /显示名/ }))
      .not.toBeInTheDocument();
  });

  it('归档组织仅只读，不显示保存/归档/退出按钮并提示只读', async () => {
    mockOrgDetail = makeOrg({ status: 'archived', myRole: 'admin', isOwner: false });

    const screen = await render(<WorkspaceSettingsPage />);

    await expect
      .element(screen.getByText(/该组织已归档，仅支持只读查看/).first())
      .toBeInTheDocument();
    await expect
      .element(screen.getByRole('button', { name: /归档组织/ }))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByRole('button', { name: /^退出组织$/ }))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByRole('textbox', { name: '组织名称' }))
      .toBeDisabled();
  });
});
