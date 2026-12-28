import React from 'react';
import {
  getFrontMatterFontStack,
  resolveFieldTypography,
} from '../domain/bookCover';
import type { CopyrightPageScene } from '../domain/frontMatterScene';
import {
  CopyrightBackdropArtwork,
  CopyrightQrMedallion,
} from './FrontMatterArtwork';
import {
  highlightClass,
  isFieldHighlighted,
} from './frontMatterStyleUtils';

export interface CopyrightPageViewProps {
  scene: CopyrightPageScene;
  highlightedField?: string | null;
}

export const CopyrightPageView: React.FC<CopyrightPageViewProps> = ({
  scene,
  highlightedField,
}) => {
  const {
    titleStyle,
    visual,
    isModern,
    background,
    title: titleText,
    copyrightRows,
    qrSrc,
    footerNote,
    titleFontFamily,
    titleFontWeight,
  } = scene;
  const customBgUrl =
    background.kind === 'custom_image' ? background.url : undefined;
  const titleActive = isFieldHighlighted(highlightedField, [
    'title.title',
    'cover.title',
  ]);

  const rows = copyrightRows;

  const copyrightTitleFontStyle: React.CSSProperties = {
    fontFamily: getFrontMatterFontStack(titleFontFamily),
    fontWeight: titleFontWeight,
  };
  const copyrightBodyFontStyle: React.CSSProperties = {
    fontFamily: getFrontMatterFontStack(
      resolveFieldTypography('title.editor', titleStyle, scene.fieldStyles)
        .fontFamily,
    ),
  };

  if (!isModern) {
    return (
      <div
        data-front-matter-type="copyright"
        data-front-matter-style={titleStyle}
        className="relative flex flex-1 flex-col overflow-hidden text-[#1C1917] select-none"
        style={{ backgroundColor: visual.copyrightPaperBg }}
      >
        {customBgUrl ? (
          <img
            src={customBgUrl}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <CopyrightBackdropArtwork />
        )}

        {/* 中央水墨圆环小程序码 */}
        <div className="relative z-10 flex flex-1 items-center justify-center pt-12 pb-6">
          {qrSrc && <CopyrightQrMedallion qrImageDataUrl={qrSrc} />}
        </div>

        {/* 左下简洁横排版权块 */}
        <div className="relative z-10 px-12 pb-14 pt-2 text-left">
          <div
            className="inline-flex flex-col gap-1.5 rounded px-2.5 py-2 backdrop-blur-[1px]"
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
            {rows.map((row) => {
              const rowActive = row.fieldKey
                ? isFieldHighlighted(highlightedField, [row.fieldKey])
                : false;
              return (
                <div
                  key={row.key}
                  data-field={row.fieldKey ?? `copyright.${row.key}`}
                  style={copyrightBodyFontStyle}
                  className={`text-[12px] text-[#44403C] tracking-[0.04em] ${highlightClass(rowActive)}`}
                >
                  {row.label}：{row.value}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // 现代素雅版权页 / 无预设纯画布
  const isNonePreset = titleStyle === 'none';
  const effectiveBgColor =
    background.kind === 'solid' || background.kind === 'cloth'
      ? background.color
      : '#FFFFFF';
  return (
    <div
      data-front-matter-type="copyright"
      data-front-matter-style={isNonePreset ? 'none' : 'modern'}
      className="relative flex flex-1 flex-col overflow-hidden p-10 text-[#1F2933]"
      style={{ backgroundColor: effectiveBgColor }}
    >
      {customBgUrl && (
        <img
          src={customBgUrl}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        />
      )}
      <div
        className={`relative z-10 flex flex-1 flex-col justify-between px-8 py-9 ${
          isNonePreset ? '' : 'border-y border-[#1F2933]/75'
        }`}
      >
        <div className="border-b border-[#1F2933]/25 pb-3 text-center text-[13px] font-semibold tracking-[0.35em] text-[#52606D]">
          牌 记
        </div>

        <div className="my-auto flex flex-col items-center gap-6 py-4">
          {qrSrc && (
            <div className="flex flex-col items-center gap-2">
              <img
                src={qrSrc}
                alt="扫码阅谱小程序码"
                className="h-[128px] w-[128px] rounded-lg border border-[#1F2933]/15 bg-white p-1.5 object-contain"
              />
              <span className="text-[12px] tracking-[0.18em] text-[#52606D]">
                扫码阅谱
              </span>
            </div>
          )}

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
            {rows.map((row) => {
              const rowActive = row.fieldKey
                ? isFieldHighlighted(highlightedField, [row.fieldKey])
                : false;
              return (
                <div
                  key={row.key}
                  data-field={row.fieldKey ?? `copyright.${row.key}`}
                  style={copyrightBodyFontStyle}
                  className={`text-[12px] text-[#52606D] tracking-[0.04em] ${highlightClass(rowActive)}`}
                >
                  {row.label}：{row.value}
                </div>
              );
            })}
          </div>
        </div>

        <div className="border-t border-[#1F2933]/20 pt-3 text-center text-[12px] tracking-[0.26em] text-[#52606D]">
          {footerNote}
        </div>
      </div>
    </div>
  );
};
