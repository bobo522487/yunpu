import React from 'react';
import {
  resolveArticlePageLayoutMetrics,
  resolveIndexPageLayout,
  type PageBodyRenderScene,
} from '../domain/bookPageScene';
import {
  EDITOR_CSS_PX_PER_MM,
  formatVerticalTocPageNo,
  mapVerticalPunctuation,
  mapVerticalRegisterPunctuation,
  resolveRegisterTypography,
  VERTICAL_MIN_COL_PITCH_RATIO,
} from '../domain/bookTypesettingEngine';
import {
  computeEulerTypographyPx,
  EULER_CHAR_STEP_RATIO,
} from '../domain/eulerRegisterLayout';
import type { BookLayoutConfig } from '../types';
import { CompiledCanvasPageBody } from './CompiledCanvasPageBody';
import { CompiledLineageTreeBody } from './CompiledLineageTreeBody';
import { GenerationTitlePlaque } from './GenerationTitlePlaque';

export interface ArticlePreviewRenderContext {
  layout: BookLayoutConfig;
  editorContentWidth: number;
  editorContentHeight: number;
  scale: number;
}

export interface RegisterPreviewRenderContext {
  layout: BookLayoutConfig;
  pxPerMm: number;
  contentHeightPx: number;
}

const VERTICAL_ARTICLE_PROSE_CLASSNAME =
  "break-words [&_p]:m-0 [&_p]:indent-[2em] [&_p]:leading-[inherit] [&_li]:leading-[inherit] [&_p[data-cont='1']]:indent-0 [&_p[data-spacer='1']]:indent-0 [&_p[data-spacer='1']]:min-w-[1em] [&_p[style*='text-indent: 0']]:indent-0 [&_p[style*='text-indent:0']]:indent-0 [&_p[style*='center']]:indent-0 [&_p[style*='right']]:indent-0 [&_h1]:font-[var(--pv-h1-font)] [&_h1]:text-[length:var(--pv-h1-size)] [&_h1]:font-bold [&_h1]:indent-0 [&_h1]:my-0 [&_h1]:mx-[0.55em] [&_h2]:font-[var(--pv-h2-font)] [&_h2]:text-[length:var(--pv-h2-size)] [&_h2]:font-bold [&_h2]:indent-0 [&_h2]:my-0 [&_h2]:mx-[0.55em] [&_h3]:font-[var(--pv-h3-font)] [&_h3]:text-[length:var(--pv-h3-size)] [&_h3]:font-bold [&_h3]:indent-0 [&_h3]:my-0 [&_h3]:mx-[0.55em] [&_ul]:list-disc [&_ul]:pt-[1.4em] [&_ul]:mx-[0.45em] [&_ol]:list-decimal [&_ol]:pt-[1.4em] [&_ol]:mx-[0.45em] [&_li]:m-0 [&_li_p]:indent-0 [&_li_p]:m-0 [&_blockquote]:mx-[0.6em] [&_blockquote]:pt-[2em] [&_blockquote]:pr-[0.65em] [&_blockquote]:border-r-2 [&_blockquote]:border-[#8f3a2b] [&_blockquote]:text-[#4a423a] [&_blockquote_p]:indent-0 [&_blockquote_p]:m-0 [&_figure]:[writing-mode:horizontal-tb] [&_figure]:[text-orientation:initial] [&_figure]:my-0 [&_figure]:mx-[0.6em] [&_figure]:h-full [&_figure]:[width:calc(var(--pv-v-width,100%)*var(--puwen-fig-w-pct,70)/100)] [&_figure]:[max-width:calc(var(--pv-v-width,100%)*0.9)] [&_figure]:[max-height:var(--pv-v-height,100%)] [&_figure]:flex [&_figure]:flex-col [&_figure]:items-center [&_figure]:justify-center [&_figure]:overflow-hidden [&_figure]:box-border [&_figure_img]:!w-full [&_figure_img]:max-w-full [&_figure_img]:[max-height:calc(var(--pv-v-height,100%)-24px)] [&_figure_img]:!h-auto [&_figure_img]:object-contain [&_figure_img]:block [&_img]:max-w-full [&_img]:max-h-full [&_img]:h-auto [&_img]:object-contain [&_figcaption]:[writing-mode:horizontal-tb] [&_figcaption]:text-center [&_figcaption]:text-[0.8em] [&_figcaption]:opacity-75 [&_figcaption]:mt-1 [&_table]:[writing-mode:horizontal-tb] [&_table]:[text-orientation:initial] [&_table]:my-auto [&_table]:mx-[0.6em] [&_table]:border-collapse [&_table]:text-[0.84em] [&_table]:max-w-full [&_th]:border [&_th]:border-[#7c746a] [&_th]:bg-[#f3efe6] [&_th]:px-2 [&_th]:py-1.5 [&_th]:font-bold [&_td]:border [&_td]:border-[#7c746a] [&_td]:px-2 [&_td]:py-1.5 [&_hr]:border-0 [&_hr]:border-r [&_hr]:border-[#9b948c] [&_hr]:mx-[0.6em] [&_hr]:h-full [&_hr]:w-0";

