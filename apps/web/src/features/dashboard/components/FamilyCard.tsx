import React from 'react';
import { UserCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { FamilyIcon } from '@/components/common/FamilyIcon';
import { buildSealText } from '@/features/books/domain/bookCover';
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
  onNavigate: (project: ProjectRecord, subPath: FamilyCardSubPath) => void;
}

/**
 * 2×2 朱红方印：严格遵循古籍印章竖排自右向左读序（右上→右下→左上→左下）。
 * 若用户已上传自定义家族图标，则外层优先展示自定义图标。
 */
const PlaqueSeal: React.FC<{ text: string }> = ({ text }) => {
  const chars = Array.from(text).slice(0, 4);
  while (chars.length < 4) chars.push('印');
  // 传统印章 2×2 网格：[左上=第3字, 右上=第1字, 左下=第4字, 右下=第2字]
  const ordered = [chars[2], chars[0], chars[3], chars[1]];

  return (
    <span
      aria-label={`印章：${text}`}
      className="inline-grid h-8 w-8 shrink-0 grid-cols-2 grid-rows-2 place-items-center rounded-[3px] bg-[#B83227] p-[2.5px] font-serif text-[10px] font-bold leading-none text-[#FDF8EE] shadow-[inset_0_0_0_1px_rgba(253,248,238,0.35)] select-none dark:bg-[#A62B21]"
    >
      {ordered.map((ch, idx) => (
        <span key={idx} className="leading-none">
          {ch}
        </span>
      ))}
    </span>
  );
};

