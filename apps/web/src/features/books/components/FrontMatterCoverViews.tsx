import React from 'react';
import {
  COVER_TITLE_SLIP_RATIOS,
  type BackCoverScene,
  type CoverScene,
} from '../domain/frontMatterScene';
import { ThreadBindingSpine, VermilionSeal } from './FrontMatterArtwork';
import {
  fieldTextStyle,
  highlightClass,
  isFieldHighlighted,
} from './frontMatterStyleUtils';

export interface CoverPageViewProps {
  scene: CoverScene;
  highlightedField?: string | null;
}

export const CoverPageView: React.FC<CoverPageViewProps> = ({
  scene,
  highlightedField,
}) => {
  const {
    coverStyle,
    palette,
    isThreadBound,
    isThreadBinding,
    spineSide,
    payload,
    junwang: junwangText,
    hallName: hallText,
    fallbackEyebrow,
    title: titleText,
    subtitle: subtitleText,
    volumeNo: volumeText,
    editor: editorText,
    compilationDate: compilationDateText,
    sealText,
  } = scene;
  const colophonParts = [editorText, compilationDateText].filter(Boolean);
  const colophonText = colophonParts.join(' · ');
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

  if (isThreadBound) {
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
        {isThreadBinding ? (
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

        {/* 底部落款：编纂单位与成谱日期（受开关控制） */}
        {colophonText && (
          <div
            data-field="cover.colophon"
            className="pointer-events-none absolute inset-x-0 bottom-[6%] flex justify-center px-6"
          >
            <span
              className="text-[12px] tracking-[0.18em] text-center opacity-80"
              style={{ color: palette.slipBg }}
            >
              {colophonText}
            </span>
          </div>
        )}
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

        <div className="flex min-h-[24px] flex-col items-center justify-center gap-2">
          {volumeText && (
            <div
              data-field="cover.volume"
              className={`border-t border-[#1F2933]/25 px-4 pt-2 text-[#52606D] ${highlightClass(volumeActive)}`}
              style={fieldTextStyle('cover.volume', 'modern', payload)}
            >
              {volumeText}
            </div>
          )}
          {colophonText && (
            <div
              data-field="cover.colophon"
              className="text-[12px] tracking-[0.16em] text-[#52606D]"
            >
              {colophonText}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export interface BackCoverPageViewProps {
  scene: BackCoverScene;
}

export const BackCoverPageView: React.FC<BackCoverPageViewProps> = ({
  scene,
}) => {
  const {
    coverStyle,
    palette,
    isThreadBound,
    isThreadBinding,
    spineSide,
    eyebrow,
    custodyNote: custody,
  } = scene;

  if (isThreadBound) {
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
        {isThreadBinding ? (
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
        {custody && (
          <div
            data-field="back.custodyNote"
            className="pointer-events-none absolute inset-x-0 bottom-[10%] flex justify-center px-8"
          >
            <span
              className="text-[12px] tracking-[0.22em] text-center opacity-80"
              style={{ color: palette.slipBg }}
            >
              {custody}
            </span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      data-front-matter-type="back_cover"
      data-front-matter-style="modern"
      className="flex flex-1 flex-col bg-[#FAFAF8] p-9 text-[#1F2933]"
    >
      <div className="flex flex-1 flex-col items-center justify-between border-y border-[#1F2933]/75 px-6 py-10 text-center">
        <div className="min-h-[20px] text-[12px] tracking-[0.28em] text-[#52606D]">
          {eyebrow}
        </div>
        <div
          aria-hidden="true"
          className="w-10 border-t border-[#1F2933]/30 opacity-60"
        />
        <div
          data-field="back.custodyNote"
          className="min-h-[18px] text-[12px] tracking-[0.28em] text-[#52606D]"
        >
          {custody}
        </div>
      </div>
    </div>
  );
};