export const CompiledPageBody: React.FC<{
  body: PageBodyRenderScene;
  pageNumberStyle: 'chinese' | 'arabic';
  densityClass: string;
  articleRenderContext?: ArticlePreviewRenderContext;
  registerRenderContext?: RegisterPreviewRenderContext;
  onJumpToPage?: (pageNo: number) => void;
}> = ({
  body,
  pageNumberStyle,
  densityClass,
  articleRenderContext,
  registerRenderContext,
  onJumpToPage,
}) => {
  if (body.kind === 'canvas_page') {
    return <CompiledCanvasPageBody body={body} />;
  }

  if (body.kind === 'toc') {
    const entries = body.entries;
    const isVertical = body.direction === 'vertical';
    const tocTypo = body.typography;
    const showPageNumbers = body.format?.showPageNumbers !== false;
    const leaderStyle = showPageNumbers
      ? (body.format?.leaderStyle ?? 'dotted')
      : 'none';
    const leaderBorderStyle =
      leaderStyle === 'dashed'
        ? 'border-dashed'
        : leaderStyle === 'solid'
          ? 'border-solid'
          : 'border-dotted';
    const titleStyle: React.CSSProperties = tocTypo
      ? {
          fontFamily: tocTypo.title.fontStack,
          fontSize: `${tocTypo.title.fontSizePt}px`,
        }
      : {};
    const chapterStyle: React.CSSProperties = tocTypo
      ? {
          fontFamily: tocTypo.chapter.fontStack,
          fontSize: `${tocTypo.chapter.fontSizePt}px`,
        }
      : {};
    const entryStyle: React.CSSProperties = tocTypo
      ? {
          fontFamily: tocTypo.entry.fontStack,
          fontSize: `${tocTypo.entry.fontSizePt}px`,
        }
      : {};

    if (isVertical) {
      return (
        <div
          className="h-full px-2 py-2.5 flex flex-row-reverse items-stretch overflow-hidden"
          data-toc-direction="vertical"
          data-toc-leader={leaderStyle}
        >
          {body.heading ? (
            <div className="w-[42px] shrink-0 ml-2.5 flex flex-col items-center pt-[18%]">
              <h2
                className="text-[17px] font-medium tracking-[0.3em] leading-[1.2] text-[#1c1815]"
                style={{
                  writingMode: 'vertical-rl',
                  textOrientation: 'mixed',
                  ...titleStyle,
                }}
              >
                {mapVerticalPunctuation(body.heading)}
              </h2>
            </div>
          ) : null}
          {entries.length === 0 ? (
            <div className="flex-1 flex items-center justify-center">
              <p className="text-[13px] opacity-60">
                在目录编排中添加谱文或世系后，此处自动生成页码总目。
              </p>
            </div>
          ) : (
            <div className="flex-1 min-w-0 h-full flex flex-row-reverse items-stretch gap-x-1.5 overflow-hidden">
              {entries.map((entry) => {
                const isVolume = entry.level === 1;
                const indentMm = entry.indentMm ?? 0;
                const vPageLabel =
                  entry.verticalPageLabel ??
                  formatVerticalTocPageNo(entry.pageNo, pageNumberStyle);
                const colContent = (
                  <>
                    <span
                      className={`shrink-0 overflow-hidden text-[12px] leading-[1.22] tracking-[0.06em] ${
                        isVolume
                          ? 'font-semibold text-[#1c1815]'
                          : 'font-normal text-[#2c2724]'
                      }`}
                      style={{
                        writingMode: 'vertical-rl',
                        textOrientation: 'mixed',
                        paddingTop: indentMm > 0 ? `${indentMm}mm` : undefined,
                        ...(isVolume ? chapterStyle : entryStyle),
                      }}
                    >
                      {mapVerticalPunctuation(entry.title)}
                    </span>
                    {showPageNumbers ? (
                      <>
                        {leaderStyle !== 'none' ? (
                          <span
                            className={`flex-1 min-h-[10px] my-2 border-l ${leaderBorderStyle} border-[#6b635b]/80`}
                            aria-hidden="true"
                          />
                        ) : (
                          <span className="flex-1 min-h-[10px]" aria-hidden="true" />
                        )}
                        <span
                          className="shrink-0 text-[11.5px] text-[#3a332d] leading-[1.18] tracking-[0.08em] tabular-nums"
                          style={{
                            writingMode: 'vertical-rl',
                            textOrientation: 'mixed',
                            ...entryStyle,
                          }}
                        >
                          {mapVerticalPunctuation(vPageLabel)}
                        </span>
                      </>
                    ) : null}
                  </>
                );

                if (onJumpToPage) {
                  return (
                    <button
                      key={entry.key}
                      type="button"
                      onClick={() => onJumpToPage(entry.pageNo)}
                      className="flex flex-col items-center h-full min-w-0 flex-1 max-w-[28px] py-0.5 hover:text-primary transition-colors cursor-pointer"
                    >
                      {colContent}
                    </button>
                  );
                }

                return (
                  <div
                    key={entry.key}
                    className="flex flex-col items-center h-full min-w-0 flex-1 max-w-[28px] py-0.5"
                  >
                    {colContent}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="h-full flex flex-col" data-toc-leader={leaderStyle}>
        {body.heading ? (
          <h2
            style={titleStyle}
            className={`text-[17px] font-bold pb-2 mb-3 ${
              body.isModernStyle ? 'text-center' : 'border-b border-current/40'
            }`}
          >
            {body.heading}
          </h2>
        ) : null}
        {entries.length === 0 ? (
          <p className="text-[13px] opacity-60">
            在目录编排中添加谱文或世系后，此处自动生成页码总目。
          </p>
        ) : (
          <div className="space-y-1.5 text-[13px]">
            {entries.map((entry) => {
              const isVolume = entry.level === 1;
              const indentMm = entry.indentMm ?? 0;
              const rowContent = (
                <>
                  <span
                    className={`truncate ${isVolume ? 'font-semibold' : 'font-normal'}`}
                    style={isVolume ? chapterStyle : entryStyle}
                  >
                    {entry.title}
                  </span>
                  {showPageNumbers ? (
                    <>
                      {leaderStyle !== 'none' ? (
                        <span
                          className={`flex-1 mx-2 border-b ${leaderBorderStyle} border-current/30 translate-y-[-2px]`}
                          aria-hidden="true"
                        />
                      ) : (
                        <span className="flex-1" aria-hidden="true" />
                      )}
                      <span
                        className="tabular-nums shrink-0"
                        style={entryStyle}
                      >
                        {entry.pageNumberLabel}
                      </span>
                    </>
                  ) : null}
                </>
              );

              if (onJumpToPage) {
                return (
                  <button
                    key={entry.key}
                    type="button"
                    onClick={() => onJumpToPage(entry.pageNo)}
                    style={{
                      paddingLeft: indentMm > 0 ? `${indentMm}mm` : '0',
                    }}
                    className="w-full flex items-center py-1 hover:text-primary transition-colors text-left cursor-pointer"
                  >
                    {rowContent}
                  </button>
                );
              }

              return (
                <div
                  key={entry.key}
                  style={{
                    paddingLeft: indentMm > 0 ? `${indentMm}mm` : '0',
                  }}
                  className="flex items-center py-1"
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

  if (body.kind === 'article') {
    const isVerticalArticle = body.writingDirection === 'vertical';
    if (articleRenderContext) {
      const { layout, editorContentWidth, editorContentHeight, scale } =
        articleRenderContext;
      const { metrics, headerMetrics } = resolveArticlePageLayoutMetrics(
        body,
        layout,
        EDITOR_CSS_PX_PER_MM,
      );
      const { titleBottomPx, authorBottomPx } = headerMetrics;
      const scaledHeightPx = Math.floor(editorContentHeight * scale);
      const scaledWidthPx = Math.floor(editorContentWidth * scale);
      const headingCssVars = {
        '--pv-h1-font': metrics.headingFontFamilies.h1,
        '--pv-h2-font': metrics.headingFontFamilies.h2,
        '--pv-h3-font': metrics.headingFontFamilies.h3,
        '--pv-h1-size': `${metrics.headingSizePx.h1}px`,
        '--pv-h2-size': `${metrics.headingSizePx.h2}px`,
        '--pv-h3-size': `${metrics.headingSizePx.h3}px`,
      } as React.CSSProperties;

      if (metrics.isVertical) {
        const { verticalLineHeight, headerTrailingGap: headerTrailingGapPx } =
          headerMetrics;
        return (
          <div
            data-article-physical-preview="true"
            data-article-writing-direction="vertical"
            style={{
              width: `${scaledWidthPx}px`,
              height: `${scaledHeightPx}px`,
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${editorContentWidth}px`,
                height: `${editorContentHeight}px`,
                paddingTop: 0,
                paddingBottom: 0,
                boxSizing: 'border-box',
                writingMode: 'vertical-rl',
                textOrientation: 'mixed',
                textSpacingTrim: 'normal',
                fontFamily: metrics.font,
                fontSize: `${metrics.bodyFont}px`,
                lineHeight: verticalLineHeight,
                letterSpacing: '0.08em',
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
                ...headingCssVars,
                '--pv-v-width': `${editorContentWidth}px`,
                '--pv-v-height': `${Math.max(120, editorContentHeight - 16)}px`,
              } as React.CSSProperties}
            >
              {body.visibleTitle && (
                <h2
                  style={{
                    fontFamily: metrics.headingFont,
                    fontSize: `${metrics.titleFont}px`,
                    lineHeight: verticalLineHeight,
                    margin: 0,
                    marginLeft: body.visibleAuthor
                      ? 0
                      : `${headerTrailingGapPx}px`,
                  }}
                  className="font-bold indent-0"
                >
                  {body.visibleTitle}
                </h2>
              )}
              {body.visibleAuthor && (
                <div
                  style={{
                    fontSize: `${metrics.authorFont}px`,
                    lineHeight: verticalLineHeight,
                    paddingTop: '2em',
                    marginLeft: `${headerTrailingGapPx}px`,
                  }}
                  className="opacity-70 indent-0"
                >
                  {body.visibleAuthor}
                </div>
              )}
              <div
                className={`${VERTICAL_ARTICLE_PROSE_CLASSNAME} ${
                  body.suppressTitle
                    ? '[&_h1:first-child]:indent-0 [&_h1:first-child]:mr-0 [&_h1:first-child]:ml-[0.65em] [&_h2:first-child]:indent-0 [&_h2:first-child]:mr-0 [&_h2:first-child]:ml-[0.65em]'
                    : ''
                }`}
                dangerouslySetInnerHTML={{ __html: body.normalizedHtml }}
              />
            </div>
          </div>
        );
      }

      return (
        <div
          data-article-physical-preview="true"
          data-article-writing-direction="horizontal"
          style={{
            width: `${scaledWidthPx}px`,
            height: `${scaledHeightPx}px`,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${editorContentWidth}px`,
              paddingTop: 0,
              fontFamily: metrics.font,
              fontSize: `${metrics.bodyFont}px`,
              lineHeight: metrics.lineRatio,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
              ...headingCssVars,
            } as React.CSSProperties}
          >
            {body.visibleTitle && (
              <h2
                style={{
                  fontFamily: metrics.headingFont,
                  fontSize: `${metrics.titleFont}px`,
                  lineHeight: 1.4,
                  marginTop: 0,
                  marginBottom: `${titleBottomPx}px`,
                }}
                className={`font-bold ${body.isModernCenter ? 'text-center' : ''}`}
              >
                {body.visibleTitle}
              </h2>
            )}
            {body.visibleAuthor && (
              <div
                style={{
                  fontSize: `${metrics.authorFont}px`,
                  lineHeight: 1.4,
                  marginBottom: `${authorBottomPx}px`,
                }}
                className={`opacity-70 ${body.isModernCenter ? 'text-center' : ''}`}
              >
                {body.visibleAuthor}
              </div>
            )}
            <div
              className={`break-words [&_p]:mt-0 [&_p]:mb-[0.4em] [&_p]:indent-[2em] [&_p]:leading-[inherit] [&_li]:leading-[inherit] [&_p[data-cont='1']]:indent-0 [&_p[data-spacer='1']]:indent-0 [&_p[data-spacer='1']]:min-h-[1.5em] [&_p[style*='text-indent: 0']]:indent-0 [&_p[style*='text-indent:0']]:indent-0 [&_p[style*='center']]:indent-0 [&_p[style*='right']]:indent-0 [&_h1]:font-[var(--pv-h1-font)] [&_h1]:text-[length:var(--pv-h1-size)] [&_h1]:font-bold [&_h1]:leading-[1.4] [&_h1]:mt-[0.5em] [&_h1]:mb-[0.35em] [&_h1:first-child]:mt-0 [&_h2]:font-[var(--pv-h2-font)] [&_h2]:text-[length:var(--pv-h2-size)] [&_h2]:font-bold [&_h2]:leading-[1.4] [&_h2]:mt-[0.5em] [&_h2]:mb-[0.35em] [&_h2:first-child]:mt-0 [&_h3]:font-[var(--pv-h3-font)] [&_h3]:text-[length:var(--pv-h3-size)] [&_h3]:font-bold [&_h3]:leading-[1.4] [&_h3]:mt-[0.5em] [&_h3]:mb-[0.35em] [&_h3:first-child]:mt-0 [&_ul]:list-disc [&_ul]:pl-[1.6em] [&_ul]:my-[0.4em] [&_ol]:list-decimal [&_ol]:pl-[1.6em] [&_ol]:my-[0.4em] [&_li_p]:indent-0 [&_li_p]:my-[0.15em] [&_table]:w-full [&_table]:border-collapse [&_table]:my-[0.4em] [&_table]:text-[0.84em] [&_th]:border [&_th]:border-[#7c746a] [&_th]:bg-[#f3efe6] [&_th]:px-2 [&_th]:py-1.5 [&_th]:font-bold [&_td]:border [&_td]:border-[#7c746a] [&_td]:px-2 [&_td]:py-1.5 [&_figure]:my-[0.6em] [&_figure]:flex [&_figure]:flex-col [&_figure]:items-center [&_figure[data-align='left']]:items-start [&_figure[data-align='right']]:items-end [&_img]:max-w-full [&_img]:h-auto [&_img]:object-contain [&_figcaption]:text-[0.8em] [&_figcaption]:opacity-75 [&_figcaption]:mt-1 [&_blockquote]:my-[0.4em] [&_blockquote]:pl-[0.95em] [&_blockquote]:py-[0.48em] [&_blockquote]:border-l-2 [&_blockquote]:border-[#b8b0a4] [&_blockquote]:text-[#5c544d] [&_blockquote_p]:indent-0 [&_hr]:border-t [&_hr]:border-[#b8b0a4] [&_hr]:my-[0.45em] ${
                body.suppressTitle
                  ? '[&_h1:first-child]:mt-0 [&_h1:first-child]:text-center [&_h1:first-child]:font-[var(--pv-h1-font)] [&_h1:first-child]:text-[length:var(--pv-h1-size)] [&_h1:first-child]:font-bold [&_h1:first-child]:mb-[0.75em] [&_h2:first-child]:mt-0 [&_h2:first-child]:text-center [&_h2:first-child]:font-[var(--pv-h1-font)] [&_h2:first-child]:text-[length:var(--pv-h1-size)] [&_h2:first-child]:font-bold [&_h2:first-child]:mb-[0.75em]'
                  : ''
              }`}
              dangerouslySetInnerHTML={{ __html: body.normalizedHtml }}
            />
          </div>
        </div>
      );
    }

    if (isVerticalArticle) {
      return (
        <div
          data-article-writing-direction="vertical"
          className="h-full w-full overflow-hidden"
          style={{
            writingMode: 'vertical-rl',
            textOrientation: 'mixed',
            lineHeight: VERTICAL_MIN_COL_PITCH_RATIO,
            letterSpacing: '0.08em',
            '--pv-h1-font': 'inherit',
            '--pv-h2-font': 'inherit',
            '--pv-h3-font': 'inherit',
            '--pv-h1-size': '16px',
            '--pv-h2-size': '14.5px',
            '--pv-h3-size': '13.5px',
          } as React.CSSProperties}
        >
          {body.visibleTitle && (
            <h2 className="text-[16px] font-bold m-0 ml-3 indent-0">
              {body.visibleTitle}
            </h2>
          )}
          {body.visibleAuthor && (
            <div className="text-[12px] opacity-70 pt-[2em] ml-3 indent-0">
              {body.visibleAuthor}
            </div>
          )}
          <div
            className={`${densityClass} ${VERTICAL_ARTICLE_PROSE_CLASSNAME}`}
            dangerouslySetInnerHTML={{ __html: body.normalizedHtml }}
          />
        </div>
      );
    }

    return (
      <div data-article-writing-direction="horizontal">
        {body.visibleTitle && (
          <h2
            className={`text-[16px] font-bold mb-2 ${
              body.isModernCenter ? 'text-center' : ''
            }`}
          >
            {body.visibleTitle}
          </h2>
        )}
        {body.visibleAuthor && (
          <div
            className={`text-[12px] opacity-70 mb-3 ${
              body.isModernCenter ? 'text-center' : ''
            }`}
          >
            {body.visibleAuthor}
          </div>
        )}
        <div
          className={`${densityClass} space-y-2 [&_p]:indent-6 [&_p]:leading-[inherit] [&_li]:leading-[inherit] [&_p[data-cont='1']]:indent-0 [&_p[data-spacer='1']]:indent-0 [&_p[data-spacer='1']]:min-h-[1.5em] [&_p[style*='text-indent: 0']]:indent-0 [&_p[style*='text-indent:0']]:indent-0 [&_p[style*='center']]:indent-0 [&_p[style*='right']]:indent-0 [&_h1]:text-[16px] [&_h1]:font-bold [&_h1]:leading-[1.4] [&_h1]:mt-3 [&_h1]:mb-1.5 [&_h2]:text-[14.5px] [&_h2]:font-bold [&_h2]:leading-[1.45] [&_h2]:mt-2.5 [&_h2]:mb-1 [&_h3]:text-[13.5px] [&_h3]:font-bold [&_h3]:leading-[1.5] [&_h3]:mt-2 [&_h3]:mb-1 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:space-y-1 [&_table]:w-full [&_table]:border-collapse [&_table]:my-2 [&_table]:text-[11px] [&_th]:border [&_th]:border-[#7c746a] [&_th]:bg-[#f3efe6] [&_th]:px-1.5 [&_th]:py-1 [&_th]:font-bold [&_td]:border [&_td]:border-[#7c746a] [&_td]:px-1.5 [&_td]:py-1 [&_figure]:my-2 [&_figure]:flex [&_figure]:flex-col [&_figure]:items-center [&_figure[data-align='left']]:items-start [&_figure[data-align='right']]:items-end [&_img]:max-w-full [&_img]:h-auto [&_img]:object-contain [&_figcaption]:text-[11px] [&_figcaption]:opacity-75 [&_figcaption]:mt-1 [&_blockquote]:my-2 [&_blockquote]:pl-3 [&_blockquote]:py-1 [&_blockquote]:border-l-2 [&_blockquote]:border-[#b8b0a4] [&_blockquote]:text-[#5c544d] [&_blockquote_p]:indent-0 [&_hr]:border-t [&_hr]:border-[#b8b0a4] [&_hr]:my-2 ${
            body.suppressTitle
              ? '[&_h1:first-child]:mt-0 [&_h1:first-child]:text-center [&_h1:first-child]:text-[16px] [&_h1:first-child]:font-bold [&_h1:first-child]:mb-2 [&_h2:first-child]:mt-0 [&_h2:first-child]:text-center [&_h2:first-child]:text-[16px] [&_h2:first-child]:font-bold [&_h2:first-child]:mb-2'
              : ''
          }`}
          dangerouslySetInnerHTML={{ __html: body.normalizedHtml }}
        />
      </div>
    );
  }

  if (body.kind === 'lineage_index') {
    const indexLayout = resolveIndexPageLayout(body, pageNumberStyle);
    const { colCount } = indexLayout;

    if (indexLayout.verticalLayout) {
      const { verticalLayout } = indexLayout;

      return (
        <div
          className="h-full flex flex-col overflow-hidden"
          data-index-direction={body.tableDirection}
          data-index-columns={colCount}
          data-index-tiers={verticalLayout.tierCount}
        >
          {body.title && (
            <h2 className="text-[16px] font-bold text-center mb-2 shrink-0 tracking-[0.2em] text-[#111111]">
              {body.title}
            </h2>
          )}
          <div
            className="flex-1 min-h-0 flex flex-col border-y border-[#a8a29e] divide-y divide-[#a8a29e]"
            data-index-flow="ltr"
          >
            {verticalLayout.tiers.map((tier) => (
              <div
                key={`idx-tier-${tier.tierIndex}`}
                data-index-tier={tier.tierIndex}
                className="flex-1 min-h-0 flex flex-row items-stretch px-1.5 py-2 gap-0.5 overflow-hidden"
              >
                {tier.slots.map((slot) => {
                  const slotStyle: React.CSSProperties = {
                    width: `${100 / verticalLayout.slotsPerTier}%`,
                  };

                  if (slot.kind === 'generation' || slot.kind === 'stroke') {
                    return (
                      <div
                        key={slot.key}
                        style={slotStyle}
                        data-index-plaque={slot.label}
                        className="min-w-0 shrink-0 flex flex-col items-center justify-start pt-0.5"
                      >
                        <div className="h-[68%] min-h-[40px] max-h-full rounded-[6px] border border-[#111111] p-[1.5px] bg-white flex items-stretch justify-center">
                          <div
                            className="h-full px-[3px] py-1.5 flex items-center justify-center font-bold text-[10.5px] tracking-[0.18em] bg-[#111111] text-white rounded-[4px]"
                            style={{
                              writingMode: 'vertical-rl',
                              textOrientation: 'upright',
                            }}
                          >
                            {slot.label}
                          </div>
                        </div>
                      </div>
                    );
                  }

                  if (slot.kind === 'initial') {
                    return (
                      <div
                        key={slot.key}
                        style={slotStyle}
                        className="min-w-0 shrink-0 flex flex-col items-center justify-start pt-0.5"
                      >
                        <span className="text-[9.5px] font-bold leading-none text-[#111111]">
                          {slot.initial}
                        </span>
                      </div>
                    );
                  }

                  const entryContent = (
                    <>
                      <span
                        className="font-normal text-[#1c1815] text-[11.5px] leading-none tracking-[0.12em] shrink-0"
                        style={{
                          writingMode: 'vertical-rl',
                          textOrientation: 'upright',
                        }}
                      >
                        {slot.name}
                      </span>
                      <span
                        aria-hidden="true"
                        data-index-leader="dotted"
                        className="flex-1 min-h-[10px] my-1 w-0 border-l-[1.25px] border-dotted border-[#4a4540]"
                      />
                      {slot.compactPageLabel && (
                        <span
                          data-index-page-unit="页"
                          className="flex flex-col items-center text-[10px] tabular-nums font-normal text-[#1c1815] leading-[1.12] shrink-0"
                        >
                          <span>{slot.compactPageLabel}</span>
                          <span>页</span>
                        </span>
                      )}
                    </>
                  );

                  if (onJumpToPage && slot.pageRef > 0) {
                    return (
                      <button
                        key={slot.key}
                        type="button"
                        style={slotStyle}
                        onClick={() => onJumpToPage(slot.pageRef)}
                        className="min-w-0 shrink-0 h-full flex flex-col items-center justify-between py-0.5 hover:bg-primary/5 rounded-[2px] transition-colors cursor-pointer"
                      >
                        {entryContent}
                      </button>
                    );
                  }

                  return (
                    <div
                      key={slot.key}
                      style={slotStyle}
                      className="min-w-0 shrink-0 h-full flex flex-col items-center justify-between py-0.5"
                    >
                      {entryContent}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      );
    }

    const horizontalColumns = indexLayout.horizontalColumns ?? [];

    return (
      <div
        className="h-full flex flex-col overflow-hidden"
        data-index-direction={body.tableDirection}
        data-index-columns={colCount}
      >
        {body.title && (
          <h2 className="text-[16px] font-bold text-center mb-2.5 shrink-0 tracking-[0.2em] text-[#111111]">
            {body.title}
          </h2>
        )}
        <div
          className="flex-1 min-h-0 grid overflow-hidden"
          style={{
            gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))`,
          }}
        >
          {horizontalColumns.map((colItems, colIdx) => (
            <div
              key={`h-idx-col-${colIdx}`}
              data-index-column={colIdx}
              className={`min-w-0 flex flex-col px-2.5 overflow-hidden ${
                colIdx > 0 ? 'border-l border-[#a8a29e]' : ''
              }`}
            >
              {colItems.map((item) => {
                if (item.kind === 'stroke') {
                  return (
                    <div
                      key={item.key}
                      className="mt-1.5 first:mt-0 mb-1 px-1.5 py-[2px] text-center font-bold text-[10.5px] tracking-[0.14em] shrink-0 bg-[#111111] text-white rounded-[2px]"
                    >
                      {item.label}
                    </div>
                  );
                }

                if (item.kind === 'initial') {
                  return (
                    <div
                      key={item.key}
                      className="mt-0.5 mb-0.5 text-center text-[10.5px] font-bold text-[#111111] tracking-[0.06em] shrink-0"
                    >
                      {`【 ${item.label} 】`}
                    </div>
                  );
                }

                const rowInner = (
                  <>
                    <span className="font-normal text-[#1c1815] whitespace-nowrap">
                      {item.name}
                    </span>
                    <span className="tabular-nums font-normal text-[#1c1815] shrink-0 ml-2">
                      {item.compactPageLabel}
                    </span>
                  </>
                );

                if (onJumpToPage && item.pageRef > 0) {
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => onJumpToPage(item.pageRef)}
                      className="w-full flex items-baseline justify-between py-[2px] text-[11px] leading-[1.4] text-left hover:text-primary transition-colors cursor-pointer shrink-0"
                    >
                      {rowInner}
                    </button>
                  );
                }

                return (
                  <div
                    key={item.key}
                    className="w-full flex items-baseline justify-between py-[2px] text-[11px] leading-[1.4] shrink-0"
                  >
                    {rowInner}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (body.kind === 'lineage_tree') {
    return (
      <CompiledLineageTreeBody
        body={body}
        pageNumberStyle={pageNumberStyle}
        onJumpToPage={onJumpToPage}
      />
    );
  }

  if (body.kind === 'lineage_table') {
    const regPxPerMm = registerRenderContext?.pxPerMm ?? 3.03;
    const regLayoutSource = registerRenderContext?.layout ?? {
      fontFamily: body.typography.body.fontFamily,
      proseTypography: body.typography,
    };
    const regTypo = resolveRegisterTypography(regLayoutSource, regPxPerMm);

    if (body.variant === 'modern_horizontal_table') {
      const plaqueStyleId = body.generationTitleBorderStyle ?? 'style_1';
      return (
        <div
          data-register-variant="modern_horizontal_table"
          className="w-full"
          style={{
            fontFamily: regTypo.bodyFontFamily,
            fontSize: `${regTypo.bodyFontPx}px`,
            lineHeight: regTypo.lineHeight,
          }}
        >
          <table className="w-full table-fixed border-collapse border border-[#1c1815]">
            <colgroup>
              <col style={{ width: '12%' }} />
              <col style={{ width: '16%' }} />
              <col style={{ width: '72%' }} />
            </colgroup>
            {body.title && (
              <thead>
                <tr>
                  <th
                    colSpan={3}
                    className="border-b border-[#1c1815] px-3 py-2 text-center text-[#1c1815]"
                  >
                    <h2
                      className="m-0 font-bold text-center"
                      style={{
                        fontFamily: regTypo.titleFontFamily,
                        fontSize: `${regTypo.titleFontPx}px`,
                      }}
                    >
                      {body.title}
                      {body.genRangeLabel}
                    </h2>
                  </th>
                </tr>
              </thead>
            )}
            <tbody>
              {body.groups.map((group) => (
                <React.Fragment key={group.key}>
                  {group.branchHeader && (
                    <tr>
                      <td
                        colSpan={3}
                        className="border-b border-[#1c1815] px-3 py-1.5 text-center font-semibold tracking-widest text-[#7a2e22]"
                        style={{
                          fontFamily: regTypo.headingFontFamily,
                          fontSize: `${regTypo.headingFontPx}px`,
                        }}
                      >
                        {group.branchHeader}
                      </td>
                    </tr>
                  )}
                  <tr data-modern-table-gen-row={group.generation}>
                    <td
                      colSpan={3}
                      className="border-b border-[#1c1815] px-3 py-1.5 text-center"
                    >
                      <div className="flex justify-center">
                        <GenerationTitlePlaque
                          styleId={plaqueStyleId}
                          label={group.chineseGenerationLabel}
                          orientation="horizontal"
                          size="sm"
                          fontSizePx={regTypo.plaqueFontPx}
                          fontFamily={regTypo.headingFontFamily}
                          className={
                            plaqueStyleId === 'none'
                              ? '!font-bold !text-[#1c1815]'
                              : ''
                          }
                        />
                      </div>
                    </td>
                  </tr>
                  {group.entries.map((entry, entryIdx) => {
                    // ADR-0195 v3: 夫妻不分栏 — 第 1 列（父名/排行）跨行合并主脉族人及其紧随配偶行
                    const isMergedSpouseFollower =
                      entry.isSpouseRow && entryIdx > 0;
                    let col1RowSpan = 1;
                    if (!isMergedSpouseFollower) {
                      let nextIdx = entryIdx + 1;
                      while (
                        nextIdx < group.entries.length &&
                        group.entries[nextIdx].isSpouseRow
                      ) {
                        col1RowSpan += 1;
                        nextIdx += 1;
                      }
                    }
                    return (
                    <tr
                      key={entry.key}
                      data-modern-table-person-row={entry.id}
                      data-modern-table-spouse-row={
                        entry.isSpouseRow ? 'true' : undefined
                      }
                      className="align-middle"
                    >
                      {!isMergedSpouseFollower && (
                        <td
                          rowSpan={col1RowSpan}
                          data-modern-table-col1-span={
                            col1RowSpan > 1 ? col1RowSpan : undefined
                          }
                          className="border-b border-r border-[#1c1815] px-1 py-2 text-center align-middle text-[#1c1815] break-words"
                          style={{
                            fontFamily: regTypo.bodyFontFamily,
                            fontSize: `${regTypo.bodyFontPx}px`,
                          }}
                        >
                          {entry.identityLabel ? (
                            <div>{entry.identityLabel}</div>
                          ) : entry.fatherName ? (
                            <div className="leading-[1.35]">
                              <div>{entry.fatherName}</div>
                              <div>{entry.rank || '之子'}</div>
                            </div>
                          ) : null}
                        </td>
                      )}
                      <td
                        className="border-b border-r border-[#1c1815] px-1.5 py-2 text-center align-middle text-[#1c1815] break-words"
                        style={{
                          fontFamily: regTypo.nameFontFamily,
                          fontSize: `${regTypo.nameFontPx}px`,
                        }}
                      >
                        <div className="flex flex-col items-center leading-[1.25]">
                          {entry.isSpouseRow && entry.identityLabel && (
                            <div
                              data-modern-table-spouse-role="1"
                              className="text-[0.82em] font-normal text-[#1c1815]"
                              style={{ fontFamily: regTypo.bodyFontFamily }}
                            >
                              {entry.identityLabel}
                            </div>
                          )}
                          <div className="font-medium text-[#1c1815]">
                            {entry.name}
                          </div>
                          {entry.chartCompactPageNo && (
                            <div
                              data-chart-page-ref="1"
                              className="mt-0.5 text-[0.72em] font-normal text-[#5c544d] tabular-nums"
                              style={{ fontFamily: regTypo.bodyFontFamily }}
                            >
                              ↖{entry.chartCompactPageNo}
                            </div>
                          )}
                          {entry.avatarUrl && (
                            <img
                              src={entry.avatarUrl}
                              alt={entry.name}
                              data-modern-table-portrait="below-name"
                              className="mt-1.5 w-[80%] max-w-[5.2em] aspect-[3/4] object-cover border border-[#d6cfc7]"
                            />
                          )}
                        </div>
                      </td>
                      <td
                        className="border-b border-[#1c1815] px-2.5 py-2 text-left align-top text-[#2c2724]"
                        style={{
                          fontFamily: regTypo.bodyFontFamily,
                          fontSize: `${regTypo.bodyFontPx}px`,
                          lineHeight: regTypo.lineHeight,
                        }}
                      >
                        <div className="min-w-0 w-full space-y-0.5">
                            {entry.hasRenderedBio ? (
                              <>
                                <div className="whitespace-pre-line break-words">
                                  {entry.bioSpans.map((seg, sIdx) =>
                                    seg.isPageRef ? (
                                      <span
                                        key={sIdx}
                                        data-inline-page-ref="1"
                                        className="mx-0.5 text-[0.78em] font-normal text-[#5c544d] tabular-nums"
                                      >
                                        {seg.text}
                                      </span>
                                    ) : seg.bold ? (
                                      <strong
                                        key={sIdx}
                                        className="font-bold text-[#1c1815]"
                                      >
                                        {seg.text}
                                      </strong>
                                    ) : (
                                      <React.Fragment key={sIdx}>
                                        {seg.text}
                                      </React.Fragment>
                                    ),
                                  )}
                                </div>
                                {entry.secondaryKinshipNotes.length > 0 && (
                                  <div className="text-[#6b635b]">
                                    注：{entry.secondaryKinshipNotes.join('、')}
                                  </div>
                                )}
                              </>
                            ) : (
                              <>
                                {!entry.isSpouseRow && entry.fatherName && (
                                  <div>
                                    <strong className="font-bold">
                                      {entry.fatherName}
                                    </strong>
                                    {entry.rank ? entry.rank : '之子'}
                                    {entry.fatherCompactPageNo && (
                                      <span
                                        data-inline-page-ref="1"
                                        className="ml-1 text-[0.78em] text-[#5c544d] tabular-nums"
                                      >
                                        ☞{entry.fatherCompactPageNo}
                                      </span>
                                    )}
                                  </div>
                                )}
                                {!entry.isSpouseRow && entry.spouseFallback && (
                                  <div>
                                    {entry.spouseFallback.prefix}{' '}
                                    <strong className="font-bold text-[#1c1815]">
                                      {entry.spouseFallback.names}
                                    </strong>
                                  </div>
                                )}
                                {(entry.sons.length > 0 ||
                                  entry.daughters.length > 0) && (
                                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                                    {entry.sons.length > 0 && (
                                      <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
                                        <span>{entry.sonsCountLabel}</span>
                                        {entry.sons.map((c, idx) => (
                                          <span key={`son-${c.name}-${idx}`}>
                                            <strong className="font-bold text-[#1c1815]">
                                              {c.name}
                                            </strong>
                                            {c.annotation && (
                                              <span className="ml-0.5 text-[#6b635b]">
                                                （{c.annotation}）
                                              </span>
                                            )}
                                            {c.compactPageNo && (
                                              <span
                                                data-inline-page-ref="1"
                                                className="ml-0.5 text-[0.78em] text-[#5c544d] tabular-nums"
                                              >
                                                ☞{c.compactPageNo}
                                              </span>
                                            )}
                                          </span>
                                        ))}
                                      </span>
                                    )}
                                    {entry.daughters.length > 0 && (
                                      <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
                                        <span>{entry.daughtersCountLabel}</span>
                                        {entry.daughters.map((c, idx) => (
                                          <span key={`dau-${c.name}-${idx}`}>
                                            <strong className="font-bold text-[#1c1815]">
                                              {c.name}
                                            </strong>
                                            {c.annotation && (
                                              <span className="ml-0.5 text-[#6b635b]">
                                                （{c.annotation}）
                                              </span>
                                            )}
                                            {c.compactPageNo && (
                                              <span
                                                data-inline-page-ref="1"
                                                className="ml-0.5 text-[0.78em] text-[#5c544d] tabular-nums"
                                              >
                                                ☞{c.compactPageNo}
                                              </span>
                                            )}
                                          </span>
                                        ))}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </>
                            )}
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    if (body.variant === 'modern_horizontal_flow') {
      return (
        <div
          className="space-y-3"
          style={{
            fontFamily: regTypo.bodyFontFamily,
            fontSize: `${regTypo.bodyFontPx}px`,
            lineHeight: regTypo.lineHeight,
          }}
        >
          {body.title && (
            <h2
              className="font-bold text-center"
              style={{
                fontFamily: regTypo.titleFontFamily,
                fontSize: `${regTypo.titleFontPx}px`,
              }}
            >
              {body.title}
              {body.genRangeLabel}
            </h2>
          )}
          {body.groups.map((group) => (
            <div key={group.key} className="space-y-2">
              {group.branchHeader && (
                <div
                  className="flex items-center justify-center gap-2 pt-1 font-semibold tracking-widest text-[#7a2e22]"
                  style={{
                    fontFamily: regTypo.headingFontFamily,
                    fontSize: `${regTypo.headingFontPx}px`,
                  }}
                >
                  <span className="h-px w-8 bg-[#c8b8a2]" />
                  <span>{group.branchHeader}</span>
                  <span className="h-px w-8 bg-[#c8b8a2]" />
                </div>
              )}
              <div className="flex justify-center">
                <GenerationTitlePlaque
                  styleId={body.generationTitleBorderStyle ?? 'style_1'}
                  label={`第${group.chineseGenerationLabel}`}
                  orientation="horizontal"
                  size="sm"
                  fontSizePx={regTypo.plaqueFontPx}
                  fontFamily={regTypo.headingFontFamily}
                />
              </div>
              {group.entries.map((entry) => (
                <div key={entry.id} className="space-y-0.5">
                  <div
                    className="font-bold text-[#1c1815]"
                    style={{
                      fontFamily: regTypo.nameFontFamily,
                      fontSize: `${regTypo.nameFontPx}px`,
                    }}
                  >
                    {entry.name}
                  </div>
                  <div
                    className="pl-5 text-[#2c2724] space-y-0.5"
                    style={{
                      fontFamily: regTypo.bodyFontFamily,
                      fontSize: `${regTypo.bodyFontPx}px`,
                      lineHeight: regTypo.lineHeight,
                    }}
                  >
                    {entry.hasRenderedBio ? (
                      <>
                        <div className="whitespace-pre-line">
                          {entry.bioSpans.map((seg, sIdx) =>
                            seg.bold ? (
                              <strong key={sIdx} className="font-bold text-[#1c1815]">
                                {seg.text}
                              </strong>
                            ) : (
                              <React.Fragment key={sIdx}>{seg.text}</React.Fragment>
                            ),
                          )}
                        </div>
                        {entry.secondaryKinshipNotes.length > 0 && (
                          <div className="text-[#6b635b]">
                            注：{entry.secondaryKinshipNotes.join('、')}
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        {entry.fatherName && (
                          <div>
                            <strong className="font-bold">{entry.fatherName}</strong>
                            {entry.rank ? entry.rank : '之子'}
                            {entry.fatherCompactPageNo && (
                              <span className="ml-1 text-[#6b635b] tabular-nums">
                                P{entry.fatherCompactPageNo}
                              </span>
                            )}
                          </div>
                        )}
                        {entry.spouseFallback && (
                          <div>
                            {entry.spouseFallback.prefix}{' '}
                            <strong className="font-bold">
                              {entry.spouseFallback.names}
                            </strong>
                          </div>
                        )}
                        {(entry.sons.length > 0 || entry.daughters.length > 0) && (
                          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                            {entry.sons.length > 0 && (
                              <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
                                <span>{entry.sonsCountLabel}</span>
                                {entry.sons.map((c, idx) => (
                                  <span key={`son-${c.name}-${idx}`}>
                                    <strong className="font-bold">{c.name}</strong>
                                    {c.annotation && (
                                      <span className="ml-0.5 text-[#6b635b]">
                                        （{c.annotation}）
                                      </span>
                                    )}
                                    {c.compactPageNo && (
                                      <span className="ml-0.5 text-[#6b635b] tabular-nums">
                                        P{c.compactPageNo}
                                      </span>
                                    )}
                                  </span>
                                ))}
                              </span>
                            )}
                            {entry.daughters.length > 0 && (
                              <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
                                <span>{entry.daughtersCountLabel}</span>
                                {entry.daughters.map((c, idx) => (
                                  <span key={`dau-${c.name}-${idx}`}>
                                    <strong className="font-bold">{c.name}</strong>
                                    {c.annotation && (
                                      <span className="ml-0.5 text-[#6b635b]">
                                        （{c.annotation}）
                                      </span>
                                    )}
                                    {c.compactPageNo && (
                                      <span className="ml-0.5 text-[#6b635b] tabular-nums">
                                        P{c.compactPageNo}
                                      </span>
                                    )}
                                  </span>
                                ))}
                              </span>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      );
    }

    // 苏式无横格流式右起竖排（ADR-0182，与 PDF drawLineageTablePage 同源）
    if (body.variant === 'su_vertical_flow') {
      return (
        <div
          className="h-full flex flex-col"
          data-register-variant="su_vertical_flow"
        >
          {body.title && (
            <h2
              className="font-bold text-center mb-2"
              style={{
                fontFamily: regTypo.titleFontFamily,
                fontSize: `${regTypo.titleFontPx}px`,
              }}
            >
              {body.title}
            </h2>
          )}
          <div
            className="flex-1 min-h-0 overflow-hidden flex flex-row-reverse items-stretch gap-2.5"
            style={{ fontFamily: regTypo.bodyFontFamily }}
          >
            {body.groups.map((group) => (
              <div
                key={group.key}
                className="flex flex-row-reverse items-start gap-1.5 h-full shrink-0"
              >
                <div className="flex flex-col items-center gap-1 pt-0.5 shrink-0">
                  {group.branchHeader && (
                    <div
                      className="font-semibold tracking-widest text-[#7a2e22]"
                      style={{
                        fontFamily: regTypo.headingFontFamily,
                        fontSize: `${regTypo.headingFontPx}px`,
                        writingMode: 'vertical-rl',
                        textOrientation: 'upright',
                      }}
                    >
                      {group.branchHeader}
                    </div>
                  )}
                  <GenerationTitlePlaque
                    styleId={body.generationTitleBorderStyle ?? 'style_1'}
                    label={`第${group.chineseGenerationLabel}`}
                    orientation="vertical"
                    size="xs"
                    fontSizePx={regTypo.plaqueFontPx}
                    fontFamily={regTypo.headingFontFamily}
                  />
                </div>
                {group.entries.map((e) => (
                  <div
                    key={e.key}
                    className="flex flex-row-reverse items-start gap-1 h-full pr-1"
                  >
                    <div
                      className="font-bold leading-[1.1] tracking-[0.06em] text-[#1c1815] shrink-0"
                      style={{
                        fontFamily: regTypo.nameFontFamily,
                        fontSize: `${regTypo.nameFontPx}px`,
                        writingMode: 'vertical-rl',
                        textOrientation: 'upright',
                      }}
                    >
                      {e.name}
                    </div>
                    {e.hasRenderedBio ? (
                      <div
                        className="text-[#4a423b] h-full overflow-hidden whitespace-pre-line"
                        style={{
                          fontFamily: regTypo.bodyFontFamily,
                          fontSize: `${regTypo.bodyFontPx}px`,
                          lineHeight: regTypo.lineHeight,
                          writingMode: 'vertical-rl',
                          textOrientation: 'mixed',
                        }}
                      >
                        {e.bioSpans.map((seg, sIdx) => {
                          const mapped = mapVerticalRegisterPunctuation(seg.text);
                          return seg.bold ? (
                            <strong
                              key={sIdx}
                              className="font-bold text-[#1c1815]"
                            >
                              {mapped}
                            </strong>
                          ) : (
                            <React.Fragment key={sIdx}>
                              {mapped}
                            </React.Fragment>
                          );
                        })}
                      </div>
                    ) : (
                      e.spouseFallback && (
                        <div
                          className="text-[#4a423b]"
                          style={{
                            fontFamily: regTypo.bodyFontFamily,
                            fontSize: `${regTypo.bodyFontPx}px`,
                            lineHeight: regTypo.lineHeight,
                            writingMode: 'vertical-rl',
                            textOrientation: 'mixed',
                          }}
                        >
                          {e.spouseFallback.prefix}{' '}
                          <strong className="font-bold text-[#1c1815]">
                            {e.spouseFallback.names}
                          </strong>
                        </div>
                      )
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      );
    }

    // 欧式五世分格（竖排 / 横排，ADR-0182 / ADR-0184 / ADR-0192，严格直读版式设置「字体设置」，禁止缩放/改字号）
    const eulerGrid = body.eulerGridPage;
    if (eulerGrid) {
      const cols = Math.max(1, eulerGrid.columnsPerPage);
      const typo = computeEulerTypographyPx(regLayoutSource, regPxPerMm);
      const contBadgeBoxSize = Math.round(typo.bioFontPx * EULER_CHAR_STEP_RATIO);
      const letterSpacingEm = `${Number((EULER_CHAR_STEP_RATIO - 1).toFixed(2))}em`;
      const isHorizontalEuler =
        body.variant === 'euler_horizontal_grid' ||
        eulerGrid.direction === 'horizontal';

      if (isHorizontalEuler) {
        return (
          <div
            className="h-full flex flex-col"
            data-register-variant="euler_horizontal_grid"
            data-euler-show-plaques={eulerGrid.showTierPlaques ? 'true' : 'false'}
          >
            {body.title && (
              <h2
                className="font-bold text-center mb-2"
                style={{
                  fontFamily: typo.titleFontFamily,
                  fontSize: `${typo.titleFontPx}px`,
                }}
              >
                {body.title}
              </h2>
            )}
            <div
              className="flex-1 min-h-0 flex flex-col border border-[#1c1815]"
              style={{ fontFamily: typo.bodyFontFamily }}
            >
              {eulerGrid.tiers.map((tier, idx) => (
                <div
                  key={tier.generation}
                  className={`flex-1 min-h-0 flex flex-row items-stretch ${
                    idx > 0 ? 'border-t-[1.5px] border-[#1c1815]' : ''
                  }`}
                  data-euler-tier-gen={tier.generation}
                >
                  {eulerGrid.showTierPlaques && (
                    <div className="w-[8.2%] min-w-[24px] shrink-0 flex items-center justify-center p-0.5">
                      <GenerationTitlePlaque
                        styleId={body.generationTitleBorderStyle ?? 'style_1'}
                        label={tier.chineseLabel}
                        orientation="vertical"
                        size="xs"
                        fontSizePx={regTypo.plaqueFontPx}
                        fontFamily={regTypo.headingFontFamily}
                      />
                    </div>
                  )}
                  <div className="relative flex-1 min-w-0 h-full overflow-hidden">
                    {tier.fragments.map((frag, fragIdx) => (
                      <React.Fragment
                        key={`${frag.personId}-${frag.startCol}-${fragIdx}`}
                      >
                        {frag.avatar && (
                          <div
                            className="absolute flex items-start justify-center px-[2px]"
                            style={{
                              top: `${typo.tierVertPadPx}px`,
                              bottom: `${typo.tierVertPadPx}px`,
                              left: `${(frag.avatar.colOffset / cols) * 100}%`,
                              width: `${(frag.avatar.colSpan / cols) * 100}%`,
                            }}
                          >
                            <img
                              src={frag.avatar.avatarUrl}
                              alt={frag.avatar.alt}
                              className="w-full max-h-[82%] object-cover rounded-[2px] border border-current/25"
                            />
                          </div>
                        )}
                        {frag.columns.map((col, colIdx) => (
                          <div
                            key={`${frag.personId}-hc-${col.colOffset}-${colIdx}`}
                            data-euler-col-offset={col.colOffset}
                            data-euler-cont-start={
                              col.isContinuationStart ? 'true' : undefined
                            }
                            className="absolute top-0 bottom-0 px-1.5 overflow-hidden flex flex-col justify-start"
                            style={{
                              paddingTop: `${typo.tierVertPadPx}px`,
                              paddingBottom: `${typo.tierVertPadPx}px`,
                              left: `${(col.colOffset / cols) * 100}%`,
                              width: `${(1 / cols) * 100}%`,
                              fontSize: `${typo.bioFontPx}px`,
                              lineHeight: typo.lineHeight,
                            }}
                          >
                            {(col.horizontalLines ?? []).map((line, lineIdx) => (
                              <div
                                key={lineIdx}
                                className={
                                  line.isNameLine
                                    ? 'font-bold text-[#1c1815] whitespace-nowrap'
                                    : line.isCrossRefLine
                                      ? 'text-[#6b635b] whitespace-nowrap'
                                      : 'text-[#2c2724] whitespace-pre'
                                }
                                style={{
                                  fontFamily: line.isNameLine
                                    ? typo.nameFontFamily
                                    : typo.bodyFontFamily,
                                  fontSize: `${
                                    line.isNameLine
                                      ? typo.nameFontPx
                                      : typo.bioFontPx
                                  }px`,
                                }}
                              >
                                {lineIdx === 0 && col.isContinuationStart && (
                                  <span
                                    data-euler-cont-badge="true"
                                    className="mr-1 inline-flex items-center justify-center border border-[#9a9086] text-[#6b635b] leading-none align-middle"
                                    style={{
                                      width: `${contBadgeBoxSize}px`,
                                      height: `${contBadgeBoxSize}px`,
                                      fontFamily: typo.bodyFontFamily,
                                      fontSize: `${typo.bioFontPx}px`,
                                    }}
                                  >
                                    {eulerGrid.continuationBadgeLabel ?? '续'}
                                  </span>
                                )}
                                {line.spans.map((seg, sIdx) =>
                                  seg.bold && !line.isNameLine ? (
                                    <strong
                                      key={sIdx}
                                      className="font-bold text-[#1c1815]"
                                    >
                                      {seg.text}
                                    </strong>
                                  ) : (
                                    <React.Fragment key={sIdx}>
                                      {seg.text}
                                    </React.Fragment>
                                  ),
                                )}
                              </div>
                            ))}
                          </div>
                        ))}
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      }

      return (
        <div
          className="h-full flex flex-col"
          data-register-variant="euler_vertical_grid"
          data-euler-show-plaques={eulerGrid.showTierPlaques ? 'true' : 'false'}
        >
          {body.title && (
            <h2
              className="font-bold text-center mb-2"
              style={{
                fontFamily: typo.titleFontFamily,
                fontSize: `${typo.titleFontPx}px`,
              }}
            >
              {body.title}
            </h2>
          )}
          <div
            className="flex-1 min-h-0 flex flex-col border border-[#1c1815]"
            style={{ fontFamily: typo.bodyFontFamily }}
          >
            {eulerGrid.tiers.map((tier, idx) => (
              <div
                key={tier.generation}
                className={`flex-1 min-h-0 flex flex-row-reverse items-stretch ${
                  idx > 0 ? 'border-t-[1.5px] border-[#1c1815]' : ''
                }`}
                data-euler-tier-gen={tier.generation}
              >
                {eulerGrid.showTierPlaques && (
                  <div className="w-[8.2%] min-w-[24px] shrink-0 flex items-center justify-center p-0.5">
                    <GenerationTitlePlaque
                      styleId={body.generationTitleBorderStyle ?? 'style_1'}
                      label={tier.chineseLabel}
                      orientation="vertical"
                      size="xs"
                      fontSizePx={regTypo.plaqueFontPx}
                      fontFamily={regTypo.headingFontFamily}
                    />
                  </div>
                )}
                <div className="relative flex-1 min-w-0 h-full overflow-hidden">
                  {tier.fragments.map((frag, fragIdx) => (
                    <React.Fragment
                      key={`${frag.personId}-${frag.startCol}-${fragIdx}`}
                    >
                      {frag.avatar && (
                        <div
                          className="absolute flex items-start justify-center px-[2px]"
                          style={{
                            top: `${typo.tierVertPadPx}px`,
                            bottom: `${typo.tierVertPadPx}px`,
                            right: `${(frag.avatar.colOffset / cols) * 100}%`,
                            width: `${(frag.avatar.colSpan / cols) * 100}%`,
                          }}
                        >
                          <img
                            src={frag.avatar.avatarUrl}
                            alt={frag.avatar.alt}
                            className="w-full max-h-[82%] object-cover rounded-[2px] border border-current/25"
                          />
                        </div>
                      )}
                      {frag.columns.map((col, colIdx) => (
                        <div
                          key={`${frag.personId}-c-${col.colOffset}-${colIdx}`}
                          data-euler-col-offset={col.colOffset}
                          data-euler-cont-start={
                            col.isContinuationStart ? 'true' : undefined
                          }
                          className="absolute top-0 bottom-0 flex flex-col items-center overflow-hidden"
                          style={{
                            paddingTop: `${typo.tierVertPadPx}px`,
                            paddingBottom: `${typo.tierVertPadPx}px`,
                            right: `${(col.colOffset / cols) * 100}%`,
                            width: `${(1 / cols) * 100}%`,
                          }}
                        >
                          {col.childColumn ? (
                            <div
                              data-euler-child-col="true"
                              className="flex-1 min-h-0 w-full flex flex-col items-center justify-between overflow-hidden"
                            >
                              <div className="shrink-0 flex flex-col items-center">
                                {col.isContinuationStart && (
                                  <span
                                    data-euler-cont-badge="true"
                                    className="inline-flex items-center justify-center border border-[#9a9086] text-[#6b635b] leading-none shrink-0"
                                    style={{
                                      width: `${contBadgeBoxSize}px`,
                                      height: `${contBadgeBoxSize}px`,
                                      fontFamily: typo.bodyFontFamily,
                                      fontSize: `${typo.bioFontPx}px`,
                                    }}
                                  >
                                    {eulerGrid.continuationBadgeLabel ?? '续'}
                                  </span>
                                )}
                                {col.childColumn.groupHeader && (
                                  <div
                                    data-euler-child-header="true"
                                    className="text-[#2c2724] whitespace-pre"
                                    style={{
                                      writingMode: 'vertical-rl',
                                      textOrientation: 'upright',
                                      fontFamily: typo.bodyFontFamily,
                                      fontSize: `${typo.bioFontPx}px`,
                                      lineHeight: 1,
                                      letterSpacing: letterSpacingEm,
                                    }}
                                  >
                                    {mapVerticalRegisterPunctuation(
                                      col.childColumn.groupHeader,
                                    )}
                                  </div>
                                )}
                              </div>
                              <div
                                className="mt-auto shrink-0 flex flex-col items-center"
                                style={{
                                  minHeight: `${Math.round(
                                    col.childColumn.reserveBottomUnits *
                                      typo.stepY,
                                  )}px`,
                                }}
                              >
                                <div
                                  data-euler-child-name="true"
                                  className="text-[#2c2724] whitespace-pre"
                                  style={{
                                    writingMode: 'vertical-rl',
                                    textOrientation: 'upright',
                                    fontFamily: typo.bodyFontFamily,
                                    fontSize: `${typo.bioFontPx}px`,
                                    lineHeight: 1,
                                    letterSpacing: letterSpacingEm,
                                  }}
                                >
                                  {mapVerticalRegisterPunctuation(
                                    col.childColumn.childName,
                                  )}
                                </div>
                                {col.childColumn.pageBadgeText ? (
                                  <span
                                    data-euler-child-page-badge="true"
                                    className="mt-[2px] inline-flex items-center justify-center border border-[#6b635b] rounded-[1px] px-[2px] py-[1px] text-[#4a433d] leading-none whitespace-nowrap"
                                    style={{
                                      fontFamily: typo.bodyFontFamily,
                                      fontSize: `${Math.max(
                                        6.5,
                                        Math.round(typo.bioFontPx * 0.54 * 10) /
                                          10,
                                      )}px`,
                                    }}
                                  >
                                    {col.childColumn.pageBadgeText}
                                  </span>
                                ) : col.childColumn.pageSuffixText ? (
                                  <div
                                    className="text-[#6b635b] whitespace-pre"
                                    style={{
                                      writingMode: 'vertical-rl',
                                      textOrientation: 'mixed',
                                      fontFamily: typo.bodyFontFamily,
                                      fontSize: `${typo.bioFontPx}px`,
                                      lineHeight: 1,
                                      letterSpacing: letterSpacingEm,
                                    }}
                                  >
                                    {mapVerticalRegisterPunctuation(
                                      col.childColumn.pageSuffixText,
                                    )}
                                  </div>
                                ) : null}
                              </div>
                            </div>
                          ) : (
                            <>
                              {col.isContinuationStart && (
                                <span
                                  data-euler-cont-badge="true"
                                  className="inline-flex items-center justify-center border border-[#9a9086] text-[#6b635b] leading-none shrink-0"
                                  style={{
                                    width: `${contBadgeBoxSize}px`,
                                    height: `${contBadgeBoxSize}px`,
                                    fontFamily: typo.bodyFontFamily,
                                    fontSize: `${typo.bioFontPx}px`,
                                  }}
                                >
                                  {eulerGrid.continuationBadgeLabel ?? '续'}
                                </span>
                              )}
                              <div
                                className={
                                  col.isNameColumn
                                    ? 'font-bold text-[#1c1815] whitespace-pre'
                                    : col.isCrossRefColumn
                                      ? 'text-[#6b635b] whitespace-pre'
                                      : 'text-[#2c2724] whitespace-pre'
                                }
                                style={{
                                  writingMode: 'vertical-rl',
                                  textOrientation: col.isNameColumn
                                    ? 'upright'
                                    : 'mixed',
                                  fontFamily: col.isNameColumn
                                    ? typo.nameFontFamily
                                    : typo.bodyFontFamily,
                                  fontSize: `${
                                    col.isNameColumn
                                      ? typo.nameFontPx
                                      : typo.bioFontPx
                                  }px`,
                                  lineHeight: 1,
                                  letterSpacing: letterSpacingEm,
                                }}
                              >
                                {col.spans.map((seg, sIdx) => {
                                  const mapped = mapVerticalRegisterPunctuation(
                                    seg.text,
                                  );
                                  return seg.bold && !col.isNameColumn ? (
                                    <strong
                                      key={sIdx}
                                      className="font-bold text-[#1c1815]"
                                    >
                                      {mapped}
                                    </strong>
                                  ) : (
                                    <React.Fragment key={sIdx}>
                                      {mapped}
                                    </React.Fragment>
                                  );
                                })}
                              </div>
                            </>
                          )}
                        </div>
                      ))}
                    </React.Fragment>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      );
    }

    return null;
  }

  return null;
};
