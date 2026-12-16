import React from 'react';
import {
  formatBanxinPageNumber,
  formatBanxinText,
  formatPageNumberLabel,
  toChineseNumeral,
} from '../bookFormat';
import { getPublicationFontStack } from '@/lib/banxinTypography';
import type {
  BookLayoutConfig,
  BookRecord,
  CompiledPage,
} from '../types';

export const getBookFontStack = getPublicationFontStack;

export interface CompiledPageRendererProps {
  page: CompiledPage;
  book: BookRecord;
  layout: BookLayoutConfig;
  resolvedHall?: string;
  onJumpToPage?: (pageNo: number) => void;
}

export const CompiledPageRenderer: React.FC<CompiledPageRendererProps> = ({
  page,
  book,
  layout,
  resolvedHall,
  onJumpToPage,
}) => {
  const isThread = layout.bindingStyle === 'thread';
  const resolvedBookTitle = book.headerName || book.bookName;
  const resolvedVolume = book.volumeNo || '卷一';
  const hallName = resolvedHall ?? book.hallName ?? '';

  const banxinText = formatBanxinText({
    bookName: resolvedBookTitle,
    volumeNo: resolvedVolume,
    pageNo: page.pageNo,
    hallName,
    showHeaderName: layout.showHeaderName,
    showHallName: layout.showHallName,
    pageNumberStyle: layout.pageNumberStyle,
  });

  const pageCode =
    layout.pageNumberStyle === 'arabic'
      ? String(page.pageNo).padStart(3, '0')
      : formatBanxinPageNumber(page.pageNo);

  const densityClass =
    layout.density === 'loose'
      ? 'text-[14px] leading-[2.05]'
      : layout.density === 'compact'
        ? 'text-[12px] leading-[1.7]'
        : 'text-[13px] leading-[1.9]';

  if (page.type === 'cover') {
    // 封面字段级显示开关（ADR-0100）：缺省视为显示，兼容历史快照。
    const showHall = layout.showCoverHallName !== false;
    const showVolume = layout.showCoverVolume !== false;
    const showEditor = layout.showCoverEditor !== false;
    const showDate = layout.showCoverCompilationDate !== false;
    const eyebrowParts = [
      showHall ? hallName || '家族正谱' : '',
      showVolume ? resolvedVolume : '',
    ].filter(Boolean);
    const editorPart = showEditor ? `${book.editor || '家族编委会'} 编修` : '';
    const datePart = showDate && book.compilationDate ? book.compilationDate : '';
    const metaParts = [editorPart, datePart].filter(Boolean);
    return (
      <div className="flex-1 border-[3px] border-double border-[#2b2118] dark:border-foreground/60 p-10 flex flex-col items-center justify-between text-center">
        {eyebrowParts.length > 0 && (
          <div className="text-[13px] tracking-[0.35em] text-[#6b5c4d] dark:text-muted-foreground">
            {eyebrowParts.join(' · ')}
          </div>
        )}
        <h1
          className="text-[34px] font-bold tracking-[0.28em] py-10"
          style={{
            writingMode: isThread ? 'vertical-rl' : 'horizontal-tb',
          }}
        >
          {book.bookName}
        </h1>
        {metaParts.length > 0 && (
          <div className="text-[13px] tracking-[0.15em] text-[#4b3f35] dark:text-muted-foreground">
            {metaParts.join(' · ')}
          </div>
        )}
      </div>
    );
  }

  const body = (
    <CompiledPageBody
      page={page}
      pageNumberStyle={layout.pageNumberStyle}
      densityClass={densityClass}
      onJumpToPage={onJumpToPage}
    />
  );

  if (isThread) {
    return (
      <div
        className={`flex-1 flex ${
          layout.borderStyle === 'double'
            ? 'border-y-[4px] border-r-[4px] border-l border-double border-[#111827] dark:border-foreground/70'
            : layout.borderStyle === 'single'
              ? 'border border-[#111827] dark:border-foreground/70'
              : ''
        }`}
      >
        <aside
          aria-label="古籍版心"
          title={banxinText}
          className="w-11 border-r border-[#111827] dark:border-foreground/60 flex flex-col items-stretch justify-between bg-white dark:bg-card shrink-0"
        >
          <div className="bg-[#111827] dark:bg-foreground px-1 py-3 min-h-[155px] flex items-center justify-center">
            <div
              className="w-full h-full min-h-[115px] bg-white dark:bg-card flex items-center justify-center py-2.5"
              style={{
                clipPath:
                  'polygon(50% 0%, 100% 10%, 100% 90%, 50% 100%, 0% 90%, 0% 10%)',
              }}
            >
              <span
                className="text-[15px] font-bold tracking-[0.2em] text-[#111827] dark:text-foreground leading-none"
                style={{
                  writingMode: 'vertical-rl',
                  textOrientation: 'upright',
                }}
              >
                {layout.showHeaderName ? resolvedBookTitle : ''}
              </span>
            </div>
          </div>

          <div className="flex-1 flex flex-col items-center justify-between py-3.5 px-1">
            <div className="flex flex-col items-center gap-2.5">
              <span
                className="text-[14px] font-bold tracking-[0.18em] text-[#111827] dark:text-foreground"
                style={{
                  writingMode: 'vertical-rl',
                  textOrientation: 'upright',
                }}
              >
                {layout.showHeaderName ? resolvedVolume : ''}
              </span>
              {(page.title || page.eyebrowTitle) && (
                <span
                  className="text-[12px] font-medium tracking-[0.18em] text-[#111827] dark:text-foreground max-h-[150px] overflow-hidden"
                  style={{
                    writingMode: 'vertical-rl',
                    textOrientation: 'upright',
                    fontFamily: "'Noto Serif SC', 'Songti SC', 'SimSun', serif",
                  }}
                >
                  {page.title || page.eyebrowTitle}
                </span>
              )}
            </div>
            <span
              className="text-[11px] tracking-[0.15em] text-[#111827] dark:text-foreground"
              style={{
                writingMode: 'vertical-rl',
                textOrientation: 'upright',
              }}
            >
              {pageCode}
            </span>
          </div>

          <div className="bg-[#111827] dark:bg-foreground px-1 py-3 min-h-[125px] flex items-center justify-center">
            <div
              className="w-full h-full min-h-[92px] bg-white dark:bg-card flex items-center justify-center py-2"
              style={{
                clipPath:
                  'polygon(50% 0%, 100% 10%, 100% 90%, 50% 100%, 0% 90%, 0% 10%)',
              }}
            >
              <span
                className="text-[15px] font-bold tracking-[0.2em] text-[#111827] dark:text-foreground leading-none"
                style={{
                  writingMode: 'vertical-rl',
                  textOrientation: 'upright',
                }}
              >
                {layout.showHallName ? hallName : ''}
              </span>
            </div>
          </div>
        </aside>

        <div className="flex-1 p-6 min-w-0">{body}</div>
      </div>
    );
  }

  return (
    <div
      className={`flex-1 flex flex-col p-6 ${
        layout.borderStyle === 'double'
          ? 'border-[3px] border-double border-[#2b2118] dark:border-foreground/60'
          : layout.borderStyle === 'single'
            ? 'border border-[#2b2118] dark:border-foreground/60'
            : ''
      }`}
    >
      <div className="flex items-center justify-between text-[11px] text-[#6b5c4d] dark:text-muted-foreground border-b border-current/30 pb-2 mb-4">
        <span>
          {layout.showHeaderName ? `${resolvedBookTitle} ${resolvedVolume}` : ''}
        </span>
        <span>{page.eyebrowTitle}</span>
        <span>{layout.showHallName ? hallName : ''}</span>
      </div>
      <div className="flex-1">{body}</div>
      <div className="text-center text-[11px] text-[#6b5c4d] dark:text-muted-foreground pt-3 mt-3 border-t border-current/15">
        {formatPageNumberLabel(page.pageNo, layout.pageNumberStyle)}
      </div>
    </div>
  );
};

