import React from 'react';
import { getFrontMatterFontStack } from '../domain/bookCover';
import type { CopyrightPageScene } from '../domain/frontMatterScene';
import {
  CopyrightBackdropArtwork,
  CopyrightQrMedallion,
} from './FrontMatterArtwork';
import {
  fieldTextStyle,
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
    payload,
    title: titleText,
    editor: editorText,
    receiptNo,
    copyrightRows,
    qrSrc,
    footerNote,
    titleFontFamily,
    titleFontWeight,
  } = scene;
  const titleActive = isFieldHighlighted(highlightedField, [
    'title.title',
    'cover.title',
  ]);

  const rows =
    copyrightRows.length > 0
      ? copyrightRows
      : [
          ...(editorText
            ? [{ key: 'editor', label: '编者', value: editorText, fieldKey: 'title.editor' }]
            : []),
          ...(receiptNo
            ? [{ key: 'receiptNo', label: '领谱字号', value: receiptNo, fieldKey: 'title.archiveCode' }]
            : []),
        ];

  const copyrightTitleFontStyle: React.CSSProperties = {
    fontFamily: getFrontMatterFontStack(titleFontFamily),
    fontWeight: titleFontWeight,
  };

  if (!isModern) {
    return (
      <div
        data-front-matter-type="copyright"
        data-front-matter-style={titleStyle}
        className="relative flex flex-1 flex-col overflow-hidden text-[#1C1917] select-none"
        style={{ backgroundColor: visual.copyrightPaperBg }}
      >
        {payload.backgroundImageUrl ? (
          <img
            src={payload.backgroundImageUrl}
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
                  className={`text-[12px] text-[#44403C] tracking-[0.04em] ${highlightClass(rowActive)}`}
                  style={
                    row.key === 'editor'
                      ? fieldTextStyle('title.editor', titleStyle, payload)
                      : undefined
                  }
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

  // 现代素雅版权页
  return (
    <div
      data-front-matter-type="copyright"
      data-front-matter-style="modern"
      className="relative flex flex-1 flex-col overflow-hidden bg-white p-10 text-[#1F2933]"
    >
      {payload.backgroundImageUrl && (
        <img
          src={payload.backgroundImageUrl}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        />
      )}
      <div className="relative z-10 flex flex-1 flex-col justify-between border-y border-[#1F2933]/75 px-8 py-9">
        <div className="border-b border-[#1F2933]/25 pb-3 text-center text-[13px] font-semibold tracking-[0.35em] text-[#52606D]">
          版 权 信 息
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
                  className={`text-[12px] text-[#52606D] tracking-[0.04em] ${highlightClass(rowActive)}`}
                  style={
                    row.key === 'editor'
                      ? fieldTextStyle('title.editor', 'modern', payload)
                      : undefined
                  }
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
