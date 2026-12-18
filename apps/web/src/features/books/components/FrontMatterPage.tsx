import { COVER_TITLE_SLIP_RATIOS } from '../domain/frontMatterScene';
import type { CoreFrontMatterPayload } from '@yunpu/genealogy-core';
import React from 'react';
import { resolveBookLayoutOptions } from '../domain/bookLayoutPresets';
import {
  buildSealText,
  COVER_PALETTE_BY_STYLE,
  getFrontMatterFontStack,
  normalizeCoverStyle,
  normalizeTitleStyle,
  resolveFieldTypography,
  sanitizeQrImageDataUrl,
  TITLE_TEMPLATE_VISUALS,
} from '../domain/bookCover';
import { BOOK_MINIPROGRAM_QR_DATA_URL } from '../domain/bookMiniProgramQr';
import {
  buildFrontMatterPages,
  FRONT_MATTER_COPYRIGHT_FOOTER,
  FRONT_MATTER_CUSTODY_NOTE,
  type FrontMatterPageType,
} from '../domain/bookFrontMatter';
import type {
  BookFrontMatterStyle,
  BookRecord,
  CompiledPage,
} from '../types';
import {
  CopyrightBackdropArtwork,
  CopyrightQrMedallion,
  ThreadBindingSpine,
  TitlePageDragonFrame,
  VermilionSeal,
} from './FrontMatterArtwork';

export interface FrontMatterPageProps {
  page: CompiledPage;
  book: BookRecord;
  resolvedHall?: string;
  highlightedField?: string | null;
  qrImageDataUrl?: string;
}

function resolvePayload(
  page: CompiledPage,
  book: BookRecord,
  resolvedHall?: string,
  qrImageDataUrl?: string,
): { payload: CoreFrontMatterPayload; style: BookFrontMatterStyle } {
  if (page.frontMatter) {
    return {
      payload: {
        ...page.frontMatter,
        qrImageDataUrl: sanitizeQrImageDataUrl(page.frontMatter.qrImageDataUrl ?? qrImageDataUrl),
      },
      style: page.pageTemplate ?? page.frontMatter.style ?? 'pine_gold',
    };
  }
  const built = buildFrontMatterPages(book, { resolvedHall, qrImageDataUrl });
  const map: Record<FrontMatterPageType, CompiledPage> = {
    cover: built.coverSpread[0],
    back_cover: built.coverSpread[1],
    title_page: built.titleSpread[0],
    copyright: built.titleSpread[1],
  };
  const fallbackPage =
    map[page.type as FrontMatterPageType] ?? built.coverSpread[0];
  return {
    payload: fallbackPage.frontMatter ?? { style: 'pine_gold' },
    style: fallbackPage.pageTemplate ?? 'pine_gold',
  };
}

function isFieldHighlighted(
  highlightedField: string | null | undefined,
  keys: string[],
): boolean {
  if (!highlightedField) return false;
  return keys.includes(highlightedField);
}

function highlightClass(active: boolean): string {
  return active
    ? 'outline-2 outline-primary outline-offset-2 rounded-[2px] bg-primary/[0.08] transition-[outline-color,background-color] duration-150 motion-reduce:transition-none'
    : '';
}

function fieldTextStyle(
  fieldKey: string,
  style: BookFrontMatterStyle,
  payload: CoreFrontMatterPayload,
  vertical = false,
): React.CSSProperties {
  const typo = resolveFieldTypography(fieldKey, style, payload.fieldStyles);
  return {
    fontFamily: getFrontMatterFontStack(typo.fontFamily),
    fontWeight: 400,
    fontSize: `${typo.fontSize}px`,
    letterSpacing: `${typo.letterSpacing}px`,
    ...(vertical
      ? {
          writingMode: 'vertical-rl' as const,
          textOrientation: 'upright' as const,
        }
      : {}),
  };
}