const CompiledPageBody: React.FC<{
  page: CompiledPage;
  pageNumberStyle: 'chinese' | 'arabic';
  densityClass: string;
  onJumpToPage?: (pageNo: number) => void;
}> = ({ page, pageNumberStyle, densityClass, onJumpToPage }) => {
  if (page.type === 'toc') {
    const entries = page.tocEntries || [];
    return (
      <div>
        <h2 className="text-[18px] font-bold border-b border-current/40 pb-2 mb-4">
          谱书总目
        </h2>
        {entries.length === 0 ? (
          <p className="text-[13px] opacity-60">
            在目录编排中添加谱文或谱系后，此处自动生成页码总目。
          </p>
        ) : (
          <div className="space-y-1.5 text-[13px]">
            {entries.map((entry, idx) => {
              const rowContent = (
                <>
                  <span className="truncate">
                    {entry.sectionLabel && entry.level === 1
                      ? `[${entry.sectionLabel}] `
                      : ''}
                    {entry.title}
                  </span>
                  <span className="tabular-nums shrink-0 ml-3">
                    {formatPageNumberLabel(entry.pageNo, pageNumberStyle)}
                  </span>
                </>
              );

              if (onJumpToPage) {
                return (
                  <button
                    key={`${entry.title}-${entry.pageNo}-${idx}`}
                    type="button"
                    onClick={() => onJumpToPage(entry.pageNo)}
                    style={{ paddingLeft: entry.level === 2 ? '18px' : '0' }}
                    className="w-full flex items-center justify-between py-1 border-b border-dashed border-current/20 hover:text-primary transition-colors text-left cursor-pointer"
                  >
                    {rowContent}
                  </button>
                );
              }

              return (
                <div
                  key={`${entry.title}-${entry.pageNo}-${idx}`}
                  style={{ paddingLeft: entry.level === 2 ? '18px' : '0' }}
                  className="flex items-center justify-between py-1 border-b border-dashed border-current/20"
                >
                  {rowContent}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (page.type === 'article') {
    return (
      <div>
        <h2 className="text-[18px] font-bold mb-1.5">{page.title || ''}</h2>
        {page.author && (
          <div className="text-[12px] opacity-70 mb-3">{page.author}</div>
        )}
        <div
          className={`${densityClass} space-y-2 [&_p]:indent-6`}
          dangerouslySetInnerHTML={{ __html: page.contentHtml || '' }}
        />
      </div>
    );
  }

  if (page.type === 'lineage_index') {
    const rows = page.indexRows || [];
    return (
      <div>
        <h2 className="text-[17px] font-bold mb-3">
          {page.title || '族丁检索表'}
        </h2>
        <table className="w-full border-collapse text-[12px]">
          <thead>
            <tr className="border-b border-current/50">
              <th className="text-left py-1.5">世次</th>
              <th className="text-left py-1.5">谱名</th>
              <th className="text-left py-1.5">父讳</th>
              <th className="text-right py-1.5">页码</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={`${r.name}-${i}`} className="border-b border-current/15">
                <td className="py-1">第{toChineseNumeral(r.generation)}世</td>
                <td className="py-1 font-semibold">{r.name}</td>
                <td className="py-1">{r.fatherName}</td>
                <td className="py-1 text-right tabular-nums">
                  {onJumpToPage ? (
                    <button
                      type="button"
                      onClick={() => onJumpToPage(r.pageRef)}
                      className="text-primary hover:underline cursor-pointer"
                    >
                      {formatPageNumberLabel(r.pageRef, pageNumberStyle)}
                    </button>
                  ) : (
                    `P.${r.pageRef}`
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (page.type === 'lineage_tree') {
    const items = page.treePersons || [];
    const minGen = items.reduce(
      (min, tp) => Math.min(min, tp.generation),
      items[0]?.generation || 1,
    );
    return (
      <div>
        <h2 className="text-[17px] font-bold mb-3">{page.title || '吊线图'}</h2>
        <div className="space-y-1 text-[12px]">
          {items.map((tp, i) => (
            <div
              key={`${tp.id}-${i}`}
              style={{
                marginLeft: `${Math.max(0, (tp.generation - minGen) * 14)}px`,
              }}
            >
              <span className="text-[#8c2d25] dark:text-primary">
                [{toChineseNumeral(tp.generation)}世]
              </span>{' '}
              <strong>{tp.name}</strong> {tp.rank ? `(${tp.rank})` : ''}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (page.type === 'lineage_table') {
    const items = page.lineageEntries || [];
    return (
      <div>
        <h2 className="text-[17px] font-bold mb-3">{page.title || '谱系表'}</h2>
        <div className="space-y-2.5">
          {items.map((e) => (
            <div
              key={e.id}
              className="pb-2 border-b border-dashed border-current/20"
            >
              <div className="font-bold text-[13px]">
                [第{toChineseNumeral(e.generation)}世] {e.name}{' '}
                {e.fatherName ? `（${e.fatherName}之子）` : ''}
              </div>
              <div className="text-[12px] opacity-80 mt-0.5 leading-relaxed">
                {e.summaryText}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return null;
};
