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
 * 语义自适应宣纸质感底面：
 * - 默认冷色预设下自动呈现「天青素宣 · 黛墨」
 * - 暖阳暮色预设下自动呈现「温润古宣 · 檀墨」
 * - 暗色模式下自动适配对应深墨宣纸底色
 */
const PLAQUE_SURFACE_STYLE: React.CSSProperties = {
  backgroundImage:
    'linear-gradient(180deg, color-mix(in oklch, var(--card) 82%, var(--accent) 18%) 0%, var(--card) 44%, color-mix(in oklch, var(--card) 66%, var(--surface-subtle) 34%) 100%)',
};

const PLAQUE_IDLE_GLOW_STYLE: React.CSSProperties = {
  backgroundImage:
    'radial-gradient(ellipse at 50% 14%, color-mix(in oklch, var(--accent) 55%, transparent), transparent 68%)',
};

const PLAQUE_ACTIVE_GLOW_STYLE: React.CSSProperties = {
  backgroundImage:
    'radial-gradient(ellipse at 50% 12%, color-mix(in oklch, var(--primary) 16%, transparent), transparent 66%)',
};

/**
 * 2×2 朱红方印：严格遵循古籍印章竖排自右向左读序（右上→右下→左上→左下）。
 * 保留传统印泥朱砂红，与冷色「天青素宣」及暖色「温润古宣」均形成古典点睛对比。
 */
const PlaqueSeal: React.FC<{ text: string }> = ({ text }) => {
  const chars = Array.from(text).slice(0, 4);
  while (chars.length < 4) chars.push('印');
  // 传统印章 2×2 网格：[左上=第3字, 右上=第1字, 左下=第4字, 右下=第2字]
  const ordered = [chars[2], chars[0], chars[3], chars[1]];

  return (
    <span
      aria-label={`印章：${text}`}
      className="inline-grid h-8 w-8 shrink-0 grid-cols-2 grid-rows-2 place-items-center rounded-[3px] bg-[#B83227] p-[2.5px] font-serif text-[10px] font-bold leading-none text-[#FDF8EE] shadow-[inset_0_0_0_1px_rgba(253,248,238,0.38)] select-none dark:bg-[#A82C22]"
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
          ? 'border border-primary/55 ring-2 ring-primary/20 shadow-[var(--shadow-card-hover)]'
          : 'border border-border/85 shadow-[var(--shadow-card)] hover:border-primary/45 hover:shadow-[var(--shadow-card-hover)]'
      }`}
    >
      {/* 极致纯净古籍题签：整卡点击直达谱系 */}
      <button
        type="button"
        onClick={() => onNavigate(project, '/lineage')}
        title={`进入「${project.name}」谱系`}
        aria-label={`进入「${project.name}」谱系`}
        style={PLAQUE_SURFACE_STYLE}
        className="relative block w-full cursor-pointer bg-card p-4 text-left transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        {/* 主题联动宣纸微光（当前激活家族叠一层克制主色顶晕） */}
        <span
          aria-hidden="true"
          style={isCurrent ? PLAQUE_ACTIVE_GLOW_STYLE : PLAQUE_IDLE_GLOW_STYLE}
          className={`pointer-events-none absolute inset-0 transition-opacity duration-200 ${
            isCurrent ? 'opacity-100' : 'opacity-70 group-hover:opacity-100'
          }`}
        />

        {/* 古籍双栏框线：外粗内细，激活时内外框线与主题主色联动 */}
        <div
          className={`relative border-[1.5px] p-[3px] transition-colors duration-200 ${
            isCurrent
              ? 'border-primary/70'
              : 'border-foreground/45 group-hover:border-foreground/70'
          }`}
        >
          <div
            className={`relative flex h-[360px] items-stretch justify-between border px-3.5 py-5 transition-colors duration-200 ${
              isCurrent
                ? 'border-primary/30'
                : 'border-foreground/20 group-hover:border-foreground/32'
            }`}
          >
            {/* 左列：左下始迁祖 + 朱红堂号方印 */}
            <div className="flex w-8 shrink-0 flex-col items-center justify-end gap-3">
              {ancestorText && (
                <span className="whitespace-nowrap font-serif text-[13px] leading-none tracking-[0.18em] text-muted-foreground transition-colors duration-200 group-hover:text-foreground/80 [writing-mode:vertical-rl]">
                  {ancestorText}
                </span>
              )}
              <PlaqueSeal text={sealText} />
            </div>

            {/* 中列：家族名称竖排大字（绝不折返换行） */}
            <div className="flex min-w-0 flex-1 items-center justify-center px-1">
              <h3
                className={`whitespace-nowrap font-serif font-semibold leading-none text-foreground transition-transform duration-200 group-hover:scale-[1.02] [writing-mode:vertical-rl] ${titleSizeClass}`}
              >
                {project.name}
              </h3>
            </div>

            {/* 右列：右上竖排 郡望 · 堂号 */}
            <div className="flex w-8 shrink-0 flex-col items-center justify-start pt-0.5">
              {eyebrowParts.length > 0 && (
                <span className="whitespace-nowrap font-serif text-[13px] leading-none tracking-[0.18em] text-muted-foreground transition-colors duration-200 group-hover:text-foreground/80 [writing-mode:vertical-rl]">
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
