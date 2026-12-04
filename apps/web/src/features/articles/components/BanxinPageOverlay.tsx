import React from 'react';
import { formatBanxinPageNumber } from '../../books/bookFormat';
import { PAGINATED_SHEET_SPEC } from '../extensions/createArticleExtensions';

export interface BanxinPageOverlayProps {
  pageCount: number;
  bookName: string;
  volumeNo: string;
  articleTitle: string;
  hallName: string;
}

/**
 * Renders 1:1 per-page traditional Chinese double-black-frame fishtail Banxin
 * (版心) + double outer border frames aligned directly over tiptap-pagination-plus
 * sheets so Edit, Preview, and Printed PDF look 100% identical (ADR-0063).
 */
export const BanxinPageOverlay: React.FC<BanxinPageOverlayProps> = ({
  pageCount,
  bookName,
  volumeNo,
  articleTitle,
  hallName,
}) => {
  const safeCount = Math.max(1, pageCount);
  const { pageWidth, pageHeight, pageGap } = PAGINATED_SHEET_SPEC;
  const stride = pageHeight + pageGap;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 z-20 select-none"
      style={{ width: `${pageWidth}px` }}
    >
      {Array.from({ length: safeCount }, (_, idx) => {
        const pageNo = idx + 1;
        const pageCode = formatBanxinPageNumber(pageNo);
        return (
          <div
            key={pageNo}
            data-banxin-page={pageNo}
            style={{
              position: 'absolute',
              top: `${idx * stride}px`,
              left: 0,
              width: `${pageWidth}px`,
              height: `${pageHeight}px`,
              boxSizing: 'border-box',
              padding: '12px 14px 12px 0',
            }}
          >
            <div className="w-full h-full flex border-y-[4px] border-r-[4px] border-l border-double border-[#111827] dark:border-foreground/75 box-border">
              {/* Left 52px Double-Black-Frame Fishtail Banxin Rail */}
              <div
                className="w-[52px] shrink-0 border-r-[1.5px] border-[#111827] dark:border-foreground/75 flex flex-col items-stretch justify-between bg-white dark:bg-card box-border"
                style={{
                  fontFamily:
                    "'Noto Serif SC', 'Songti SC', 'SimSun', serif",
                }}
              >
                {/* Top Black Fishtail Box: Book Name */}
                <div className="bg-[#111827] dark:bg-foreground px-[3px] py-3 min-h-[185px] flex items-center justify-center border-b border-[#111827]">
                  <div
                    className="w-full h-full min-h-[125px] bg-white dark:bg-card flex items-center justify-center py-3 px-0.5"
                    style={{
                      clipPath:
                        'polygon(50% 0%, 100% 10%, 100% 90%, 50% 100%, 0% 90%, 0% 10%)',
                    }}
                  >
                    <span
                      className="text-[19px] font-bold tracking-[4px] text-[#111827] dark:text-foreground leading-none"
                      style={{
                        writingMode: 'vertical-rl',
                        textOrientation: 'upright',
                      }}
                    >
                      {bookName}
                    </span>
                  </div>
                </div>

                {/* Middle: Volume + Article Title + 3-digit Chinese Page Code */}
                <div className="flex-1 flex flex-col items-center justify-between py-4 px-1 min-h-0">
                  <div className="flex flex-col items-center gap-3.5">
                    <span
                      className="text-[17px] font-bold tracking-[3px] text-[#111827] dark:text-foreground leading-none"
                      style={{
                        writingMode: 'vertical-rl',
                        textOrientation: 'upright',
                      }}
                    >
                      {volumeNo}
                    </span>
                    {articleTitle && (
                      <span
                        className="text-[14px] font-medium tracking-[3px] text-[#111827] dark:text-foreground leading-[1.25] max-h-[210px] overflow-hidden"
                        style={{
                          writingMode: 'vertical-rl',
                          textOrientation: 'upright',
                        }}
                      >
                        {articleTitle}
                      </span>
                    )}
                  </div>
                  <span
                    className="text-[12px] tracking-[2px] text-[#111827] dark:text-foreground pb-1"
                    style={{
                      writingMode: 'vertical-rl',
                      textOrientation: 'upright',
                    }}
                  >
                    {pageCode}
                  </span>
                </div>

                {/* Bottom Black Fishtail Box: Hall Name */}
                <div className="bg-[#111827] dark:bg-foreground px-[3px] py-3 min-h-[150px] flex items-center justify-center border-t border-[#111827]">
                  <div
                    className="w-full h-full min-h-[100px] bg-white dark:bg-card flex items-center justify-center py-3 px-0.5"
                    style={{
                      clipPath:
                        'polygon(50% 0%, 100% 10%, 100% 90%, 50% 100%, 0% 90%, 0% 10%)',
                    }}
                  >
                    <span
                      className="text-[19px] font-bold tracking-[4px] text-[#111827] dark:text-foreground leading-none"
                      style={{
                        writingMode: 'vertical-rl',
                        textOrientation: 'upright',
                      }}
                    >
                      {hallName}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
