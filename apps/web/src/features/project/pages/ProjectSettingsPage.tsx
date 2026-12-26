import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { resolveProjectCapabilities } from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import { WorkspaceFrame } from '@/components/layout/workspace-frame';
import { cn } from '@/lib/utils';
import ConfirmDialog from '../../dashboard/components/ConfirmDialog';
import PageError from '../../dashboard/components/PageError';
import PageSkeleton from '../../dashboard/components/PageSkeleton';
import { useProjectId } from '../../../hooks/useProjectId';
import { deleteProject } from '../../dashboard/api';
import {
  invalidateVisibleProjects,
  useProjectQuery,
} from '../../dashboard/queries';
import { errorMessage } from '../../../lib/api';
import { ProjectAnnouncementsSection } from '../components/ProjectAnnouncementsSection';
import { ProjectMembersDirectorySection } from '../components/ProjectMembersDirectorySection';
import { ProjectRequestsWorkbenchSection } from '../components/ProjectRequestsWorkbenchSection';
import { ProjectStatsSection } from '../components/ProjectStatsSection';
import CensusWorkspacePage from '@/features/census/pages/CensusWorkspacePage';
import { FamilyInfoSettingsSection } from '../components/FamilyInfoSettingsSection';
import { FamilyLayoutSettingsSection } from '../components/FamilyLayoutSettingsSection';
import { FamilyPresetStyleSection } from '../components/FamilyPresetStyleSection';
import {
  DEFAULT_GENERATION_FOCUS,
  isWideFamilyManagementSection,
  parseFamilyManagementSearch,
  resolveVisibleFamilyManagementSection,
  type FamilyManagementSection,
  type RequestsWorkbenchTab,
} from '../familyManagementSection';

const SECTION_META: Record<
  FamilyManagementSection,
  { title: string; subtitle?: string }
> = {
  info: {
    title: '家族信息',
  },
  style: {
    title: '体例设置',
  },
  settings: {
    title: '生成设置',
  },
  members: {
    title: '家族成员',
    subtitle: '查看全体已入族账号、角色与世系本人绑定状态。',
  },
  requests: {
    title: '申请管理',
    subtitle: '统一处理入族待审批、发起邀请与邀请策略、以及族人身份绑定。',
  },
  census: {
    title: '采丁管理',
    subtitle: '面向族人微信扫码登记家庭成员信息，发起采丁任务并审核申报一键入谱。',
  },
  announcements: {
    title: '家族公告',
    subtitle: '发布与置顶家族重要通知，同步推送至小程序家族页。',
  },
  stats: {
    title: '数据统计',
    subtitle: '全家族收录族人规模、支系世代分布与资料完整度一览。',
  },
  danger: {
    title: '删除家族',
    subtitle: '永久删除当前家族及其全部世系、谱文与谱书数据。',
  },
};

const ProjectSettingsPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const activeProjectId = useProjectId();

  const rawSearch = useLocation({
    select: (location) =>
      (location.search as Record<string, unknown> | undefined) ?? {},
  });

  const projectQuery = useProjectQuery(activeProjectId);
  const activeProject = projectQuery.data;
  const expectedVersion = activeProject?.version;

  const access = useMemo(
    () => resolveProjectCapabilities(activeProject?.myRole),
    [activeProject?.myRole],
  );
  const {
    canAccessSettings,
    canEditFamilyInfo: canEdit,
    canDeleteProject: canDelete,
    canManageMembers,
    settingsReadonlyReason,
  } = access;
  const readonlyReason =
    settingsReadonlyReason ??
    (!canEdit ? '仅家族所有者与管理者可修改家族信息与版式，当前为只读模式' : null);
  const redirectedRef = useRef(false);

  const parsedSearch = useMemo(
    () => parseFamilyManagementSearch(rawSearch),
    [rawSearch],
  );
  const activeSection = resolveVisibleFamilyManagementSection(
    parsedSearch.section ?? 'info',
    canDelete,
  );
  const activeRequestsTab: RequestsWorkbenchTab = parsedSearch.tab ?? 'pending';

  useEffect(() => {
    if (projectQuery.isPending || !activeProject || canAccessSettings) {
      redirectedRef.current = false;
      return;
    }
    if (redirectedRef.current) return;
    redirectedRef.current = true;
    toast.info('当前角色仅有查看权限，无法访问家族管理');
    void navigate({
      to: '/projects/$projectId/lineage',
      params: { projectId: activeProjectId },
      replace: true,
    });
  }, [
    projectQuery.isPending,
    activeProject,
    canAccessSettings,
    navigate,
    activeProjectId,
  ]);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleRequestsTabChange = (tab: RequestsWorkbenchTab) => {
    void navigate({
      to: '/projects/$projectId/settings',
      params: { projectId: activeProjectId },
      search:
        tab === 'pending'
          ? { section: 'requests' }
          : { section: 'requests', tab },
      replace: true,
    });
  };

  const handleDelete = async () => {
    if (!activeProjectId || !canDelete) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteProject(activeProjectId);
      await invalidateVisibleProjects(queryClient);
      setConfirmDelete(false);
      toast.success('已删除家族项目');
      await navigate({ to: '/projects' });
    } catch (err) {
      setConfirmDelete(false);
      setDeleteError(errorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const containerWidthClass =
    activeSection === 'settings' || activeSection === 'style'
      ? 'max-w-none'
      : isWideFamilyManagementSection(activeSection)
        ? 'max-w-5xl'
        : 'max-w-3xl';

  if (projectQuery.isPending) {
    return (
      <div className="flex-1 h-full overflow-y-auto bg-background">
        <div className={cn('mx-auto px-6 py-8 md:px-10', containerWidthClass)}>
          <PageSkeleton variant="form" />
        </div>
      </div>
    );
  }

  if (projectQuery.error || !activeProject) {
    return (
      <div className="flex-1 h-full overflow-y-auto bg-background">
        <div className={cn('mx-auto px-6 py-8 md:px-10', containerWidthClass)}>
          <PageError onRetry={() => void projectQuery.refetch()} />
        </div>
      </div>
    );
  }

  if (!canAccessSettings) {
    return null;
  }

  const meta = SECTION_META[activeSection];

  const isUnifiedWorkbench =
    activeSection === 'settings' || activeSection === 'style';

  return (
    <WorkspaceFrame
      scrollable={!isUnifiedWorkbench}
      breadcrumbs={[
        {
          label: activeProject.name,
          to: '/projects/$projectId',
          params: { projectId: activeProjectId },
        },
        { label: '家族设置' },
        { label: meta.title },
      ]}
      contentClassName={
        isUnifiedWorkbench ? 'overflow-y-auto lg:overflow-hidden' : undefined
      }
    >
      <div
        className={cn(
          'mx-auto',
          isUnifiedWorkbench
            ? 'h-full flex flex-col p-0'
            : 'px-6 py-8 md:px-10',
          containerWidthClass,
        )}
      >
        {/* 统一页头：家族与版式工作台隐藏顶部标题以释放空间，其余分区保留页头 */}
        {!isUnifiedWorkbench && (
          <header className="mb-7 border-b border-border pb-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-lg font-semibold tracking-tight text-foreground">
                {meta.title}
              </h1>
              <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                {activeProject.name}
              </span>
            </div>
            {meta.subtitle && (
              <p className="mt-1.5 text-xs text-muted-foreground">
                {meta.subtitle}
              </p>
            )}
          </header>
        )}

        {/* 分区 1：家族信息（基本信息 + 管理员 + 参与者） */}
        {activeSection === 'info' && (
          <FamilyInfoSettingsSection
            project={activeProject}
            canEdit={canEdit}
            canManageMembers={canManageMembers}
            readonlyReason={readonlyReason}
            onRefreshProject={() => void projectQuery.refetch()}
          />
        )}

        {/* 分区 2：体例设置工作台（5 套标准体例各自个性参数 + 样式范例） */}
        {activeSection === 'style' && (
          <FamilyPresetStyleSection
            project={activeProject}
            canEdit={canEdit}
            readonlyReason={readonlyReason}
            selectedPresetId={parsedSearch.preset}
            onRefreshProject={() => void projectQuery.refetch()}
          />
        )}

        {/* 分区 3：生成设置工作台（共性设置 + 实时双页预览） */}
        {activeSection === 'settings' && (
          <FamilyLayoutSettingsSection
            project={activeProject}
            canEdit={canEdit}
            readonlyReason={readonlyReason}
            activeFocus={parsedSearch.focus ?? DEFAULT_GENERATION_FOCUS}
            onRefreshProject={() => void projectQuery.refetch()}
          />
        )}

        {/* 分区 2：家族成员 */}
        {activeSection === 'members' && (
          <ProjectMembersDirectorySection projectId={activeProjectId} />
        )}

        {/* 分区 3：申请管理（待审批 + 邀请入族 + 已绑定认领） */}
        {activeSection === 'requests' && (
          <ProjectRequestsWorkbenchSection
            projectId={activeProjectId}
            projectName={activeProject.name}
            projectVersion={expectedVersion ?? 1}
            memberInvitePolicy={activeProject.memberInvitePolicy ?? 'invite_only'}
            canManageMembers={canManageMembers}
            activeTab={activeRequestsTab}
            onTabChange={handleRequestsTabChange}
          />
        )}

        {/* 分区 4：采丁管理（ADR-0180 归口至家族管理） */}
        {activeSection === 'census' && <CensusWorkspacePage embedded />}

        {/* 分区 5：家族公告（owner & editor 均可管理，ADR-0143 §4） */}
        {activeSection === 'announcements' && (
          <ProjectAnnouncementsSection projectId={activeProjectId} />
        )}

        {/* 分区 6：数据统计 */}
        {activeSection === 'stats' && (
          <ProjectStatsSection projectId={activeProjectId} />
        )}

        {/* 分区 7：删除家族（仅族长可见） */}
        {activeSection === 'danger' && canDelete && (
          <section className="space-y-5">
            {deleteError && (
              <p
                role="alert"
                className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
              >
                {deleteError}
              </p>
            )}

            <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-5">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
                <div className="min-w-0 space-y-2">
                  <h2 className="text-sm font-semibold text-foreground">
                    永久删除「{activeProject.name}」
                  </h2>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    删除后将永久移除该家族项目及其下全部数据，且无法恢复：
                  </p>
                  <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                    <li>全部世系结构、族人档案、亲属关系与照片媒体</li>
                    <li>全部谱文篇章、谱书编排与历史版本</li>
                    <li>全部协作成员权限、待处理邀请与族人绑定记录</li>
                  </ul>
                  <div className="pt-3">
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={deleting}
                      onClick={() => {
                        setDeleteError(null);
                        setConfirmDelete(true);
                      }}
                      className="gap-1.5"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      删除家族
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        <ConfirmDialog
          open={confirmDelete}
          title="删除家族"
          description={`此操作将永久移除该家族项目及其下全部世系、谱文与谱书且不可撤销，请输入家族名称「${activeProject.name}」确认。`}
          confirmLabel="确认删除"
          danger
          pending={deleting}
          confirmTextMatch={activeProject.name}
          confirmInputLabel="请输入家族名称以确认删除"
          confirmInputPlaceholder="请输入家族名称"
          onConfirm={() => void handleDelete()}
          onCancel={() => setConfirmDelete(false)}
        />
      </div>
    </WorkspaceFrame>
  );
};

export default ProjectSettingsPage;
