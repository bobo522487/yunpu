import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Check, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import { FrontMatterPage } from '@/features/books/components/FrontMatterPage';
import { errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { createProject, type ProjectRecord } from '../api';
import { CreateFamilyWizardModal } from './CreateFamilyWizardModal';
import type { CreateFamilyWizardSubmitValues } from '../domain/createFamilyWizard';
import { buildFamilyCoverPreview } from './familyCoverPreview';
import { toCreateProjectPayload } from '../projectPayload';
import { invalidateVisibleProjects, useVisibleProjectsQuery } from '../queries';

export interface FamilySwitcherModalProps {
  open: boolean;
  onClose: () => void;
  currentProjectId: string;
}

const COVER_BASE_WIDTH = 518;
const COVER_BASE_HEIGHT = 728;

interface FamilySwitcherCoverCardProps {
  project: ProjectRecord;
  isCurrent: boolean;
  onSelect: (project: ProjectRecord) => void;
}

/**
 * 家族切换弹窗内的纯净全出血书封卡（ADR-0180 修订）：
 * - 复用与原家族书架同源的 FrontMatterPage 真实书封渲染，去掉统计栏与管理悬停按钮；
 * - 当前家族以系统语义色（primary）描边与右上角「当前」徽章标识，点击即刻切换。
 */
const FamilySwitcherCoverCard: React.FC<FamilySwitcherCoverCardProps> = ({
  project,
  isCurrent,
  onSelect,
}) => {
  const coverBoxRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState<number>(0.36);

  useLayoutEffect(() => {
    const el = coverBoxRef.current;
    if (!el) return;
    const update = () => {
      const width = el.clientWidth;
      if (width > 0) {
        const next = Math.round((width / COVER_BASE_WIDTH) * 10000) / 10000;
        setScale((prev) => (prev === next ? prev : next));
      }
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const { book, coverPage } = useMemo(
    () => buildFamilyCoverPreview(project),
    [project],
  );

  return (
    <button
      type="button"
      data-testid={`family-switcher-item-${project.id}`}
      aria-current={isCurrent ? 'true' : undefined}
      aria-label={
        isCurrent ? `当前家族：${project.name}` : `切换到「${project.name}」家族`
      }
      title={project.name}
      onClick={() => onSelect(project)}
      className={cn(
        'group relative block w-full cursor-pointer overflow-hidden rounded-[6px] bg-card text-left shadow-[0_6px_16px_-4px_rgba(0,0,0,0.22),0_2px_6px_-1px_rgba(0,0,0,0.12)] transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_24px_-6px_rgba(0,0,0,0.28),0_4px_10px_-2px_rgba(0,0,0,0.16)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none motion-reduce:hover:translate-y-0',
        isCurrent
          ? 'ring-2 ring-primary ring-offset-2 ring-offset-background'
          : 'ring-1 ring-border/70 hover:ring-primary/50',
      )}
    >
      <div
        ref={coverBoxRef}
        className="relative w-full overflow-hidden"
        style={{ aspectRatio: `${COVER_BASE_WIDTH} / ${COVER_BASE_HEIGHT}` }}
      >
        <div
          className="pointer-events-none absolute top-0 left-0 flex will-change-transform"
          style={{
            width: `${COVER_BASE_WIDTH}px`,
            height: `${COVER_BASE_HEIGHT}px`,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
        >
          <FrontMatterPage
            page={coverPage}
            book={book}
            resolvedHall={project.hallName?.trim() || ''}
          />
        </div>
      </div>

      {isCurrent && (
        <span
          data-testid="family-switcher-current-badge"
          className="pointer-events-none absolute top-2 right-2 z-10 inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[11px] font-medium text-primary-foreground shadow-sm"
        >
          <Check className="h-3 w-3" strokeWidth={2.75} aria-hidden="true" />
          当前
        </span>
      )}
    </button>
  );
};

/**
 * 精简切换家族弹窗（ADR-0180 2026-12-24 修订）：
 * - 移除搜索框与邀请码加入，保留纯净全出血书封网格与「新建家族」。
 */
export const FamilySwitcherModal: React.FC<FamilySwitcherModalProps> = ({
  open,
  onClose,
  currentProjectId,
}) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const setActiveProjectId = useWorkspaceStore((s) => s.setActiveProjectId);

  const projectsQuery = useVisibleProjectsQuery({ enabled: open });
  const items = useMemo(
    () => projectsQuery.data?.items ?? [],
    [projectsQuery.data?.items],
  );

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const sortedItems = useMemo(() => {
    return [...items].sort((a, b) => {
      const cmp = b.createdAt.localeCompare(a.createdAt);
      return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
    });
  }, [items]);

  const handleSelectProject = (project: ProjectRecord) => {
    setActiveProjectId(project.id);
    onClose();
    void navigate({
      to: '/projects/$projectId',
      params: { projectId: project.id },
    });
  };

  const handleCreateProject = async (values: CreateFamilyWizardSubmitValues) => {
    setCreating(true);
    setCreateError(null);
    try {
      const created = await createProject(toCreateProjectPayload(values));
      await invalidateVisibleProjects(queryClient);
      setActiveProjectId(created.id);
      setCreateOpen(false);
      onClose();
      toast.success(`已创建家族「${created.name}」`);
      void navigate({
        to: '/projects/$projectId',
        params: { projectId: created.id },
      });
    } catch (err) {
      setCreateError(errorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
      <ModalShell
        open={open}
        onClose={onClose}
        size="2xl"
        zIndexClass="z-[90]"
        ariaLabel="切换家族"
      >
        <ModalHeader
          title="切换家族"
          subtitle="点击族谱封面即可切换，或新建家族"
          onClose={onClose}
        />
        <ModalBody className="space-y-4" data-testid="family-switcher-modal">
          {projectsQuery.isLoading ? (
            <div className="grid grid-cols-2 gap-4 py-1 sm:grid-cols-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="animate-pulse rounded-[6px] bg-muted/50"
                  style={{
                    aspectRatio: `${COVER_BASE_WIDTH} / ${COVER_BASE_HEIGHT}`,
                  }}
                />
              ))}
            </div>
          ) : sortedItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
              暂无家族，点击下方「新建家族」开始
            </div>
          ) : (
            <div
              className="grid max-h-[460px] grid-cols-2 gap-4 overflow-y-auto p-1.5 sm:grid-cols-3"
              data-testid="family-switcher-list"
            >
              {sortedItems.map((project) => (
                <FamilySwitcherCoverCard
                  key={project.id}
                  project={project}
                  isCurrent={project.id === currentProjectId}
                  onSelect={handleSelectProject}
                />
              ))}
            </div>
          )}
        </ModalBody>
        <ModalFooter className="justify-end">
          <Button
            type="button"
            size="sm"
            data-testid="family-switcher-create-btn"
            onClick={() => {
              setCreateError(null);
              setCreateOpen(true);
            }}
            className="gap-1.5"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>新建家族</span>
          </Button>
        </ModalFooter>
      </ModalShell>

      {createOpen && (
        <CreateFamilyWizardModal
          open={createOpen}
          submitting={creating}
          error={createError}
          onClose={() => {
            if (!creating) setCreateOpen(false);
          }}
          onSubmit={(values) => void handleCreateProject(values)}
        />
      )}
    </>
  );
};

export default FamilySwitcherModal;
