import type { CoreFrontMatterPayload } from '@yunpu/genealogy-core';
import React from 'react';
import {
  buildFrontMatterPages,
  FRONT_MATTER_COPYRIGHT_FOOTER,
  FRONT_MATTER_CUSTODY_NOTE,
} from '../domain/bookFrontMatter';
import type {
  BookFrontMatterStyle,
  BookRecord,
  CompiledPage,
} from '../types';

export type FrontMatterPageType =
  | 'cover'
  | 'back_cover'
  | 'title_page'
  | 'copyright';

export function isFrontMatterPageType(
  type: CompiledPage['type'],
): type is FrontMatterPageType {
  return (
    type === 'cover' ||
    type === 'back_cover' ||
    type === 'title_page' ||
    type === 'copyright'
  );
}

export interface FrontMatterPageProps {
  page: CompiledPage;
  book: BookRecord;
  resolvedHall?: string;
  highlightedField?: string | null;
}

function resolvePayload(
  page: CompiledPage,
  book: BookRecord,
  resolvedHall?: string,
): { payload: CoreFrontMatterPayload; style: BookFrontMatterStyle } {
  if (page.frontMatter) {
    return {
      payload: page.frontMatter,
      style: page.pageTemplate ?? page.frontMatter.style ?? 'traditional',
    };
  }
  const built = buildFrontMatterPages(book, { resolvedHall });
  const map: Record<FrontMatterPageType, CompiledPage> = {
    cover: built.coverSpread[0],
    back_cover: built.coverSpread[1],
    title_page: built.titleSpread[0],
    copyright: built.titleSpread[1],
  };
  const fallbackPage =
    map[page.type as FrontMatterPageType] ?? built.coverSpread[0];
  return {
    payload: fallbackPage.frontMatter ?? { style: 'traditional' },
    style: fallbackPage.pageTemplate ?? 'traditional',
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
    ? 'outline-2 outline-primary outline-offset-2 rounded-[2px] bg-primary/[0.06] transition-[outline-color,background-color] duration-150 motion-reduce:transition-none'
    : '';
}

export const FrontMatterPage: React.FC<FrontMatterPageProps> = ({
  page,
  book,
  resolvedHall,
  highlightedField,
}) => {
  const { payload, style } = resolvePayload(page, book, resolvedHall);
  const isTraditional = style === 'traditional';

  const surfaceClass = isTraditional
    ? 'bg-[#F4EEE2] text-[#2B2118]'
    : 'bg-[#FAFAF8] text-[#1F2933]';
  const mutedColor = isTraditional ? 'text-[#6B5C4D]' : 'text-[#52606D]';
  const ruleColor = isTraditional ? 'border-[#2B2118]/35' : 'border-[#1F2933]/25';

  // 1. 封面（封一）
  if (page.type === 'cover') {
    const eyebrowActive = isFieldHighlighted(highlightedField, [
      'cover.junwang',
      'cover.hall',
    ]);
    const titleActive = isFieldHighlighted(highlightedField, ['bookName']);
    const subtitleActive = isFieldHighlighted(highlightedField, [
      'cover.ancestorLine',
      'cover.editionNo',
    ]);
    const volumeActive = isFieldHighlighted(highlightedField, ['cover.volume']);

    if (isTraditional) {
      return (
        <div
          data-front-matter-type="cover"
          data-front-matter-style="traditional"
          className={`flex-1 flex flex-col p-6 ${surfaceClass}`}
        >
          <div className="flex-1 border-[3px] border-double border-[#2B2118] px-7 py-9 flex flex-col items-center justify-between text-center">
            <div className="min-h-[22px] flex items-center justify-center">
              {payload.eyebrow && (
                <div
                  data-field="cover.eyebrow"
                  className={`text-[13px] tracking-[0.35em] ${mutedColor} px-1.5 py-0.5 ${highlightClass(eyebrowActive)}`}
                >
                  {payload.eyebrow}
                </div>
              )}
            </div>

            <div className="flex-1 flex flex-row-reverse items-center justify-center gap-5 py-6">
              <h1
                data-field="bookName"
                className={`text-[32px] font-bold tracking-[0.28em] leading-tight px-2 py-2 ${highlightClass(titleActive)}`}
                style={{
                  writingMode: 'vertical-rl',
                  textOrientation: 'upright',
                }}
              >
                {payload.title || book.bookName}
              </h1>
              {payload.subtitle && (
                <p
                  data-field="cover.subtitle"
                  className={`text-[14px] tracking-[0.22em] ${mutedColor} px-1 py-1 ${highlightClass(subtitleActive)}`}
                  style={{
                    writingMode: 'vertical-rl',
                    textOrientation: 'upright',
                  }}
                >
                  {payload.subtitle}
                </p>
              )}
            </div>

            <div className="min-h-[24px] flex items-center justify-center">
              {payload.volumeNo && (
                <div
                  data-field="cover.volume"
                  className={`text-[13px] tracking-[0.25em] border-t border-[#2B2118]/30 pt-2.5 px-4 ${highlightClass(volumeActive)}`}
                >
                  {payload.volumeNo}
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }

    return (
      <div
        data-front-matter-type="cover"
        data-front-matter-style="modern"
        className={`flex-1 flex flex-col p-9 ${surfaceClass}`}
      >
        <div className="flex-1 border-y border-[#1F2933]/75 py-10 px-6 flex flex-col items-center justify-between text-center">
          <div className="min-h-[22px] flex items-center justify-center">
            {payload.eyebrow && (
              <div
                data-field="cover.eyebrow"
                className={`text-[12px] tracking-[0.32em] uppercase ${mutedColor} px-2 py-0.5 ${highlightClass(eyebrowActive)}`}
              >
                {payload.eyebrow}
              </div>
            )}
          </div>

          <div className="my-auto flex flex-col items-center gap-4 py-8">
            <h1
              data-field="bookName"
              className={`text-[30px] font-bold tracking-[0.18em] leading-snug px-2 py-1 ${highlightClass(titleActive)}`}
            >
              {payload.title || book.bookName}
            </h1>
            {payload.subtitle && (
              <p
                data-field="cover.subtitle"
                className={`text-[14px] tracking-[0.16em] ${mutedColor} px-2 py-0.5 ${highlightClass(subtitleActive)}`}
              >
                {payload.subtitle}
              </p>
            )}
          </div>

          <div className="min-h-[24px] flex items-center justify-center">
            {payload.volumeNo && (
              <div
                data-field="cover.volume"
                className={`text-[13px] tracking-[0.22em] ${mutedColor} px-3 py-0.5 border-t ${ruleColor} pt-2 ${highlightClass(volumeActive)}`}
              >
                {payload.volumeNo}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 2. 封底（封四）
  if (page.type === 'back_cover') {
    const summaryActive = isFieldHighlighted(highlightedField, ['back.summary']);
    const archiveActive = isFieldHighlighted(highlightedField, [
      'back.archiveCode',
      'copyright.archiveCode',
    ]);
    const custody = payload.custodyNote || FRONT_MATTER_CUSTODY_NOTE;

    return (
      <div
        data-front-matter-type="back_cover"
        data-front-matter-style={style}
        className={`flex-1 flex flex-col ${isTraditional ? 'p-6' : 'p-9'} ${surfaceClass}`}
      >
        <div
          className={`flex-1 flex flex-col justify-between ${
            isTraditional
              ? 'border-[3px] border-double border-[#2B2118] px-8 py-10'
              : 'border-y border-[#1F2933]/75 px-6 py-10'
          }`}
        >
          <div className="min-h-[20px] text-center">
            {payload.eyebrow && (
              <div className={`text-[12px] tracking-[0.3em] ${mutedColor}`}>
                {payload.eyebrow}
              </div>
            )}
          </div>

          <div className="my-auto py-8 flex flex-col items-center">
            {payload.summary ? (
              <p
                data-field="back.summary"
                className={`max-w-[88%] text-[13px] leading-[1.95] tracking-[0.06em] text-left whitespace-pre-wrap px-2 py-1.5 ${highlightClass(summaryActive)}`}
              >
                {payload.summary}
              </p>
            ) : (
              <div
                aria-hidden="true"
                className={`w-10 border-t ${ruleColor} opacity-60`}
              />
            )}
          </div>

          <div className="flex flex-col items-center gap-2 text-center">
            <div
              className={`text-[12px] tracking-[0.28em] ${mutedColor}`}
            >
              {custody}
            </div>
            {payload.archiveCode && (
              <div
                data-field="back.archiveCode"
                className={`text-[12px] font-mono tracking-[0.14em] ${mutedColor} px-2 py-0.5 ${highlightClass(archiveActive)}`}
              >
                {payload.archiveCode}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 3. 扉页正面
  if (page.type === 'title_page') {
    const titleActive = isFieldHighlighted(highlightedField, ['bookName']);
    const subtitleActive = isFieldHighlighted(highlightedField, [
      'title.ancestorLine',
      'title.editionNo',
    ]);
    const publisherActive = isFieldHighlighted(highlightedField, [
      'title.publisher',
    ]);
    const dateActive = isFieldHighlighted(highlightedField, [
      'title.compilationDate',
    ]);

    if (isTraditional) {
      return (
        <div
          data-front-matter-type="title_page"
          data-front-matter-style="traditional"
          className={`flex-1 flex flex-col p-6 ${surfaceClass}`}
        >
          <div className="flex-1 border-[3px] border-double border-[#2B2118] px-7 py-9 flex flex-col items-center justify-between text-center">
            <div className="min-h-[22px] flex items-center justify-center">
              {payload.eyebrow && (
                <div
                  data-field="title.eyebrow"
                  className={`text-[13px] tracking-[0.32em] ${mutedColor}`}
                >
                  {payload.eyebrow}
                </div>
              )}
            </div>

            <div className="flex-1 flex flex-row-reverse items-center justify-center gap-5 py-6">
              <h1
                data-field="bookName"
                className={`text-[28px] font-bold tracking-[0.26em] leading-tight px-2 py-2 ${highlightClass(titleActive)}`}
                style={{
                  writingMode: 'vertical-rl',
                  textOrientation: 'upright',
                }}
              >
                {payload.title || book.bookName}
              </h1>
              {payload.subtitle && (
                <p
                  data-field="title.subtitle"
                  className={`text-[14px] tracking-[0.2em] ${mutedColor} px-1 py-1 ${highlightClass(subtitleActive)}`}
                  style={{
                    writingMode: 'vertical-rl',
                    textOrientation: 'upright',
                  }}
                >
                  {payload.subtitle}
                </p>
              )}
            </div>

            <div className="flex flex-col items-center gap-1.5 min-h-[38px] justify-end">
              {payload.publisher && (
                <div
                  data-field="title.publisher"
                  className={`text-[13px] tracking-[0.18em] px-2 py-0.5 ${highlightClass(publisherActive)}`}
                >
                  {payload.publisher}
                </div>
              )}
              {payload.compilationDate && (
                <div
                  data-field="title.compilationDate"
                  className={`text-[12px] tracking-[0.16em] ${mutedColor} px-2 py-0.5 ${highlightClass(dateActive)}`}
                >
                  {payload.compilationDate}
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }

    return (
      <div
        data-front-matter-type="title_page"
        data-front-matter-style="modern"
        className={`flex-1 flex flex-col p-9 ${surfaceClass}`}
      >
        <div className="flex-1 border-y border-[#1F2933]/75 py-10 px-6 flex flex-col items-center justify-between text-center">
          <div className="min-h-[20px]">
            {payload.eyebrow && (
              <div className={`text-[12px] tracking-[0.28em] ${mutedColor}`}>
                {payload.eyebrow}
              </div>
            )}
          </div>

          <div className="my-auto flex flex-col items-center gap-3.5 py-8">
            <h1
              data-field="bookName"
              className={`text-[26px] font-bold tracking-[0.16em] leading-snug px-2 py-1 ${highlightClass(titleActive)}`}
            >
              {payload.title || book.bookName}
            </h1>
            {payload.subtitle && (
              <p
                data-field="title.subtitle"
                className={`text-[13px] tracking-[0.14em] ${mutedColor} px-2 py-0.5 ${highlightClass(subtitleActive)}`}
              >
                {payload.subtitle}
              </p>
            )}
          </div>

          <div className="flex flex-col items-center gap-1.5 min-h-[38px] justify-end">
            {payload.publisher && (
              <div
                data-field="title.publisher"
                className={`text-[13px] tracking-[0.12em] px-2 py-0.5 ${highlightClass(publisherActive)}`}
              >
                {payload.publisher}
              </div>
            )}
            {payload.compilationDate && (
              <div
                data-field="title.compilationDate"
                className={`text-[12px] tracking-[0.12em] ${mutedColor} px-2 py-0.5 ${highlightClass(dateActive)}`}
              >
                {payload.compilationDate}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 4. 扉页背面（版权 / 牌记）
  const rows = payload.copyrightRows ?? [];
  const footerNote = payload.footerNote || FRONT_MATTER_COPYRIGHT_FOOTER;

  return (
    <div
      data-front-matter-type="copyright"
      data-front-matter-style={style}
      className={`flex-1 flex flex-col ${isTraditional ? 'p-6' : 'p-9'} ${surfaceClass}`}
    >
      <div
        className={`flex-1 flex flex-col justify-between ${
          isTraditional
            ? 'border-[3px] border-double border-[#2B2118] px-7 py-8'
            : 'border-y border-[#1F2933]/75 px-6 py-8'
        }`}
      >
        <div
          className={`text-center pb-3 border-b ${ruleColor} text-[13px] font-semibold tracking-[0.35em]`}
        >
          {isTraditional ? '版 权 牌 记' : '版 权 信 息'}
        </div>

        <div className="flex-1 py-5 flex flex-col justify-center">
          <dl className="space-y-2.5 text-[12px] leading-[1.75]">
            {rows.map((row) => {
              const active = Boolean(
                row.fieldKey &&
                  highlightedField &&
                  highlightedField === row.fieldKey,
              );
              return (
                <div
                  key={row.key}
                  data-field={row.fieldKey}
                  className={`flex items-baseline gap-3 px-1.5 py-0.5 ${highlightClass(active)}`}
                >
                  <dt
                    className={`w-[72px] shrink-0 text-right ${mutedColor} tracking-[0.1em]`}
                  >
                    {row.label}
                  </dt>
                  <dd
                    className={`flex-1 min-w-0 font-medium break-words ${
                      row.multiline ? 'whitespace-pre-wrap' : ''
                    }`}
                  >
                    {row.value}
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>

        <div
          className={`text-center pt-3 border-t ${ruleColor} text-[12px] tracking-[0.26em] ${mutedColor}`}
        >
          {footerNote}
        </div>
      </div>
    </div>
  );
};