export const FrontMatterPage: React.FC<FrontMatterPageProps> = ({
  page,
  book,
  resolvedHall,
  highlightedField,
  qrImageDataUrl,
}) => {
  const { payload, style } = resolvePayload(
    page,
    book,
    resolvedHall,
    qrImageDataUrl,
  );

  // 1. 封面（封一）
  if (page.type === 'cover') {
    const coverStyle = normalizeCoverStyle(style);
    const palette = COVER_PALETTE_BY_STYLE[coverStyle];
    const titleActive = isFieldHighlighted(highlightedField, [
      'cover.title',
      'bookName',
    ]);
    const subtitleActive = isFieldHighlighted(highlightedField, [
      'cover.subtitle',
    ]);
    const junwangActive = isFieldHighlighted(highlightedField, [
      'cover.junwang',
    ]);
    const hallActive = isFieldHighlighted(highlightedField, ['cover.hall']);
    const volumeActive = isFieldHighlighted(highlightedField, ['cover.volume']);

    const junwangText = (payload.junwang ?? '').trim();
    const hallText = (payload.hallName ?? '').trim();
    const fallbackEyebrow =
      !junwangText && !hallText ? (payload.eyebrow ?? '').trim() : '';
    const titleText = (payload.title ?? '').trim();
    const subtitleText = (payload.subtitle ?? '').trim();
    const volumeText = (payload.volumeNo ?? '').trim();
    const sealText = payload.sealText || buildSealText(hallText);

    if (palette.isThreadBound) {
      const openDirection = resolveBookLayoutOptions(book.layoutConfig).openDirection;
      const spineSide: 'left' | 'right' = openDirection === 'right' ? 'right' : 'left';
      return (
        <div
          data-front-matter-type="cover"
          data-front-matter-style={coverStyle}
          data-spine-side={spineSide}
          className="relative flex-1 overflow-hidden select-none"
          style={{
            backgroundColor: palette.clothBg,
            backgroundImage:
              spineSide === 'right'
                ? 'radial-gradient(circle at 32% 36%, rgba(255,255,255,0.045) 0%, rgba(0,0,0,0.14) 100%)'
                : 'radial-gradient(circle at 68% 36%, rgba(255,255,255,0.045) 0%, rgba(0,0,0,0.14) 100%)',
          }}
        >
          {book.layoutConfig.bindingStyle === 'thread' ? (
            <ThreadBindingSpine side={spineSide} threadColor={palette.threadColor} />
          ) : (
            <div
              aria-hidden="true"
              className={
                spineSide === 'right'
                  ? 'pointer-events-none absolute inset-y-0 right-[4%] w-px bg-black/20 shadow-[-1px_0_0_rgba(255,255,255,0.08)]'
                  : 'pointer-events-none absolute inset-y-0 left-[4%] w-px bg-black/20 shadow-[1px_0_0_rgba(255,255,255,0.08)]'
              }
            />
          )}

          {/* 题签置于远离装订线的翻口侧（右开居左、左开居右） */}
          <div
            className="absolute shadow-[0_6px_18px_rgba(0,0,0,0.28)]"
            style={{
              top: `${COVER_TITLE_SLIP_RATIOS.top * 100}%`,
              ...(spineSide === 'right' ? { left: `${COVER_TITLE_SLIP_RATIOS.side * 100}%` } : { right: `${COVER_TITLE_SLIP_RATIOS.side * 100}%` }),
              width: `${COVER_TITLE_SLIP_RATIOS.width * 100}%`,
              height: `${COVER_TITLE_SLIP_RATIOS.height * 100}%`,
              backgroundColor: palette.slipBg,
              padding: '7px',
              color: palette.slipText,
            }}
          >
            <div
              className="h-full w-full p-[3px]"
              style={{ border: `2px solid ${palette.slipBorder}` }}
            >
              <div
                className="relative flex h-full w-full flex-row-reverse items-stretch justify-between overflow-hidden px-2 py-3.5"
                style={{ border: `1px solid ${palette.slipBorder}` }}
              >
                {/* 右列：上郡望·堂号（单竖列），下卷号 */}
                <div className="flex h-full w-[24px] shrink-0 flex-col items-center justify-between">
                  <div
                    data-field="cover.eyebrow"
                    className="flex flex-row items-center whitespace-nowrap"
                    style={{
                      writingMode: 'vertical-rl',
                      textOrientation: 'upright',
                      lineHeight: 1.15,
                    }}
                  >
                    {junwangText && (
                      <span
                        data-field="cover.junwang"
                        className={`px-0.5 ${highlightClass(junwangActive)}`}
                        style={fieldTextStyle(
                          'cover.junwang',
                          coverStyle,
                          payload,
                        )}
                      >
                        {junwangText}
                      </span>
                    )}
                    {junwangText && hallText && (
                      <span className="my-1 opacity-85">·</span>
                    )}
                    {hallText && (
                      <span
                        data-field="cover.hall"
                        className={`px-0.5 ${highlightClass(hallActive)}`}
                        style={fieldTextStyle('cover.hall', coverStyle, payload)}
                      >
                        {hallText}
                      </span>
                    )}
                    {fallbackEyebrow && (
                      <span
                        className="px-0.5"
                        style={fieldTextStyle('cover.hall', coverStyle, payload)}
                      >
                        {fallbackEyebrow}
                      </span>
                    )}
                  </div>

                  {volumeText ? (
                    <div
                      data-field="cover.volume"
                      className={`whitespace-nowrap px-0.5 ${highlightClass(volumeActive)}`}
                      style={{
                        ...fieldTextStyle(
                          'cover.volume',
                          coverStyle,
                          payload,
                          true,
                        ),
                        lineHeight: 1.15,
                      }}
                    >
                      {volumeText}
                    </div>
                  ) : (
                    <div />
                  )}
                </div>

                {/* 中列：主标题（竖排居中） */}
                <div className="flex h-full min-w-0 flex-1 items-center justify-center px-0.5">
                  {titleText && (
                    <h1
                      data-field="cover.title"
                      className={`whitespace-nowrap font-normal leading-none px-0.5 py-1 ${highlightClass(titleActive)}`}
                      style={fieldTextStyle(
                        'cover.title',
                        coverStyle,
                        payload,
                        true,
                      )}
                    >
                      {titleText}
                    </h1>
                  )}
                </div>

                {/* 左列：下副标题 + 左下朱文方印 */}
                <div className="flex h-full w-[24px] shrink-0 flex-col items-center justify-end gap-2">
                  {subtitleText && (
                    <p
                      data-field="cover.subtitle"
                      className={`whitespace-nowrap px-0.5 opacity-90 ${highlightClass(subtitleActive)}`}
                      style={{
                        ...fieldTextStyle(
                          'cover.subtitle',
                          coverStyle,
                          payload,
                          true,
                        ),
                        lineHeight: 1.15,
                      }}
                    >
                      {subtitleText}
                    </p>
                  )}
                  <VermilionSeal
                    sealText={sealText}
                    size={22}
                    sealBg={palette.sealBg}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    // 现代素雅封面
    return (
      <div
        data-front-matter-type="cover"
        data-front-matter-style="modern"
        className="flex flex-1 flex-col bg-[#FAFAF8] p-9 text-[#1F2933]"
      >
        <div className="flex flex-1 flex-col items-center justify-between border-y border-[#1F2933]/75 px-6 py-10 text-center">
          <div className="flex min-h-[24px] items-center justify-center gap-1.5 text-[#52606D]">
            {junwangText && (
              <span
                data-field="cover.junwang"
                className={`px-1 ${highlightClass(junwangActive)}`}
                style={fieldTextStyle('cover.junwang', 'modern', payload)}
              >
                {junwangText}
              </span>
            )}
            {junwangText && hallText && <span>·</span>}
            {hallText && (
              <span
                data-field="cover.hall"
                className={`px-1 ${highlightClass(hallActive)}`}
                style={fieldTextStyle('cover.hall', 'modern', payload)}
              >
                {hallText}
              </span>
            )}
          </div>

          <div className="my-auto flex flex-col items-center gap-4 py-8">
            {titleText && (
              <h1
                data-field="cover.title"
                className={`font-semibold leading-snug px-2 py-1 ${highlightClass(titleActive)}`}
                style={fieldTextStyle('cover.title', 'modern', payload)}
              >
                {titleText}
              </h1>
            )}
            {subtitleText && (
              <p
                data-field="cover.subtitle"
                className={`text-[#52606D] px-2 py-0.5 ${highlightClass(subtitleActive)}`}
                style={fieldTextStyle('cover.subtitle', 'modern', payload)}
              >
                {subtitleText}
              </p>
            )}
          </div>

          <div className="flex min-h-[24px] items-center justify-center">
            {volumeText && (
              <div
                data-field="cover.volume"
                className={`border-t border-[#1F2933]/25 px-4 pt-2 text-[#52606D] ${highlightClass(volumeActive)}`}
                style={fieldTextStyle('cover.volume', 'modern', payload)}
              >
                {volumeText}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 2. 封底（封四）
  if (page.type === 'back_cover') {
    const coverStyle = normalizeCoverStyle(style);
    const palette = COVER_PALETTE_BY_STYLE[coverStyle];

    if (palette.isThreadBound) {
      const openDirection = resolveBookLayoutOptions(book.layoutConfig).openDirection;
      const spineSide: 'left' | 'right' = openDirection === 'right' ? 'left' : 'right';
      return (
        <div
          data-front-matter-type="back_cover"
          data-front-matter-style={coverStyle}
          data-spine-side={spineSide}
          className="relative flex-1 overflow-hidden select-none"
          style={{
            backgroundColor: palette.clothBg,
            backgroundImage:
              spineSide === 'left'
                ? 'radial-gradient(circle at 68% 36%, rgba(255,255,255,0.045) 0%, rgba(0,0,0,0.14) 100%)'
                : 'radial-gradient(circle at 32% 36%, rgba(255,255,255,0.045) 0%, rgba(0,0,0,0.14) 100%)',
          }}
        >
          {book.layoutConfig.bindingStyle === 'thread' ? (
            <ThreadBindingSpine side={spineSide} threadColor={palette.threadColor} />
          ) : (
            <div
              aria-hidden="true"
              className={
                spineSide === 'left'
                  ? 'pointer-events-none absolute inset-y-0 left-[4%] w-px bg-black/20 shadow-[1px_0_0_rgba(255,255,255,0.08)]'
                  : 'pointer-events-none absolute inset-y-0 right-[4%] w-px bg-black/20 shadow-[-1px_0_0_rgba(255,255,255,0.08)]'
              }
            />
          )}
        </div>
      );
    }

    const custody = payload.custodyNote || FRONT_MATTER_CUSTODY_NOTE;
    return (
      <div
        data-front-matter-type="back_cover"
        data-front-matter-style="modern"
        className="flex flex-1 flex-col bg-[#FAFAF8] p-9 text-[#1F2933]"
      >
        <div className="flex flex-1 flex-col items-center justify-between border-y border-[#1F2933]/75 px-6 py-10 text-center">
          <div className="min-h-[20px] text-[12px] tracking-[0.28em] text-[#52606D]">
            {payload.eyebrow}
          </div>
          <div
            aria-hidden="true"
            className="w-10 border-t border-[#1F2933]/30 opacity-60"
          />
          <div className="text-[12px] tracking-[0.28em] text-[#52606D]">
            {custody}
          </div>
        </div>
      </div>
    );
  }

  // 3. 扉页正面
  if (page.type === 'title_page') {
    const titleStyle = normalizeTitleStyle(style);
    const titleActive = isFieldHighlighted(highlightedField, [
      'title.title',
      'cover.title',
      'bookName',
    ]);
    const subtitleActive = isFieldHighlighted(highlightedField, [
      'title.subtitle',
      'cover.subtitle',
    ]);
    const junwangActive = isFieldHighlighted(highlightedField, [
      'title.junwang',
      'cover.junwang',
    ]);
    const hallActive = isFieldHighlighted(highlightedField, [
      'title.hall',
      'cover.hall',
    ]);
    const volumeActive = isFieldHighlighted(highlightedField, [
      'title.volume',
      'cover.volume',
    ]);
    const dateActive = isFieldHighlighted(highlightedField, [
      'title.compilationDate',
    ]);

    const titleText = (payload.title ?? '').trim();
    const subtitleText = (payload.subtitle ?? '').trim();
    const junwangText = (payload.junwang ?? '').trim();
    const hallText = (payload.hallName ?? '').trim();
    const volumeText = (payload.volumeNo ?? '').trim();
    const dateText = (payload.compilationDate ?? '').trim();

    if (titleStyle !== 'modern') {
      const visual = TITLE_TEMPLATE_VISUALS[titleStyle];
      const subtitlePosClass = visual.insetFrame
        ? 'right-[9.5%] top-[10%]'
        : 'right-[7.5%] top-[6%]';
      const metaPosClass = visual.insetFrame
        ? 'bottom-[9.5%] left-[9.5%] rounded bg-[#F6F0E0]/75 px-1.5 py-1'
        : 'bottom-[7%] left-[7.5%]';

      return (
        <div
          data-front-matter-type="title_page"
          data-front-matter-style={titleStyle}
          className="relative flex-1 overflow-hidden text-[#1E1C1A] select-none"
          style={{ backgroundColor: visual.titlePaperBg }}
        >
          {visual.bgImageUrl ? (
            <img
              src={visual.bgImageUrl}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover"
            />
          ) : (
            <TitlePageDragonFrame />
          )}

          {/* 右上竖排副标题 */}
          {subtitleText && (
            <div
              data-field="title.subtitle"
              className={`absolute ${subtitlePosClass} z-10 whitespace-nowrap px-1 py-0.5 text-[#2C2824] ${highlightClass(subtitleActive)}`}
              style={fieldTextStyle('title.subtitle', titleStyle, payload, true)}
            >
              {subtitleText}
            </div>
          )}

          {/* 中轴居中大标题（夹于双竖细线之间） */}
          <div className="relative z-10 flex h-full w-full items-center justify-center px-24 py-20">
            {titleText && (
              <h1
                data-field="title.title"
                className={`whitespace-nowrap font-normal leading-none px-1.5 py-2 text-[#1A1816] ${highlightClass(titleActive)}`}
                style={fieldTextStyle('title.title', titleStyle, payload, true)}
              >
                {titleText}
              </h1>
            )}
          </div>

          {/* 左下双列竖排：右列「郡望·堂号 卷号」，左列「中文年月」 */}
          {(junwangText || hallText || volumeText || dateText) && (
            <div
              className={`absolute ${metaPosClass} z-10 flex flex-row-reverse items-start gap-2 text-[#2E2A26]`}
            >
              {(junwangText || hallText || volumeText) && (
                <div
                  className="flex flex-row items-center whitespace-nowrap"
                  style={{
                    writingMode: 'vertical-rl',
                    textOrientation: 'upright',
                    lineHeight: 1.2,
                  }}
                >
                  {junwangText && (
                    <span
                      data-field="title.junwang"
                      className={`px-0.5 ${highlightClass(junwangActive)}`}
                      style={fieldTextStyle('title.junwang', titleStyle, payload)}
                    >
                      {junwangText}
                    </span>
                  )}
                  {junwangText && hallText && <span className="my-0.5">·</span>}
                  {hallText && (
                    <span
                      data-field="title.hall"
                      className={`px-0.5 ${highlightClass(hallActive)}`}
                      style={fieldTextStyle('title.hall', titleStyle, payload)}
                    >
                      {hallText}
                    </span>
                  )}
                  {(junwangText || hallText) && volumeText && (
                    <span className="my-2" />
                  )}
                  {volumeText && (
                    <span
                      data-field="title.volume"
                      className={`px-0.5 ${highlightClass(volumeActive)}`}
                      style={fieldTextStyle('title.volume', titleStyle, payload)}
                    >
                      {volumeText}
                    </span>
                  )}
                </div>
              )}

              {dateText && (
                <div
                  data-field="title.compilationDate"
                  className={`whitespace-nowrap px-0.5 ${highlightClass(dateActive)}`}
                  style={fieldTextStyle(
                    'title.compilationDate',
                    titleStyle,
                    payload,
                    true,
                  )}
                >
                  {dateText}
                </div>
              )}
            </div>
          )}
        </div>
      );
    }

    // 现代素雅扉页正面
    return (
      <div
        data-front-matter-type="title_page"
        data-front-matter-style="modern"
        className="flex flex-1 flex-col bg-[#FAFAF8] p-10 text-[#1F2933]"
      >
        <div className="flex flex-1 flex-col items-center justify-between border-y border-[#1F2933]/75 px-6 py-10 text-center">
          <div className="flex min-h-[20px] items-center justify-center gap-1.5 text-[#52606D]">
            {junwangText && (
              <span
                data-field="title.junwang"
                className={highlightClass(junwangActive)}
                style={fieldTextStyle('title.junwang', 'modern', payload)}
              >
                {junwangText}
              </span>
            )}
            {junwangText && hallText && <span>·</span>}
            {hallText && (
              <span
                data-field="title.hall"
                className={highlightClass(hallActive)}
                style={fieldTextStyle('title.hall', 'modern', payload)}
              >
                {hallText}
              </span>
            )}
          </div>

          <div className="my-auto flex flex-col items-center gap-3.5 py-8">
            {titleText && (
              <h1
                data-field="title.title"
                className={`font-semibold leading-snug px-2 py-1 ${highlightClass(titleActive)}`}
                style={fieldTextStyle('title.title', 'modern', payload)}
              >
                {titleText}
              </h1>
            )}
            {subtitleText && (
              <p
                data-field="title.subtitle"
                className={`text-[#52606D] px-2 py-0.5 ${highlightClass(subtitleActive)}`}
                style={fieldTextStyle('title.subtitle', 'modern', payload)}
              >
                {subtitleText}
              </p>
            )}
          </div>

          <div className="flex flex-col items-center gap-1.5 text-[#52606D]">
            {volumeText && (
              <div
                data-field="title.volume"
                className={highlightClass(volumeActive)}
                style={fieldTextStyle('title.volume', 'modern', payload)}
              >
                {volumeText}
              </div>
            )}
            {dateText && (
              <div
                data-field="title.compilationDate"
                className={highlightClass(dateActive)}
                style={fieldTextStyle('title.compilationDate', 'modern', payload)}
              >
                {dateText}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 4. 扉页背面（版权页）
  const titleStyle = normalizeTitleStyle(style);
  const titleText = (payload.title ?? '').trim();
  const editorText = (payload.editor ?? '').trim();
  const responsibleEditorText = (payload.responsibleEditor ?? '').trim();
  const dateText = (payload.compilationDate ?? '').trim();
  const editorActive = isFieldHighlighted(highlightedField, ['title.editor']);
  const respActive = isFieldHighlighted(highlightedField, [
    'title.responsibleEditor',
  ]);
  const titleActive = isFieldHighlighted(highlightedField, [
    'title.title',
    'cover.title',
  ]);

  const titleTypo = resolveFieldTypography(
    'title.title',
    titleStyle,
    payload.fieldStyles,
  );
  const copyrightTitleFontStyle: React.CSSProperties = {
    fontFamily: getFrontMatterFontStack(titleTypo.fontFamily),
    fontWeight: titleTypo.fontFamily === 'qijic' ? 400 : 600,
  };

  if (titleStyle !== 'modern') {
    const visual = TITLE_TEMPLATE_VISUALS[titleStyle];
    return (
      <div
        data-front-matter-type="copyright"
        data-front-matter-style={titleStyle}
        className="relative flex flex-1 flex-col overflow-hidden text-[#1C1917] select-none"
        style={{ backgroundColor: visual.copyrightPaperBg }}
      >
        <CopyrightBackdropArtwork />

        {/* 中央水墨圆环小程序码 */}
        <div className="relative z-10 flex flex-1 items-center justify-center pt-12 pb-6">
          <CopyrightQrMedallion qrImageDataUrl={payload.qrImageDataUrl} />
        </div>

        {/* 左下简洁横排版权块 */}
        <div className="relative z-10 px-12 pb-14 pt-2 text-left">
          <div
            className="inline-flex flex-col gap-1.5 rounded px-2 py-1.5 backdrop-blur-[1px]"
            style={{ backgroundColor: `${visual.copyrightPaperBg}CC` }}
          >
            {titleText && (
              <div
                data-field="copyright.title"
                className={`text-[16px] tracking-[0.06em] text-[#1C1917] ${highlightClass(titleActive)}`}
                style={copyrightTitleFontStyle}
              >
                {titleText}
              </div>
            )}
            {editorText && (
              <div
                data-field="title.editor"
                className={`text-[#44403C] ${highlightClass(editorActive)}`}
                style={fieldTextStyle('title.editor', titleStyle, payload)}
              >
                主编：{editorText}
              </div>
            )}
            {responsibleEditorText && (
              <div
                data-field="title.responsibleEditor"
                className={`text-[#44403C] ${highlightClass(respActive)}`}
                style={fieldTextStyle(
                  'title.responsibleEditor',
                  titleStyle,
                  payload,
                )}
              >
                责任编辑：{responsibleEditorText}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 现代素雅版权页
  const footerNote = payload.footerNote || FRONT_MATTER_COPYRIGHT_FOOTER;
  return (
    <div
      data-front-matter-type="copyright"
      data-front-matter-style="modern"
      className="flex flex-1 flex-col bg-[#FAFAF8] p-10 text-[#1F2933]"
    >
      <div className="flex flex-1 flex-col justify-between border-y border-[#1F2933]/75 px-8 py-9">
        <div className="border-b border-[#1F2933]/25 pb-3 text-center text-[13px] font-semibold tracking-[0.35em] text-[#52606D]">
          版 权 信 息
        </div>

        <div className="my-auto flex flex-col items-center gap-6 py-4">
          <div className="flex flex-col items-center gap-2">
            <img
              src={
                sanitizeQrImageDataUrl(payload.qrImageDataUrl) ??
                BOOK_MINIPROGRAM_QR_DATA_URL
              }
              alt="扫码阅谱小程序码"
              className="h-[128px] w-[128px] rounded-lg border border-[#1F2933]/15 bg-white p-1.5 object-contain"
            />
            <span className="text-[12px] tracking-[0.18em] text-[#52606D]">
              扫码阅谱
            </span>
          </div>

          <div className="w-full max-w-[300px] space-y-2 border-t border-[#1F2933]/15 pt-4 text-left">
            {titleText && (
              <div
                data-field="copyright.title"
                className={`text-[16px] text-[#1F2933] ${highlightClass(titleActive)}`}
                style={copyrightTitleFontStyle}
              >
                {titleText}
              </div>
            )}
            {editorText && (
              <div
                data-field="title.editor"
                className={`text-[#52606D] ${highlightClass(editorActive)}`}
                style={fieldTextStyle('title.editor', 'modern', payload)}
              >
                主编：{editorText}
              </div>
            )}
            {responsibleEditorText && (
              <div
                data-field="title.responsibleEditor"
                className={`text-[#52606D] ${highlightClass(respActive)}`}
                style={fieldTextStyle(
                  'title.responsibleEditor',
                  'modern',
                  payload,
                )}
              >
                责任编辑：{responsibleEditorText}
              </div>
            )}
            {dateText && (
              <div className="text-[12px] text-[#52606D]">
                编修日期：{dateText}
              </div>
            )}
          </div>
        </div>

        <div className="border-t border-[#1F2933]/20 pt-3 text-center text-[12px] tracking-[0.26em] text-[#52606D]">
          {footerNote}
        </div>
      </div>
    </div>
  );
};
