import React from 'react';
import { getCoverPatternCssUrl } from '../domain/bookCover';
import {
  COVER_TITLE_SLIP_RATIOS,
  type BackCoverScene,
  type CoverScene,
} from '../domain/frontMatterScene';

function renderVerticalDotPair(text: string): React.ReactNode {
  const parts = text.split('·').filter(Boolean);
  if (parts.length <= 1) return text;
  return parts.map((part, idx) => (
    <React.Fragment key={`${part}-${idx}`}>
      {idx > 0 && <span className="my-1 opacity-85">·</span>}
      <span>{part}</span>
    </React.Fragment>
  ));
}

function isLightClothBg(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return r * 0.299 + g * 0.587 + b * 0.114 > 170;
}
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
    sealText,
    coverPattern,
    coverTitleSlipStyle,
  } = scene;
  const customBgUrl = payload.backgroundImageUrl;
  const lightCloth = isLightClothBg(palette.clothBg);
  const patternUrl = getCoverPatternCssUrl(
    coverPattern,
    lightCloth ? '#1F2933' : '#FFFFFF',
  );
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
        data-cover-pattern={coverPattern}
        style={{
          backgroundColor: palette.clothBg,
          backgroundImage: customBgUrl
            ? undefined
            : [
                patternUrl,
                spineSide === 'right'
                  ? 'radial-gradient(circle at 32% 36%, rgba(255,255,255,0.045) 0%, rgba(0,0,0,0.14) 100%)'
                  : 'radial-gradient(circle at 68% 36%, rgba(255,255,255,0.045) 0%, rgba(0,0,0,0.14) 100%)',
              ]
                .filter(Boolean)
                .join(', '),
          backgroundRepeat: !customBgUrl && patternUrl ? 'repeat, no-repeat' : 'no-repeat',
        }}
      >
        {customBgUrl && (
          <img
            src={customBgUrl}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          />
        )}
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
                    className={`flex flex-row items-center whitespace-nowrap px-0.5 ${highlightClass(volumeActive)}`}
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
                    {renderVerticalDotPair(volumeText)}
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
                    className={`flex flex-row items-center whitespace-nowrap px-0.5 opacity-90 ${highlightClass(subtitleActive)}`}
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
                    {renderVerticalDotPair(subtitleText)}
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

  // 现代精装封面（支持 4 色底色 + 暗纹 + 题签框白色/鎏金联动）
  const isGoldSlip = coverTitleSlipStyle === 'gold';
  const modernInk = lightCloth
    ? isGoldSlip ? '#8C6209' : '#1F2933'
    : isGoldSlip ? '#F4DA6B' : '#FDFBF7';
  const modernSubInk = lightCloth ? '#52606D' : isGoldSlip ? 'rgba(244,218,107,0.9)' : 'rgba(253,251,247,0.82)';
  const modernBorder = lightCloth
    ? isGoldSlip ? '#B38528' : 'rgba(31,41,51,0.65)'
    : isGoldSlip ? 'rgba(244,218,107,0.78)' : 'rgba(253,251,247,0.5)';
  return (
    <div
      data-front-matter-type="cover"
      data-front-matter-style="modern"
      data-cover-color={coverStyle}
      data-cover-pattern={coverPattern}
      className="relative flex flex-1 flex-col overflow-hidden p-9"
      style={{
        backgroundColor: palette.clothBg,
        backgroundImage: customBgUrl ? undefined : patternUrl,
        backgroundRepeat: !customBgUrl && patternUrl ? 'repeat' : undefined,
        color: modernInk,
      }}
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
        className="relative z-10 flex flex-1 flex-col items-center justify-between border-y px-6 py-10 text-center"
        style={{ borderColor: modernBorder }}
      >
        <div
          className="flex min-h-[24px] items-center justify-center gap-1.5"
          style={{ color: modernSubInk }}
        >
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
              className={`px-2 py-0.5 ${highlightClass(subtitleActive)}`}
              style={{
                ...fieldTextStyle('cover.subtitle', 'modern', payload),
                color: modernSubInk,
              }}
            >
              {subtitleText}
            </p>
          )}
        </div>

        <div className="flex min-h-[24px] flex-col items-center justify-center gap-2">
          {volumeText && (
            <div
              data-field="cover.volume"
              className={`border-t px-4 pt-2 ${highlightClass(volumeActive)}`}
              style={{
                ...fieldTextStyle('cover.volume', 'modern', payload),
                borderColor: modernBorder,
                color: modernSubInk,
              }}
            >
              {volumeText}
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
    payload,
    eyebrow,
    custodyNote: custody,
    sealText,
    coverPattern,
  } = scene;
  const customBackBgUrl = payload.backgroundImageUrl;
  const lightCloth = isLightClothBg(palette.clothBg);
  const patternUrl = getCoverPatternCssUrl(
    coverPattern,
    lightCloth ? '#1F2933' : '#FFFFFF',
  );

  if (isThreadBound) {
    return (
      <div
        data-front-matter-type="back_cover"
        data-front-matter-style={coverStyle}
        data-cover-pattern={coverPattern}
        data-spine-side={spineSide}
        className="relative flex-1 overflow-hidden select-none"
        style={{
          backgroundColor: palette.clothBg,
          backgroundImage: customBackBgUrl
            ? undefined
            : [
                patternUrl,
                spineSide === 'left'
                  ? 'radial-gradient(circle at 68% 36%, rgba(255,255,255,0.045) 0%, rgba(0,0,0,0.14) 100%)'
                  : 'radial-gradient(circle at 32% 36%, rgba(255,255,255,0.045) 0%, rgba(0,0,0,0.14) 100%)',
              ]
                .filter(Boolean)
                .join(', '),
          backgroundRepeat: !customBackBgUrl && patternUrl ? 'repeat, no-repeat' : 'no-repeat',
        }}
      >
        {customBackBgUrl && (
          <img
            src={customBackBgUrl}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          />
        )}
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
        {eyebrow && (
          <div
            data-field="back.eyebrow"
            className="pointer-events-none absolute inset-x-0 top-[9%] flex justify-center px-8"
          >
            <span
              className="text-[12px] tracking-[0.28em] text-center opacity-[0.86]"
              style={{ color: lightCloth ? '#1F2933' : palette.slipBg }}
            >
              {eyebrow}
            </span>
          </div>
        )}
        {sealText && (
          <div
            data-field="back.seal"
            className="pointer-events-none absolute inset-x-0 bottom-[20%] flex justify-center"
          >
            <VermilionSeal
              sealText={sealText}
              size={34}
              sealBg={palette.sealBg}
            />
          </div>
        )}
        {custody && (
          <div
            data-field="back.custodyNote"
            className="pointer-events-none absolute inset-x-0 bottom-[9%] flex justify-center px-8"
          >
            <span
              className="text-[11px] tracking-[0.24em] text-center opacity-[0.78]"
              style={{ color: lightCloth ? '#1F2933' : palette.slipBg }}
            >
              {custody}
            </span>
          </div>
        )}
      </div>
    );
  }

  const modernInk = lightCloth ? '#1F2933' : palette.slipBg;
  const modernSubInk = lightCloth ? '#52606D' : 'rgba(250,245,235,0.82)';
  const modernBorder = lightCloth ? 'rgba(31,41,51,0.75)' : 'rgba(244,218,107,0.55)';
  return (
    <div
      data-front-matter-type="back_cover"
      data-front-matter-style="modern"
      data-cover-color={coverStyle}
      data-cover-pattern={coverPattern}
      className="relative flex flex-1 flex-col overflow-hidden p-9"
      style={{
        backgroundColor: palette.clothBg,
        backgroundImage: customBackBgUrl ? undefined : patternUrl,
        backgroundRepeat: !customBackBgUrl && patternUrl ? 'repeat' : undefined,
        color: modernInk,
      }}
    >
      {customBackBgUrl && (
        <img
          src={customBackBgUrl}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        />
      )}
      <div
        className="relative z-10 flex flex-1 flex-col items-center border-y px-6 py-10 text-center"
        style={{ borderColor: modernBorder }}
      >
        <div
          className="min-h-[20px] text-[12px] tracking-[0.28em]"
          style={{ color: modernSubInk }}
        >
          {eyebrow}
        </div>
        {sealText && (
          <div
            data-field="back.seal"
            className="pointer-events-none absolute inset-x-0 bottom-[22%] flex justify-center"
          >
            <VermilionSeal
              sealText={sealText}
              size={38}
              sealBg={palette.sealBg}
            />
          </div>
        )}
        {custody && (
          <div
            data-field="back.custodyNote"
            className="pointer-events-none absolute inset-x-0 bottom-[8%] flex justify-center px-6 text-[11px] tracking-[0.26em] opacity-[0.78]"
            style={{ color: modernSubInk }}
          >
            {custody}
          </div>
        )}
      </div>
    </div>
  );
};
