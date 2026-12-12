import { resolveProjectCapabilities } from '@yunpu/shared';
import React from 'react';
import {
  GitFork,
  MapPin,
  Pencil,
  Settings,
  Trash2,
  User,
  UserCheck,
  Users,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { FamilyIcon } from '@/components/common/FamilyIcon';
import type { MemberRole, ProjectRecord } from '../api';

export type FamilyCardSubPath = '/lineage' | '/articles' | '/books' | '/settings';

const ROLE_LABEL: Record<MemberRole, string> = {
  owner: '所有者',
  editor: '编辑者',
  viewer: '查看者',
};

export interface FamilyCardProps {
  project: ProjectRecord;
  isCurrent: boolean;
  zibeiWords: string[];
  onNavigate: (project: ProjectRecord, subPath: FamilyCardSubPath) => void;
  onEdit: (project: ProjectRecord) => void;
  onDelete: (project: ProjectRecord) => void;
  onManageZibei: (project: ProjectRecord) => void;
}

export const FamilyCard: React.FC<FamilyCardProps> = ({
  project,
  isCurrent,
  zibeiWords,
  onNavigate,
  onEdit,
  onDelete,
  onManageZibei,
}) => {
  const { canEdit, canDeleteProject: canDelete } = resolveProjectCapabilities(
    project.myRole,
  );

  const personCount = project.personCount ?? 0;
  const lineageCount = project.lineageCount ?? 0;
  const articleCount = project.articleCount ?? 0;
  const bookCount = project.bookCount ?? 0;

  const locationLabel = [
    project.originText || '未设置地区',
    project.hallName && project.hallName !== project.name
      ? project.hallName
      : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const zibeiPreview =
    zibeiWords.length > 0
      ? `${zibeiWords.slice(0, 8).join(' ')}${zibeiWords.length > 8 ? '…' : ''}`
      : '待设置字辈';

  return (
    <article
      data-family-id={project.id}
      data-family-name={project.name}
      data-lineage-count={lineageCount}
      data-document-count={articleCount}
      data-book-count={bookCount}
      data-is-current={String(isCurrent)}
      className={`family-card group relative flex flex-col justify-between overflow-hidden rounded-xl bg-card p-6 transition-all duration-150 ${
        isCurrent
          ? 'border-2 border-primary shadow-[var(--shadow-card-hover)]'
          : 'border border-border hover:border-primary/40 hover:shadow-[var(--shadow-card-hover)]'
      }`}
    >
      {/* 右上角「当前家族」丝带角标 */}
      {isCurrent && (
        <div className="family-card__current-badge pointer-events-none absolute top-0 right-0 rounded-bl-lg bg-primary px-3 py-1 text-xs font-medium text-primary-foreground select-none">
          当前家族
        </div>
      )}

      <div>
        {/* 顶部行：左侧 56×56 家族徽标 + 右侧操作图标栏（有角标时自动下移防碰撞） */}
        <div className="mb-5 flex items-start justify-between gap-3">
          <button
            type="button"
            onClick={() => onNavigate(project, '/lineage')}
            title={`进入「${project.name}」谱系`}
            aria-label={`进入「${project.name}」谱系`}
            className={`shrink-0 cursor-pointer rounded-xl transition-transform duration-150 group-hover:scale-[1.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              isCurrent
                ? 'ring-2 ring-primary/30 ring-offset-2 ring-offset-card'
                : ''
            }`}
          >
            <FamilyIcon project={project} size="lg" />
          </button>

          <div
            className={`family-card__actions flex items-center gap-1 ${
              isCurrent ? 'mt-4' : ''
            }`}
          >
{canEdit && (
            <button
              type="button"
              onClick={() => onNavigate(project, '/settings')}
              title="家族设置"
              aria-label={`打开「${project.name}」设置`}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Settings className="h-[17px] w-[17px]" />
            </button>
            )}

            {canEdit && (
              <button
                type="button"
                onClick={() => onEdit(project)}
                title="修改家族"
                aria-label={`修改「${project.name}」`}
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Pencil className="h-[16px] w-[16px]" />
              </button>
            )}

            {canDelete && (
              <button
                type="button"
                onClick={() => onDelete(project)}
                title="删除家族"
                aria-label={`删除「${project.name}」`}
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Trash2 className="h-[16px] w-[16px]" />
              </button>
            )}
          </div>
        </div>

        {/* 家族名称 + 角色标签 + 本人绑定徽章 */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate(project, '/lineage')}
            className="min-w-0 max-w-full cursor-pointer rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <h3 className="truncate text-xl font-bold text-foreground transition-colors group-hover:text-primary">
              {project.name}
            </h3>
          </button>

          <Badge variant="outline" className="h-5 shrink-0 px-2 text-[11px] font-medium">
            {ROLE_LABEL[project.myRole]}
          </Badge>

          {project.myBoundPerson && (
            <Badge
              variant="secondary"
              className="h-5 shrink-0 gap-1 bg-emerald-500/10 px-2 text-[11px] font-medium text-emerald-700 dark:text-emerald-400"
            >
              <UserCheck className="h-3 w-3" />
              我：{project.myBoundPerson.displayName}
            </Badge>
          )}
        </div>

        {/* 4 行结构化元数据 */}
        <div className="mb-4 space-y-2 text-sm text-muted-foreground">
          <p className="flex min-w-0 items-center gap-2">
            <MapPin className="h-4 w-4 shrink-0 text-muted-foreground/75" />
            <span className="truncate">{locationLabel}</span>
          </p>

          <p className="flex items-center gap-2 tabular-nums">
            <Users className="h-4 w-4 shrink-0 text-muted-foreground/75" />
            <span>族人总数：{personCount} 人</span>
          </p>

          <p className="flex items-center gap-2 tabular-nums">
            <GitFork className="h-4 w-4 shrink-0 text-muted-foreground/75" />
            <span>谱系：{lineageCount} 个</span>
          </p>

          <p className="flex min-w-0 items-center gap-2">
            <User className="h-4 w-4 shrink-0 text-muted-foreground/75" />
            <span className="truncate">
              {project.ownerName || '未设置创建者'}
            </span>
          </p>
        </div>

        {/* 字辈预览与设置入口 */}
        <div className="mb-5 flex items-center justify-between gap-3 border-b border-border/70 pb-3.5 text-xs">
          <span
            className={`truncate ${
              zibeiWords.length > 0
                ? 'font-serif text-[13px] text-foreground/85'
                : 'text-muted-foreground/80'
            }`}
            title={zibeiWords.join(' ')}
          >
            字辈：{zibeiPreview}
          </span>
          {canEdit && (
            <button
              type="button"
              onClick={() => onManageZibei(project)}
              className="shrink-0 cursor-pointer whitespace-nowrap rounded-sm text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              设置字辈
            </button>
          )}
        </div>
      </div>

      {/* 底部 3 列均分核心业务入口：谱系 / 谱文 / 谱书 */}
      <div className="family-card__footer grid grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => onNavigate(project, '/lineage')}
          className="cursor-pointer rounded-lg bg-primary/10 py-2 text-center text-sm font-semibold text-primary transition-colors hover:bg-primary hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          谱系
        </button>

        <button
          type="button"
          onClick={() => onNavigate(project, '/articles')}
          className="cursor-pointer rounded-lg border border-primary/30 py-2 text-center text-sm font-semibold text-primary transition-colors hover:bg-primary hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          谱文
        </button>

        <button
          type="button"
          onClick={() => onNavigate(project, '/books')}
          className="cursor-pointer rounded-lg border border-border py-2 text-center text-sm font-semibold text-foreground/80 transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          谱书
        </button>
      </div>
    </article>
  );
};
