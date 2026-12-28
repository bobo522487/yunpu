import React from 'react';
import {
  getFrontMatterFontStack,
  resolveFieldTypography,
} from '../domain/bookCover';
import type { TitlePageScene } from '../domain/frontMatterScene';
import { TitlePageDragonFrame } from './FrontMatterArtwork';
import {
  fieldTextStyle,
  highlightClass,
  isFieldHighlighted,
} from './frontMatterStyleUtils';

export interface TitlePageViewProps {
  scene: TitlePageScene;
  highlightedField?: string | null;
}

export const TitlePageView: React.FC<TitlePageViewProps> = ({
  scene,
  highlightedField,
}) => {
  const {
    titleStyle,
    visual,
    isModern,
    background,
    payload,
    title: titleText,
    subtitle: subtitleText,
    junwang: junwangText,
    hallName: hallText,
    volumeNo: volumeText,
    compilationDate: dateText,
    receiptNo,
  } = scene;
  const bgImageUrl =
    background.kind === 'custom_image' || background.kind === 'template_image'
      ? background.url
      : undefined;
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
  const archiveCodeActive = isFieldHighlighted(highlightedField, [
    'title.archiveCode',
  ]);
  const archiveCodeFontFamily = getFrontMatterFontStack(
    resolveFieldTypography('title.archiveCode', titleStyle, payload.fieldStyles)
      .fontFamily,
  );

  if (!isModern) {
    const subtitlePosClass = visual.insetFrame
      ? 'right-[9.5%] top-[10%]'
      : 'right-[7.5%] top-[6%]';
    const metaPosClass = visual.insetFrame
      ? 'bottom-[9.5%] left-[9.5%] rounded bg-white/80 px-1.5 py-1'
      : 'bottom-[7%] left-[7.5%]';

    return (
      <div
        data-front-matter-type="title_page"
        data-front-matter-style={titleStyle}
        className="relative flex-1 overflow-hidden text-[#1E1C1A] select-none"
        style={{ backgroundColor: visual.titlePaperBg }}
      >
        {bgImageUrl ? (
          <img
            src={bgImageUrl}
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

        {/* 左下竖排元数据：右列「郡望·堂号 卷号」，中列「编撰日期」，左列「领谱字号」 */}
        {(junwangText || hallText || volumeText || dateText || receiptNo) && (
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

            {receiptNo && (
              <div
                data-field="title.archiveCode"
                className={`whitespace-nowrap px-0.5 text-[12px] tracking-[0.08em] text-[#44403C] ${highlightClass(archiveCodeActive)}`}
                style={{
                  fontFamily: archiveCodeFontFamily,
                  writingMode: 'vertical-rl',
                  textOrientation: 'upright',
                  lineHeight: 1.2,
                }}
              >
                领谱字号：{receiptNo}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // 现代素雅扉页正面 / 无预设纯画布
  const isNonePreset = titleStyle === 'none';
  const effectiveBgColor =
    background.kind === 'solid' || background.kind === 'cloth'
      ? background.color
      : '#FFFFFF';
  return (
    <div
      data-front-matter-type="title_page"
      data-front-matter-style={isNonePreset ? 'none' : 'modern'}
      className="relative flex flex-1 flex-col overflow-hidden p-10 text-[#1F2933]"
      style={{ backgroundColor: effectiveBgColor }}
    >
      {bgImageUrl && (
        <img
          src={bgImageUrl}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        />
      )}
      <div
        className={`relative z-10 flex flex-1 flex-col items-center justify-between px-6 py-10 text-center ${
          isNonePreset ? '' : 'border-y border-[#1F2933]/75'
        }`}
      >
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
          {receiptNo && (
            <div
              data-field="title.archiveCode"
              style={{ fontFamily: archiveCodeFontFamily }}
              className={`text-[12px] tracking-[0.08em] text-[#52606D] ${highlightClass(archiveCodeActive)}`}
            >
              领谱字号：{receiptNo}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
