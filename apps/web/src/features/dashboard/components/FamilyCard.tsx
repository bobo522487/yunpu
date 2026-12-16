import React from 'react';
import { VermilionSeal } from '@/features/books/components/FrontMatterArtwork';
import {
  buildSealText,
  DEFAULT_FRONT_MATTER_FIELD_STYLES,
  getFrontMatterFontStack,
} from '@/features/books/domain/bookCover';
import type { ProjectRecord } from '../api';

export type FamilyCardSubPath = '/lineage' | '/articles' | '/books' | '/settings';

export interface FamilyCardProps {
  project: ProjectRecord;
  isCurrent: boolean;
  onNavigate: (project: ProjectRecord, subPath: FamilyCardSubPath) => void;
}

const BOOK_FONT_FAMILY = getFrontMatterFontStack('qijic');
const COVER_TITLE_STYLE = DEFAULT_FRONT_MATTER_FIELD_STYLES['cover.title'];
const COVER_META_STYLE = DEFAULT_FRONT_MATTER_FIELD_STYLES['cover.junwang'];

/**
 * 主题邻近色题签底面：与页面 --background 保持明显明度差（ΔL ≥ 0.10），避免融进浅色/暗色底板。
 * - 默认冷色预设：浅色呈清雅天青玉纸，暗色呈深黛青墨纸
 * - 暖阳暮色预设：浅色呈温润古宣缃纸，暗色呈深檀琥珀纸
 */
const PLAQUE_SURFACE_STYLE: React.CSSProperties = {
  backgroundColor: 'color-mix(in oklch, var(--accent) 88%, var(--primary) 12%)',
  backgroundImage:
    'linear-gradient(180deg, color-mix(in oklch, var(--accent) 92%, var(--primary) 8%) 0%, color-mix(in oklch, var(--accent) 84%, var(--primary) 16%) 100%)',
};

const VERTICAL_META_STYLE: React.CSSProperties = {
  fontFamily: BOOK_FONT_FAMILY,
  fontWeight: 400,
  fontSize: `${COVER_META_STYLE.fontSize}px`,
  letterSpacing: `${COVER_META_STYLE.letterSpacing}px`,
  lineHeight: 1.15,
  writingMode: 'vertical-rl',
  textOrientation: 'upright',
};

function resolveTitleTypography(name: string): React.CSSProperties {
  const len = Array.from(name.trim()).length;
  const fontSize =
    len > 11 ? 24 : len > 8 ? 29 : COVER_TITLE_STYLE.fontSize;
  const letterSpacing =
    len > 11 ? 2 : len > 8 ? 3 : COVER_TITLE_STYLE.letterSpacing;

  return {
    fontFamily: BOOK_FONT_FAMILY,
    fontWeight: 400,
    fontSize: `${fontSize}px`,
    letterSpacing: `${letterSpacing}px`,
    lineHeight: 1,
    writingMode: 'vertical-rl',
    textOrientation: 'upright',
  };
}

export const FamilyCard: React.FC<FamilyCardProps> = ({
  project,
  isCurrent,
  onNavigate,
}) => {
  const lineageCount = project.lineageCount ?? 0;
  const articleCount = project.articleCount ?? 0;
  const bookCount = project.bookCount ?? 0;

  const junwangText = project.junwang?.trim() || '';
  const hallText =
    project.hallName && project.hallName.trim() !== project.name.trim()
      ? project.hallName.trim()
      : '';
  const ancestorText = project.ancestor?.trim() || '';
  const sealText = buildSealText(project.hallName || project.surname);
  const titleStyle = resolveTitleTypography(project.name);

  return (
    <article
      data-family-id={project.id}
      data-family-name={project.name}
      data-lineage-count={lineageCount}
      data-document-count={articleCount}
      data-book-count={bookCount}
      data-is-current={String(isCurrent)}
      className={`family-card group relative overflow-hidden rounded-xl transition-all duration-200 hover:-translate-y-0.5 ${
        isCurrent
          ? 'ring-2 ring-primary/70 shadow-[var(--shadow-card-hover)]'
          : 'shadow-[var(--shadow-card)] hover:ring-1 hover:ring-primary/45 hover:shadow-[var(--shadow-card-hover)]'
      }`}
    >
      {/* 复刻谱书封面双线题签：整卡点击直达谱系 */}
      <button
        type="button"
        onClick={() => onNavigate(project, '/lineage')}
        title={`进入「${project.name}」谱系`}
        aria-label={`进入「${project.name}」谱系`}
        style={PLAQUE_SURFACE_STYLE}
        className="relative block w-full cursor-pointer p-2.5 text-left text-foreground transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        {/* 谱书同款双栏框线：外 2px 内 1px */}
        <div
          className={`border-2 p-[3px] transition-colors duration-200 ${
            isCurrent
              ? 'border-primary'
              : 'border-foreground/75 group-hover:border-foreground'
          }`}
        >
          <div
            className={`relative flex h-[380px] flex-row-reverse items-stretch justify-between overflow-hidden border px-3 py-4 transition-colors duration-200 ${
              isCurrent
                ? 'border-primary/60'
                : 'border-foreground/50 group-hover:border-foreground/75'
            }`}
          >
            {/* 右列：右上竖排 郡望 · 堂号 */}
            <div className="flex h-full w-6 shrink-0 flex-col items-center justify-start">
              {(junwangText || hallText) && (
                <div
                  className="flex flex-row items-center whitespace-nowrap opacity-90"
                  style={VERTICAL_META_STYLE}
                >
                  {junwangText && <span>{junwangText}</span>}
                  {junwangText && hallText && (
                    <span className="my-1 opacity-80">·</span>
                  )}
                  {hallText && <span>{hallText}</span>}
                </div>
              )}
            </div>

            {/* 中列：家族名称竖排大字（严格遵循谱书 cover.title 齐伋体 35px / 400 字重） */}
            <div className="flex h-full min-w-0 flex-1 items-center justify-center px-0.5">
              <h3
                className="whitespace-nowrap font-normal leading-none transition-transform duration-200 group-hover:scale-[1.02]"
                style={titleStyle}
              >
                {project.name}
              </h3>
            </div>

            {/* 左列：左下始迁祖 + 谱书同款朱文方印 */}
            <div className="flex h-full w-7 shrink-0 flex-col items-center justify-end gap-2.5">
              {ancestorText && (
                <span
                  className="whitespace-nowrap opacity-90"
                  style={VERTICAL_META_STYLE}
                >
                  {ancestorText}
                </span>
              )}
              <VermilionSeal sealText={sealText} size={26} />
            </div>
          </div>
        </div>
      </button>
    </article>
  );
};
