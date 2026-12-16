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

const HORIZONTAL_META_STYLE: React.CSSProperties = {
  fontFamily: BOOK_FONT_FAMILY,
  fontWeight: 400,
  fontSize: `${COVER_META_STYLE.fontSize}px`,
  letterSpacing: `${COVER_META_STYLE.letterSpacing}px`,
  lineHeight: 1.2,
};

function resolveHorizontalTitleStyle(name: string): React.CSSProperties {
  const len = Array.from(name.trim()).length;
  const fontSize =
    len > 13 ? 24 : len > 9 ? 29 : COVER_TITLE_STYLE.fontSize;
  const letterSpacing =
    len > 13 ? 2 : len > 9 ? 4 : COVER_TITLE_STYLE.letterSpacing;

  return {
    fontFamily: BOOK_FONT_FAMILY,
    fontWeight: 400,
    fontSize: `${fontSize}px`,
    letterSpacing: `${letterSpacing}px`,
    lineHeight: 1.1,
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

  const eyebrowParts = [
    project.junwang?.trim() || null,
    project.hallName && project.hallName.trim() !== project.name.trim()
      ? project.hallName.trim()
      : null,
  ].filter(Boolean) as string[];
  const ancestorText = project.ancestor?.trim() || '';
  const sealText = buildSealText(project.hallName || project.surname);
  const titleStyle = resolveHorizontalTitleStyle(project.name);

  return (
    <article
      data-family-id={project.id}
      data-family-name={project.name}
      data-lineage-count={lineageCount}
      data-document-count={articleCount}
      data-book-count={bookCount}
      data-is-current={String(isCurrent)}
      className="family-card group relative rounded-none shadow-[var(--shadow-card)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-card-hover)]"
    >
      {/* 直角朱红横匾：所有家族卡片样式完全一致，点击直达谱系 */}
      <button
        type="button"
        onClick={() => onNavigate(project, '/lineage')}
        title={`进入「${project.name}」谱系`}
        aria-label={`进入「${project.name}」谱系`}
        className="relative block w-full cursor-pointer rounded-none bg-[linear-gradient(180deg,#A33128_0%,#962A21_100%)] p-2.5 text-left text-[#F7F0E2] transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#F7F0E2]/85 dark:bg-[linear-gradient(180deg,#8D271F_0%,#7F211A_100%)]"
      >
        {/* 谱书同款双栏框线：外 2px 内 1px */}
        <div className="border-2 border-[#F7F0E2]/70 p-[3px] transition-colors duration-200 group-hover:border-[#F7F0E2]/95">
          <div className="relative flex h-[172px] flex-col justify-between overflow-hidden border border-[#F7F0E2]/42 px-5 py-3.5 transition-colors duration-200 group-hover:border-[#F7F0E2]/65">
            {/* 右上：郡望 · 堂号 */}
            <div className="flex min-h-[20px] items-center justify-end">
              {eyebrowParts.length > 0 && (
                <span
                  className="whitespace-nowrap opacity-90"
                  style={HORIZONTAL_META_STYLE}
                >
                  {eyebrowParts.join(' · ')}
                </span>
              )}
            </div>

            {/* 正中：家族名称横排大字（齐伋体 35px / 400 字重，绝不折行） */}
            <div className="flex min-w-0 items-center justify-center px-2">
              <h3
                className="whitespace-nowrap font-normal transition-transform duration-200 group-hover:scale-[1.02]"
                style={titleStyle}
              >
                {project.name}
              </h3>
            </div>

            {/* 左下：朱文方印 + 始迁祖落款 */}
            <div className="flex min-h-[26px] items-center justify-start gap-2.5">
              <VermilionSeal
                sealText={sealText}
                size={26}
                sealBg="#7A1F18"
              />
              {ancestorText && (
                <span
                  className="whitespace-nowrap opacity-90"
                  style={HORIZONTAL_META_STYLE}
                >
                  {ancestorText}
                </span>
              )}
            </div>
          </div>
        </div>
      </button>
    </article>
  );
};