export const FamilyCard: React.FC<FamilyCardProps> = ({
  project,
  isCurrent,
  onNavigate,
}) => {
  const personCount = project.personCount ?? 0;
  const lineageCount = project.lineageCount ?? 0;
  const articleCount = project.articleCount ?? 0;
  const bookCount = project.bookCount ?? 0;

  const eyebrowParts = [
    project.junwang?.trim() || null,
    project.hallName && project.hallName.trim() !== project.name.trim()
      ? project.hallName.trim()
      : null,
  ].filter(Boolean) as string[];

  const ancestorText = project.ancestor?.trim() || '';
  const sealText = buildSealText(project.hallName || project.surname);
  const nameLen = Array.from(project.name.trim()).length;
  const titleSizeClass =
    nameLen > 10
      ? 'text-[18px] tracking-[0.1em]'
      : nameLen > 7
        ? 'text-[22px] tracking-[0.14em]'
        : 'text-[26px] tracking-[0.2em]';

  return (
    <article
      data-family-id={project.id}
      data-family-name={project.name}
      data-lineage-count={lineageCount}
      data-document-count={articleCount}
      data-book-count={bookCount}
      data-is-current={String(isCurrent)}
      className={`family-card group relative flex flex-col overflow-hidden rounded-2xl bg-card transition-all duration-200 hover:-translate-y-0.5 ${
        isCurrent
          ? 'border-2 border-primary/80 shadow-[var(--shadow-card-hover)]'
          : 'border border-border/80 shadow-[var(--shadow-card)] hover:border-primary/40 hover:shadow-[var(--shadow-card-hover)]'
      }`}
    >
      {/* 当前家族精致角标 */}
      {isCurrent && (
        <div className="family-card__current-badge pointer-events-none absolute top-0 right-0 z-10 rounded-bl-xl bg-primary px-3 py-1 text-[11px] font-medium tracking-wide text-primary-foreground select-none">
          当前家族
        </div>
      )}

      {/* 古籍题签画心区：点击直达谱系 */}
      <button
        type="button"
        onClick={() => onNavigate(project, '/lineage')}
        title={`进入「${project.name}」谱系`}
        aria-label={`进入「${project.name}」谱系`}
        className="relative block w-full cursor-pointer bg-[#FAF5E8] p-4 text-left transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring dark:bg-[#1D1A15]"
      >
        {/* 宣纸温润微光 */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_20%,rgba(218,184,104,0.2),transparent_72%)] dark:bg-[radial-gradient(ellipse_at_50%_20%,rgba(212,175,95,0.1),transparent_72%)]"
        />

        {/* 古籍双栏框线：外粗内细 */}
        <div className="relative border-[1.5px] border-[#2C2418]/75 p-[3px] transition-colors duration-200 group-hover:border-[#2C2418] dark:border-[#C9B382]/55 dark:group-hover:border-[#DEC998]/80">
          <div className="relative flex h-[244px] items-stretch justify-between border border-[#2C2418]/35 px-4 py-4 dark:border-[#C9B382]/30">
            {/* 左列：左下始迁祖 + 朱红堂号印（或自定义家族图标） */}
            <div className="flex w-9 shrink-0 flex-col items-center justify-end gap-2.5">
              {ancestorText && (
                <span className="max-h-[168px] overflow-hidden font-serif text-[12.5px] leading-none tracking-[0.16em] text-[#5C4E3C] [writing-mode:vertical-rl] dark:text-[#C8B99B]">
                  {ancestorText}
                </span>
              )}
              {project.iconKey ? (
                <FamilyIcon
                  project={project}
                  size="md"
                  className="rounded-[5px]"
                />
              ) : (
                <PlaqueSeal text={sealText} />
              )}
            </div>

            {/* 中列：家族名称竖排大字 */}
            <div className="flex min-w-0 flex-1 items-center justify-center px-2">
              <h3
                className={`max-h-[212px] overflow-hidden font-serif font-semibold leading-none text-[#1C1711] transition-transform duration-200 group-hover:scale-[1.02] [writing-mode:vertical-rl] dark:text-[#F4ECDC] ${titleSizeClass}`}
              >
                {project.name}
              </h3>
            </div>

            {/* 右列：右上竖排 郡望 · 堂号 */}
            <div className="flex w-9 shrink-0 flex-col items-center justify-start pt-0.5">
              {eyebrowParts.length > 0 && (
                <span className="max-h-[196px] overflow-hidden font-serif text-[12.5px] leading-none tracking-[0.18em] text-[#5C4E3C] [writing-mode:vertical-rl] dark:text-[#C8B99B]">
                  {eyebrowParts.join(' · ')}
                </span>
              )}
            </div>
          </div>
        </div>
      </button>

      {/* 极简状态与单行统计 */}
      <div className="flex items-center justify-between gap-2 border-t border-border/60 bg-card px-4 py-2.5 text-xs text-muted-foreground">
        <div className="flex min-w-0 items-center gap-1.5">
          <Badge
            variant="outline"
            className="h-5 shrink-0 px-2 text-[11px] font-medium"
          >
            {ROLE_LABEL[project.myRole]}
          </Badge>
          {project.myBoundPerson && (
            <Badge
              variant="secondary"
              className="h-5 min-w-0 gap-1 truncate bg-emerald-500/10 px-2 text-[11px] font-medium text-emerald-700 dark:text-emerald-400"
            >
              <UserCheck className="h-3 w-3 shrink-0" />
              <span className="truncate">
                我：{project.myBoundPerson.displayName}
              </span>
            </Badge>
          )}
        </div>

        <span className="shrink-0 tabular-nums text-[12px] text-muted-foreground/90">
          {personCount} 人 · {lineageCount} 谱系
        </span>
      </div>

      {/* 底部 3 列均分核心业务入口：谱系 / 谱文 / 谱书 */}
      <div className="family-card__footer grid grid-cols-3 divide-x divide-border/60 border-t border-border/60 bg-card">
        <button
          type="button"
          onClick={() => onNavigate(project, '/lineage')}
          className="cursor-pointer py-2.5 text-center text-[13px] font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          谱系
        </button>

        <button
          type="button"
          onClick={() => onNavigate(project, '/articles')}
          className="cursor-pointer py-2.5 text-center text-[13px] font-medium text-foreground/85 transition-colors hover:bg-accent hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          谱文
        </button>

        <button
          type="button"
          onClick={() => onNavigate(project, '/books')}
          className="cursor-pointer py-2.5 text-center text-[13px] font-medium text-foreground/85 transition-colors hover:bg-accent hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          谱书
        </button>
      </div>
    </article>
  );
};
