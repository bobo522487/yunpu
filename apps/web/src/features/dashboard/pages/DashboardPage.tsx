import React, { useEffect, useMemo, useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { FolderPlus, X } from 'lucide-react';
import { useNavigate } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';
import { useWorkspaceStore } from '../../../store/useWorkspaceStore';
import { useCurrentUserProfile } from '../../../hooks/useCurrentUserProfile';
import { fetchArticlesDirectory } from '../../articles/api';
import { articlesKeys } from '../../articles/queries';
import { fetchBooks } from '../../books/api';
import { booksKeys } from '../../books/queries';
import { errorMessage } from '../../../lib/api';
import { fetchLineageDirectory } from '../../lineage/api';
import { lineageKeys } from '../../lineage/queries';
import { type ProjectCollaboratorRole, type ProjectRecord } from '../api';
import {
  useCurrentOrganizationId,
  useOrganizationProjectActions,
  useVisibleProjectsQuery,
} from '../queries';
import { toCreateProjectPayload } from '../projectPayload';
import PageSkeleton from '../components/PageSkeleton';
import PageError from '../components/PageError';
import ConfirmDialog from '../components/ConfirmDialog';
import {
  AssetEditorModal,
  type AssetEditorSubmitValues,
} from '../components/AssetEditorModal';
import { FamilyCard, type FamilyCardMetrics } from '../components/FamilyCard';
import { ZibeiSettingsModal } from '../components/ZibeiSettingsModal';

const EMPTY_ZIBEI_BY_PROJECT: Record<string, string[]> = {};

const ROLE_LABELS: Record<ProjectCollaboratorRole, string> = {
  editor: '编辑者',
  viewer: '查看者',
};

const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const user = useCurrentUserProfile();
  const activeWorkspaceId = useCurrentOrganizationId();
  const activeProjectId = useWorkspaceStore((s) => s.activeProjectId);
  const zibeiByProject = useWorkspaceStore(
    (s) => s.zibeiByProject ?? EMPTY_ZIBEI_BY_PROJECT,
  );
  const setProjectZibei = useWorkspaceStore((s) => s.setProjectZibei);
  const { createProject, updateProject, deleteProject, primeProjectCache } =
    useOrganizationProjectActions();

  const [formDialog, setFormDialog] = useState<{
    mode: 'create' | 'edit';
    project?: ProjectRecord;
  } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSaving, setFormSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProjectRecord | null>(null);
  const [zibeiTarget, setZibeiTarget] = useState<ProjectRecord | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const visibleProjectsQuery = useVisibleProjectsQuery();

  const ownProjects = useMemo(
    () => visibleProjectsQuery.data?.ownProjects ?? [],
    [visibleProjectsQuery.data],
  );
  const collaboratedProjects = useMemo(
    () => visibleProjectsQuery.data?.collaboratedProjects ?? [],
    [visibleProjectsQuery.data],
  );

  const allVisibleProjects = useMemo(
    () => [...ownProjects, ...collaboratedProjects],
    [ownProjects, collaboratedProjects],
  );

  const directoryQueries = useQueries({
    queries: allVisibleProjects.map((proj) => ({
      queryKey: lineageKeys.directory(proj.id),
      queryFn: () => fetchLineageDirectory(proj.id),
      enabled: Boolean(proj.id),
    })),
  });
  const directorySignature = directoryQueries
    .map((q) => `${q.dataUpdatedAt}:${q.data?.lineages.length ?? 0}`)
    .join('|');
  const directoryCounts = directoryQueries.map(
    (q) => q.data?.lineages.length ?? 0,
  );

  const articleDirQueries = useQueries({
    queries: allVisibleProjects.map((proj) => ({
      queryKey: articlesKeys.directory(proj.id),
      queryFn: () => fetchArticlesDirectory(proj.id),
      enabled: Boolean(proj.id),
    })),
  });
  const articleDirSignature = articleDirQueries
    .map((q) => `${q.dataUpdatedAt}:${q.data?.articles.length ?? 0}`)
    .join('|');
  const articleCounts = articleDirQueries.map(
    (q) => q.data?.articles.length ?? 0,
  );

  const booksQueries = useQueries({
    queries: allVisibleProjects.map((proj) => ({
      queryKey: booksKeys.list(proj.id),
      queryFn: () => fetchBooks(proj.id).then((res) => res.books),
      enabled: Boolean(proj.id),
    })),
  });
  const booksSignature = booksQueries
    .map((q) => `${q.dataUpdatedAt}:${q.data?.length ?? 0}`)
    .join('|');
  const bookCounts = booksQueries.map((q) => q.data?.length ?? 0);

  useEffect(() => {
    if (!actionNotice) return;
    const timer = setTimeout(() => setActionNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [actionNotice]);

  const currentProjectId = useMemo(() => {
    if (
      activeProjectId &&
      allVisibleProjects.some((p) => p.id === activeProjectId)
    ) {
      return activeProjectId;
    }
    return ownProjects[0]?.id ?? collaboratedProjects[0]?.id ?? '';
  }, [activeProjectId, allVisibleProjects, ownProjects, collaboratedProjects]);

  const metricsByProject = useMemo(() => {
    const map: Record<string, FamilyCardMetrics> = {};
    allVisibleProjects.forEach((project, idx) => {
      const lineageCount = directoryCounts[idx] ?? 0;
      const articleCount = articleCounts[idx] ?? 0;
      const bookCount = bookCounts[idx] ?? 0;

      map[project.id] = {
        lineageCount,
        personCount: 0,
        articleCount,
        bookCount,
      };
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    allVisibleProjects,
    directorySignature,
    articleDirSignature,
    booksSignature,
  ]);

  const handleOpen = (
    project: ProjectRecord,
    subPath: '' | '/lineage' | '/articles' | '/books' = '',
  ) => {
    primeProjectCache(project);
    const routeMap = {
      '': '/projects/$projectId',
      '/lineage': '/projects/$projectId/lineage',
      '/articles': '/projects/$projectId/articles',
      '/books': '/projects/$projectId/books',
    } as const;
    void navigate({
      to: routeMap[subPath],
      params: { projectId: project.id },
    });
  };

  const handleEditorSubmit = async (values: AssetEditorSubmitValues) => {
    if (!formDialog) return;
    setFormError(null);
    setFormSaving(true);
    try {
      const payload = toCreateProjectPayload(values);
      if (formDialog.mode === 'create') {
        await createProject(activeWorkspaceId, payload, {
          selectProject: false,
        });
      } else if (formDialog.project) {
        const original = formDialog.project;
        await updateProject(original.id, {
          ...payload,
          surname: payload.surname ?? null,
          ancestor: payload.ancestor ?? null,
          hallName: payload.hallName ?? null,
          originText: payload.originText ?? null,
          description: payload.description ?? null,
          projectLevel: values.projectLevel ?? original.projectLevel,
          version: original.version,
        });
      }
      setFormDialog(null);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setFormSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setActionError(null);
    try {
      await deleteProject(deleteTarget.id);
      setDeleteTarget(null);
    } catch (error) {
      setActionError(errorMessage(error));
      setDeleteTarget(null);
    }
  };

  if (visibleProjectsQuery.isPending) {
    return (
      <div className="flex-1 h-full overflow-y-auto bg-background">
        <div className="max-w-6xl mx-auto px-4 md:px-6 py-7">
          <PageSkeleton variant="rows" />
        </div>
      </div>
    );
  }

  if (visibleProjectsQuery.error) {
    return (
      <div className="flex-1 h-full overflow-y-auto bg-background">
        <div className="max-w-6xl mx-auto px-4 md:px-6 py-7">
          <PageError
            message={errorMessage(visibleProjectsQuery.error)}
            onRetry={() => {
              void visibleProjectsQuery.refetch();
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 h-full overflow-y-auto bg-background">
      <div className="max-w-6xl mx-auto px-4 md:px-6 py-7 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="yp-h1 text-foreground">我创建的家族</h1>
            <p className="text-[14px] text-muted-foreground mt-1 tabular-nums">
              共 {ownProjects.length} 个家族
            </p>
          </div>
          {Boolean(activeWorkspaceId) && (
            <Button size="sm" onClick={() => setFormDialog({ mode: 'create' })}>
              <FolderPlus size={15} className="mr-1.5" />
              新建家族
            </Button>
          )}
        </div>

        {actionError && (
          <div
            role="alert"
            className="flex items-center justify-between rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-2.5 text-[13px] text-destructive"
          >
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              aria-label="关闭"
              className="cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {actionNotice && (
          <div
            role="status"
            className="flex items-center justify-between rounded-lg border border-primary/30 bg-[var(--surface-active)] px-4 py-2.5 text-[13px] text-foreground"
          >
            <span>{actionNotice}</span>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              aria-label="关闭"
              className="cursor-pointer text-muted-foreground hover:text-foreground"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {ownProjects.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-card px-6 py-14 text-center">
            <p className="text-sm text-muted-foreground">尚未创建家族</p>
            {Boolean(activeWorkspaceId) && (
              <Button
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={() => setFormDialog({ mode: 'create' })}
              >
                <FolderPlus size={14} className="mr-1.5" />
                新建家族
              </Button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {ownProjects.map((project) => (
              <FamilyCard
                key={project.id}
                project={project}
                isCurrent={project.id === currentProjectId}
                metrics={
                  metricsByProject[project.id] ?? {
                    lineageCount: 0,
                    personCount: 0,
                    articleCount: 0,
                    bookCount: 0,
                  }
                }
                maintainerName={user?.name || '家族编委会'}
                zibeiWords={zibeiByProject[project.id] ?? []}
                canDelete
                onOpen={handleOpen}
                onDelete={(proj) => setDeleteTarget(proj)}
                onManageZibei={(proj) => setZibeiTarget(proj)}
              />
            ))}
          </div>
        )}

        {collaboratedProjects.length > 0 && (
          <section className="pt-2 space-y-3" aria-label="我协作的家族">
            <div>
              <h2 className="text-[16px] font-semibold text-foreground">
                我协作的家族
              </h2>
              <p className="text-[13px] text-muted-foreground mt-0.5 tabular-nums">
                受邀参与编修或查看的家族 · 共 {collaboratedProjects.length} 个家族
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {collaboratedProjects.map((project) => (
                <FamilyCard
                  key={project.id}
                  project={project}
                  isCurrent={project.id === currentProjectId}
                  metrics={
                    metricsByProject[project.id] ?? {
                      lineageCount: 0,
                      personCount: 0,
                      articleCount: 0,
                      bookCount: 0,
                    }
                  }
                  maintainerName={project.organizationName}
                  collaborationBadge={ROLE_LABELS[project.myRole]}
                  zibeiWords={zibeiByProject[project.id] ?? []}
                  canDelete={false}
                  onOpen={handleOpen}
                  onDelete={() => undefined}
                  onManageZibei={(proj) => setZibeiTarget(proj)}
                />
              ))}
            </div>
          </section>
        )}
      </div>

      {formDialog && (
        <AssetEditorModal
          open
          mode={formDialog.mode}
          kind="project"
          submitting={formSaving}
          error={formError}
          initialValue={
            formDialog.mode === 'edit' && formDialog.project
              ? (() => {
                  const p = formDialog.project;
                  return {
                    id: p.id,
                    name: p.name,
                    description: p.description ?? '',
                    iconKey: p.iconKey ?? null,
                    surname: p.surname ?? '',
                    ancestor: p.ancestor ?? '',
                    originText: p.originText ?? '',
                    hallName: p.hallName ?? '',
                    status: p.status,
                    projectLevel: p.projectLevel ?? 1,
                  };
                })()
              : undefined
          }
          onClose={() => {
            if (formSaving) return;
            setFormDialog(null);
            setFormError(null);
          }}
          onSubmit={(values) => void handleEditorSubmit(values)}
        />
      )}

      <ZibeiSettingsModal
        open={zibeiTarget !== null}
        familyName={zibeiTarget?.name ?? ''}
        surname={zibeiTarget?.surname}
        initialWords={zibeiTarget ? (zibeiByProject[zibeiTarget.id] ?? []) : []}
        onClose={() => setZibeiTarget(null)}
        onSave={(words) => {
          if (zibeiTarget) {
            setProjectZibei(zibeiTarget.id, words);
            setActionNotice(
              `已更新「${zibeiTarget.name}」字辈序列（共 ${words.length} 世）`,
            );
          }
        }}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title="删除家族"
        description={`删除「${deleteTarget?.name ?? ''}」后，家族列表中将不再出现该记录。`}
        confirmLabel="删除"
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};

export default DashboardPage;
