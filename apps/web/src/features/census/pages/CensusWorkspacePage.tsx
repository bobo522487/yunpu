import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import {
  CalendarClock,
  ClipboardList,
  Eye,
  GitBranch,
  Lock,
  PauseCircle,
  Pencil,
  Phone,
  PlayCircle,
  Plus,
  QrCode,
  ShieldAlert,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { resolveProjectCapabilities } from '@yunpu/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import PageError from '@/features/dashboard/components/PageError';
import PageSkeleton from '@/features/dashboard/components/PageSkeleton';
import { useProjectQuery } from '@/features/dashboard/queries';
import { useProjectId } from '@/hooks/useProjectId';
import { errorMessage } from '@/lib/api';
import { useLineageDirectoryQuery } from '@/features/lineage/queries';
import {
  type CensusSubmissionStatus,
  type CensusTaskDto,
  type CensusTaskQrDto,
  createCensusTask,
  updateCensusTask,
} from '../api';
import {
  invalidateCensusTasks,
  useCensusSubmissionsQuery,
  useCensusTasksQuery,
} from '../queries';
import {
  formatCensusDate,
  resolveCensusTaskDisplayState,
} from '../poster';
import { CreateCensusTaskModal } from '../components/CreateCensusTaskModal';
import { CensusPosterModal } from '../components/CensusPosterModal';
import { CensusSubmissionReviewDrawer } from '../components/CensusSubmissionReviewDrawer';

const ALL_FILTER = '__all__';

const SUBMISSION_STATUS_LABELS: Record<CensusSubmissionStatus, string> = {
  pending: '待审核',
  approved: '已入谱',
  rejected: '已驳回',
  withdrawn: '已撤回',
};

export interface CensusWorkspacePageProps {
  embedded?: boolean;
}

const CensusWorkspacePage: React.FC<CensusWorkspacePageProps> = ({ embedded = false }) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const projectId = useProjectId();

  const projectQuery = useProjectQuery(projectId);
  const activeProject = projectQuery.data;

  const access = useMemo(
    () => resolveProjectCapabilities(activeProject?.myRole),
    [activeProject?.myRole],
  );
  const canManageCensus = !access.isViewer;
  const redirectedRef = useRef(false);

  useEffect(() => {
    if (projectQuery.isPending || !activeProject || canManageCensus) {
      redirectedRef.current = false;
      return;
    }
    if (redirectedRef.current) return;
    redirectedRef.current = true;
    toast.info('当前角色仅有查看权限，无法访问采丁工作台');
    void navigate({
      to: '/projects/$projectId/lineage',
      params: { projectId },
      replace: true,
    });
  }, [projectQuery.isPending, activeProject, canManageCensus, navigate, projectId]);

  const [activeTab, setActiveTab] = useState<'tasks' | 'submissions'>('tasks');
  const [taskFilter, setTaskFilter] = useState<string>(ALL_FILTER);
  const [statusFilter, setStatusFilter] = useState<
    CensusSubmissionStatus | typeof ALL_FILTER
  >('pending');
  const [reviewSubmissionId, setReviewSubmissionId] = useState<string | null>(
    null,
  );

  const tasksQuery = useCensusTasksQuery(
    projectId,
    Boolean(activeProject) && canManageCensus,
  );

  const submissionsQuery = useCensusSubmissionsQuery(
    projectId,
    {
      taskId: taskFilter === ALL_FILTER ? undefined : taskFilter,
      status: statusFilter === ALL_FILTER ? undefined : statusFilter,
    },
    Boolean(activeProject) && canManageCensus,
  );

  const [createOpen, setCreateOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<CensusTaskDto | null>(null);
  const [posterState, setPosterState] = useState<{
    task: CensusTaskDto;
    initialQr?: CensusTaskQrDto | null;
    passcodePlain?: string | null;
  } | null>(null);
  const [mutatingTaskId, setMutatingTaskId] = useState<string | null>(null);
  const [quickCreating, setQuickCreating] = useState(false);

  const lineageDirQuery = useLineageDirectoryQuery(
    Boolean(activeProject) && canManageCensus ? projectId : '',
  );
  const lineages = useMemo(
    () => lineageDirQuery.data?.lineages ?? [],
    [lineageDirQuery.data],
  );
  const defaultLineage = lineages[0] ?? null;

  const handleOneClickCreate = async () => {
    if (!defaultLineage) {
      void navigate({
        to: '/projects/$projectId/lineage',
        params: { projectId },
      });
      return;
    }
    setQuickCreating(true);
    try {
      const result = await createCensusTask(projectId, {
        lineageId: defaultLineage.id,
        anchorPersonId: null,
        title: `${defaultLineage.name} 采丁收集`,
        expiresAt: null,
        passcode: null,
        fieldConfig: { collectIdCard: false },
      });
      await invalidateCensusTasks(queryClient, projectId);
      toast.success('采丁码已生成，可直接下载海报发微信群');
      setPosterState({
        task: result.task,
        initialQr: result.qr,
        passcodePlain: null,
      });
    } catch (err) {
      toast.error(errorMessage(err) || '一键生成采丁码失败');
    } finally {
      setQuickCreating(false);
    }
  };

  const tasks = useMemo(() => tasksQuery.data ?? [], [tasksQuery.data]);
  const submissions = useMemo(
    () => submissionsQuery.data?.submissions ?? [],
    [submissionsQuery.data],
  );
  const activeCount = useMemo(
    () => tasks.filter((t) => resolveCensusTaskDisplayState(t).accepting).length,
    [tasks],
  );
  const totalPendingSubmissions = useMemo(
    () =>
      submissionsQuery.data?.pendingTotal ??
      tasks.reduce((sum, t) => sum + (t.pendingCount ?? 0), 0),
    [submissionsQuery.data?.pendingTotal, tasks],
  );

  const handleToggleStatus = async (
    task: CensusTaskDto,
    nextStatus: 'active' | 'paused' | 'closed',
  ) => {
    setMutatingTaskId(task.id);
    try {
      await updateCensusTask(projectId, task.id, { status: nextStatus });
      await invalidateCensusTasks(queryClient, projectId);
      const label =
        nextStatus === 'active'
          ? '已恢复收集'
          : nextStatus === 'paused'
            ? '已暂停收集'
            : '已关闭任务';
      toast.success(`「${task.title}」${label}`);
    } catch (err) {
      toast.error(errorMessage(err) || '更新任务状态失败');
    } finally {
      setMutatingTaskId(null);
    }
  };

  if (projectQuery.isPending || (canManageCensus && tasksQuery.isPending)) {
    return <PageSkeleton />;
  }

  if (projectQuery.isError || tasksQuery.isError) {
    return (
      <PageError
        message={
          errorMessage(projectQuery.error ?? tasksQuery.error) ||
          '加载采丁工作台失败'
        }
        onRetry={() => {
          void projectQuery.refetch();
          void tasksQuery.refetch();
        }}
      />
    );
  }

  if (!activeProject || !canManageCensus) {
    return null;
  }

  return (
    <div
      className={
        embedded
          ? 'flex w-full flex-col gap-6'
          : 'mx-auto flex h-full w-full max-w-5xl flex-col gap-6 overflow-y-auto px-6 py-6'
      }
    >
      {embedded ? (
        <div className='flex items-center justify-end'>
          <Button
            type='button'
            onClick={() => {
              setEditingTask(null);
              setCreateOpen(true);
            }}
            className='gap-1.5'
            data-testid='census-create-task-btn'
          >
            <Plus className='h-4 w-4' />
            新建采丁任务
          </Button>
        </div>
      ) : (
        <header className='flex flex-wrap items-start justify-between gap-4'>
          <div className='space-y-1'>
            <h1 className='text-2xl font-semibold tracking-tight text-foreground'>
              采丁工作台
            </h1>
            <p className='text-sm text-muted-foreground'>
              面向族人微信扫码登记家庭成员信息。支持按世系图或指定锚点人物发起采丁任务，所有申报经修谱人审核后入谱。
            </p>
          </div>
          <Button
            type='button'
            onClick={() => {
              setEditingTask(null);
              setCreateOpen(true);
            }}
            className='gap-1.5'
            data-testid='census-create-task-btn'
          >
            <Plus className='h-4 w-4' />
            新建采丁任务
          </Button>
        </header>
      )}

      <div className='grid grid-cols-1 gap-3 sm:grid-cols-3'>
        <Card>
          <CardContent className='flex items-center justify-between p-4'>
            <div>
              <p className='text-xs text-muted-foreground'>进行中任务</p>
              <p className='mt-1 text-2xl font-semibold text-foreground'>
                {activeCount}
              </p>
            </div>
            <QrCode className='h-7 w-7 text-primary/70' />
          </CardContent>
        </Card>
        <Card>
          <CardContent className='flex items-center justify-between p-4'>
            <div>
              <p className='text-xs text-muted-foreground'>累计采丁任务</p>
              <p className='mt-1 text-2xl font-semibold text-foreground'>
                {tasks.length}
              </p>
            </div>
            <ClipboardList className='h-7 w-7 text-muted-foreground/70' />
          </CardContent>
        </Card>
        <Card
          className='cursor-pointer transition-colors hover:border-primary/40'
          onClick={() => setActiveTab('submissions')}
        >
          <CardContent className='flex items-center justify-between p-4'>
            <div>
              <p className='text-xs text-muted-foreground'>待审核申报</p>
              <p className='mt-1 text-2xl font-semibold text-foreground'>
                {totalPendingSubmissions}
              </p>
            </div>
            <UserCheck className='h-7 w-7 text-primary/70' />
          </CardContent>
        </Card>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(val) => setActiveTab(val as 'tasks' | 'submissions')}
        className='w-full'
      >
        <TabsList>
          <TabsTrigger value='tasks'>采丁任务（{tasks.length}）</TabsTrigger>
          <TabsTrigger value='submissions' data-testid='census-submissions-tab'>
            待审申报（{totalPendingSubmissions}）
          </TabsTrigger>
        </TabsList>

        <TabsContent value='tasks' className='mt-4 space-y-3'>
          {tasks.length === 0 ? (
            <Card>
              <CardContent className='flex flex-col items-center justify-center gap-4 py-12 text-center'>
                <div className='flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary'>
                  <QrCode className='h-6 w-6' />
                </div>
                <div className='space-y-1.5'>
                  <h2 className='text-base font-semibold text-foreground'>
                    发微信采丁码，让族亲自己填资料
                  </h2>
                  <p className='max-w-lg text-sm text-muted-foreground'>
                    {defaultLineage
                      ? `默认关联「${defaultLineage.name}」，生成海报发到家族微信群，族亲扫码即可登记整户成员，经您审核后自动入谱。`
                      : '当前家族还没有世系图。先去世系页一键创建始祖，再回来生成微信采丁码。'}
                  </p>
                </div>
                <div
                  className='grid w-full max-w-xl grid-cols-1 gap-2.5 text-left sm:grid-cols-3'
                  data-testid='census-onboarding-steps'
                >
                  <div className='rounded-lg border border-border bg-muted/30 px-3 py-2.5'>
                    <div className='text-xs font-semibold text-primary'>第 1 步</div>
                    <div className='mt-0.5 text-xs text-foreground'>一键生成采丁码海报</div>
                  </div>
                  <div className='rounded-lg border border-border bg-muted/30 px-3 py-2.5'>
                    <div className='text-xs font-semibold text-primary'>第 2 步</div>
                    <div className='mt-0.5 text-xs text-foreground'>发家族微信群扫码填报</div>
                  </div>
                  <div className='rounded-lg border border-border bg-muted/30 px-3 py-2.5'>
                    <div className='text-xs font-semibold text-primary'>第 3 步</div>
                    <div className='mt-0.5 text-xs text-foreground'>在「待审申报」一键入谱</div>
                  </div>
                </div>
                <div className='mt-1 flex flex-wrap items-center justify-center gap-2.5'>
                  {defaultLineage ? (
                    <>
                      <Button
                        type='button'
                        onClick={() => void handleOneClickCreate()}
                        disabled={quickCreating}
                        className='gap-1.5'
                        data-testid='census-one-click-create-btn'
                      >
                        <QrCode className='h-4 w-4' />
                        {quickCreating ? '正在生成采丁码…' : '一键生成家族采丁码'}
                      </Button>
                      <Button
                        type='button'
                        variant='outline'
                        onClick={() => {
                          setEditingTask(null);
                          setCreateOpen(true);
                        }}
                        disabled={quickCreating}
                        className='gap-1.5'
                      >
                        <Plus className='h-4 w-4' />
                        自定义任务参数
                      </Button>
                    </>
                  ) : (
                    <Button
                      type='button'
                      onClick={() =>
                        void navigate({
                          to: '/projects/$projectId/lineage',
                          params: { projectId },
                        })
                      }
                      className='gap-1.5'
                      data-testid='census-go-create-lineage-btn'
                    >
                      <GitBranch className='h-4 w-4' />
                      先去世系页创建始祖
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ) : (
            <div className='space-y-3'>
              {tasks.map((task) => {
                const display = resolveCensusTaskDisplayState(task);
                const busy = mutatingTaskId === task.id;
                const badgeVariant =
                  display.status === 'active'
                    ? 'default'
                    : display.status === 'paused'
                      ? 'secondary'
                      : 'outline';

                return (
                  <Card key={task.id} data-testid={`census-task-card-${task.id}`}>
                    <CardContent className='flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between'>
                      <div className='min-w-0 flex-1 space-y-2'>
                        <div className='flex flex-wrap items-center gap-2'>
                          <h3 className='truncate text-base font-semibold text-foreground'>
                            {task.title}
                          </h3>
                          <Badge variant={badgeVariant}>{display.label}</Badge>
                          {task.anchorPersonName ? (
                            <Badge variant='outline' className='gap-1 font-normal'>
                              锚点：{task.anchorPersonName}
                            </Badge>
                          ) : (
                            <Badge variant='outline' className='gap-1 font-normal'>
                              世系图级
                            </Badge>
                          )}
                          {task.hasPasscode && (
                            <Badge variant='outline' className='gap-1 font-normal'>
                              <Lock className='h-3 w-3' />
                              口令保护
                            </Badge>
                          )}
                          {task.fieldConfig.collectIdCard && (
                            <Badge variant='outline' className='gap-1 font-normal'>
                              <ShieldAlert className='h-3 w-3' />
                              含身份证号
                            </Badge>
                          )}
                        </div>

                        <div className='flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground'>
                          <span className='inline-flex items-center gap-1'>
                            <GitBranch className='h-3.5 w-3.5' />
                            {task.lineageName}
                          </span>
                          <span className='inline-flex items-center gap-1'>
                            <CalendarClock className='h-3.5 w-3.5' />
                            截止：{formatCensusDate(task.expiresAt)}
                          </span>
                          <span className='font-mono'>编号：{task.code}</span>
                          <button
                            type='button'
                            className='text-primary hover:underline'
                            onClick={() => {
                              setTaskFilter(task.id);
                              setStatusFilter('pending');
                              setActiveTab('submissions');
                            }}
                          >
                            待审 {task.pendingCount} · 已入谱 {task.approvedCount}
                          </button>
                        </div>
                      </div>

                      <div className='flex flex-wrap items-center gap-2 shrink-0'>
                        <Button
                          type='button'
                          size='sm'
                          variant='default'
                          className='gap-1.5'
                          onClick={() =>
                            setPosterState({
                              task,
                              initialQr: null,
                              passcodePlain: null,
                            })
                          }
                        >
                          <QrCode className='h-3.5 w-3.5' />
                          采丁海报
                        </Button>

                        {task.status === 'active' && (
                          <Button
                            type='button'
                            size='sm'
                            variant='outline'
                            disabled={busy}
                            className='gap-1'
                            onClick={() => void handleToggleStatus(task, 'paused')}
                          >
                            <PauseCircle className='h-3.5 w-3.5' />
                            暂停
                          </Button>
                        )}

                        {task.status === 'paused' && (
                          <Button
                            type='button'
                            size='sm'
                            variant='outline'
                            disabled={busy}
                            className='gap-1'
                            onClick={() => void handleToggleStatus(task, 'active')}
                          >
                            <PlayCircle className='h-3.5 w-3.5' />
                            恢复
                          </Button>
                        )}

                        {task.status !== 'closed' && (
                          <>
                            <Button
                              type='button'
                              size='sm'
                              variant='outline'
                              disabled={busy}
                              className='gap-1'
                              onClick={() => {
                                setEditingTask(task);
                                setCreateOpen(true);
                              }}
                            >
                              <Pencil className='h-3.5 w-3.5' />
                              编辑
                            </Button>
                            <Button
                              type='button'
                              size='sm'
                              variant='ghost'
                              disabled={busy}
                              className='gap-1 text-muted-foreground hover:text-destructive'
                              onClick={() => void handleToggleStatus(task, 'closed')}
                            >
                              <XCircle className='h-3.5 w-3.5' />
                              关闭
                            </Button>
                          </>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value='submissions' className='mt-4 space-y-4'>
          <div className='flex flex-wrap items-center gap-3'>
            <div className='w-56'>
              <Select value={taskFilter} onValueChange={setTaskFilter}>
                <SelectTrigger>
                  <SelectValue placeholder='按采丁任务筛选' />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_FILTER}>全部采丁任务</SelectItem>
                  {tasks.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className='flex flex-wrap items-center gap-1.5'>
              {(
                [
                  { key: 'pending', label: '待审核' },
                  { key: 'approved', label: '已入谱' },
                  { key: 'rejected', label: '已驳回' },
                  { key: 'withdrawn', label: '已撤回' },
                  { key: ALL_FILTER, label: '全部状态' },
                ] as const
              ).map((item) => (
                <Button
                  key={item.key}
                  type='button'
                  size='sm'
                  variant={statusFilter === item.key ? 'default' : 'outline'}
                  className='h-8 px-3 text-xs'
                  onClick={() => setStatusFilter(item.key)}
                >
                  {item.label}
                </Button>
              ))}
            </div>
          </div>

          {submissionsQuery.isPending ? (
            <PageSkeleton />
          ) : submissions.length === 0 ? (
            <Card>
              <CardContent className='flex flex-col items-center justify-center gap-2 py-14 text-center'>
                <UserCheck className='h-8 w-8 text-muted-foreground/60' />
                <h2 className='text-base font-medium text-foreground'>
                  当前筛选条件下暂无采丁申报
                </h2>
                <p className='max-w-md text-sm text-muted-foreground'>
                  族人通过微信小程序扫码提交整户信息后，将在此集中展示疑似重复提示与字段级对比，由修谱人审核后正式写入世系图。
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className='space-y-3'>
              {submissions.map((sub) => {
                const badgeVariant =
                  sub.status === 'pending'
                    ? 'default'
                    : sub.status === 'approved'
                      ? 'secondary'
                      : sub.status === 'rejected'
                        ? 'destructive'
                        : 'outline';
                const householdDesc = [
                  '本人',
                  sub.hasSpouse ? '配偶' : null,
                  sub.childrenCount > 0 ? `${sub.childrenCount} 名子女` : null,
                ]
                  .filter(Boolean)
                  .join(' + ');

                return (
                  <Card
                    key={sub.id}
                    data-testid={`census-submission-card-${sub.id}`}
                  >
                    <CardContent className='flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between'>
                      <div className='min-w-0 flex-1 space-y-1.5'>
                        <div className='flex flex-wrap items-center gap-2'>
                          <h3 className='text-base font-semibold text-foreground'>
                            {sub.mainPersonName}
                          </h3>
                          <Badge variant={badgeVariant}>
                            {SUBMISSION_STATUS_LABELS[sub.status]}
                          </Badge>
                          <Badge variant='outline' className='gap-1 font-normal'>
                            <Users className='h-3 w-3' />
                            共 {sub.memberCount} 人（{householdDesc}）
                          </Badge>
                        </div>

                        <div className='flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground'>
                          <span className='inline-flex items-center gap-1'>
                            <GitBranch className='h-3.5 w-3.5' />
                            {sub.lineageName}
                          </span>
                          <span>任务：{sub.taskTitle}</span>
                          {sub.anchorPersonName && (
                            <span>锚点：{sub.anchorPersonName}</span>
                          )}
                          {sub.submitterPhoneMasked && (
                            <span className='inline-flex items-center gap-1'>
                              <Phone className='h-3.5 w-3.5' />
                              {sub.submitterPhoneMasked}
                            </span>
                          )}
                          <span>
                            提交于{' '}
                            {new Date(sub.createdAt).toLocaleString('zh-CN')}
                          </span>
                        </div>

                        {sub.relationNote && (
                          <p className='text-xs text-muted-foreground'>
                            线索备注：{sub.relationNote}
                          </p>
                        )}
                        {sub.status === 'rejected' && sub.rejectReason && (
                          <p className='text-xs text-destructive'>
                            驳回原因：{sub.rejectReason}
                          </p>
                        )}
                      </div>

                      <div className='shrink-0'>
                        <Button
                          type='button'
                          size='sm'
                          variant={
                            sub.status === 'pending' ? 'default' : 'outline'
                          }
                          className='gap-1.5'
                          onClick={() => setReviewSubmissionId(sub.id)}
                          data-testid={`census-review-open-btn-${sub.id}`}
                        >
                          {sub.status === 'pending' ? (
                            <>
                              <UserCheck className='h-3.5 w-3.5' />
                              审核入谱
                            </>
                          ) : (
                            <>
                              <Eye className='h-3.5 w-3.5' />
                              查看详情
                            </>
                          )}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <CreateCensusTaskModal
        open={createOpen}
        onOpenChange={(nextOpen) => {
          setCreateOpen(nextOpen);
          if (!nextOpen) setEditingTask(null);
        }}
        projectId={projectId}
        editingTask={editingTask}
        onCreated={({ task, qr, passcodePlain }) => {
          setPosterState({ task, initialQr: qr, passcodePlain });
        }}
      />

      <CensusPosterModal
        open={Boolean(posterState)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setPosterState(null);
        }}
        projectId={projectId}
        familyName={activeProject.name}
        hallName={activeProject.hallName}
        task={posterState?.task ?? null}
        initialQr={posterState?.initialQr ?? null}
        passcodePlain={posterState?.passcodePlain ?? null}
      />

      <CensusSubmissionReviewDrawer
        open={Boolean(reviewSubmissionId)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setReviewSubmissionId(null);
        }}
        projectId={projectId}
        submissionId={reviewSubmissionId}
      />
    </div>
  );
};

export default CensusWorkspacePage;
