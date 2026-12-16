import React from 'react';
import { buildSealText } from '@/features/books/domain/bookCover';
import type { ProjectRecord } from '../api';

export type FamilyCardSubPath = '/lineage' | '/articles' | '/books' | '/settings';

export interface FamilyCardProps {
  project: ProjectRecord;
  isCurrent: boolean;
  onNavigate: (project: ProjectRecord, subPath: FamilyCardSubPath) => void;
}

/**
 * 2×2 朱红方印：严格遵循古籍印章竖排自右向左读序（右上→右下→左上→左下）。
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
      ? 'text-[20px] tracking-[0.1em]'
      : nameLen > 7
        ? 'text-[24px] tracking-[0.16em]'
        : 'text-[28px] tracking-[0.22em]';

  return (
    <article
      data-family-id={project.id}
      data-family-name={project.name}
      data-lineage-count={lineageCount}
      data-document-count={articleCount}
      data-book-count={bookCount}
      data-is-current={String(isCurrent)}
      className={`family-card group relative overflow-hidden rounded-2xl transition-all duration-200 hover:-translate-y-0.5 ${
        isCurrent
          ? 'border-2 border-primary/80 shadow-[var(--shadow-card-hover)]'
          : 'border border-border/80 shadow-[var(--shadow-card)] hover:border-primary/40 hover:shadow-[var(--shadow-card-hover)]'
      }`}
    >
      {/* 极致纯净古籍题签：整卡点击直达谱系 */}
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
          <div className="relative flex h-[360px] items-stretch justify-between border border-[#2C2418]/35 px-3.5 py-5 dark:border-[#C9B382]/30">
            {/* 左列：左下始迁祖 + 朱红堂号方印 */}
            <div className="flex w-8 shrink-0 flex-col items-center justify-end gap-3">
              {ancestorText && (
                <span className="whitespace-nowrap font-serif text-[13px] leading-none tracking-[0.18em] text-[#5C4E3C] [writing-mode:vertical-rl] dark:text-[#C8B99B]">
                  {ancestorText}
                </span>
              )}
              <PlaqueSeal text={sealText} />
            </div>

            {/* 中列：家族名称竖排大字（绝不折返换行） */}
            <div className="flex min-w-0 flex-1 items-center justify-center px-1">
              <h3
                className={`whitespace-nowrap font-serif font-semibold leading-none text-[#1C1711] transition-transform duration-200 group-hover:scale-[1.02] [writing-mode:vertical-rl] dark:text-[#F4ECDC] ${titleSizeClass}`}
              >
                {project.name}
              </h3>
            </div>

            {/* 右列：右上竖排 郡望 · 堂号 */}
            <div className="flex w-8 shrink-0 flex-col items-center justify-start pt-0.5">
              {eyebrowParts.length > 0 && (
                <span className="whitespace-nowrap font-serif text-[13px] leading-none tracking-[0.18em] text-[#5C4E3C] [writing-mode:vertical-rl] dark:text-[#C8B99B]">
                  {eyebrowParts.join(' · ')}
                </span>
              )}
            </div>
          </div>
        </div>
      </button>
    </article>
  );
};
