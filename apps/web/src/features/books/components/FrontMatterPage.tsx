import React from 'react';
import { resolveFrontMatterScene } from '../domain/frontMatterScene';
import type { BookRecord, CompiledPage } from '../types';
import { CopyrightPageView } from './FrontMatterCopyrightViews';
import {
  BackCoverPageView,
  CoverPageView,
} from './FrontMatterCoverViews';
import { TitlePageView } from './FrontMatterTitleViews';

export interface FrontMatterPageProps {
  page: CompiledPage;
  book: BookRecord;
  resolvedHall?: string;
  highlightedField?: string | null;
  qrImageDataUrl?: string;
}

export const FrontMatterPage: React.FC<FrontMatterPageProps> = ({
  page,
  book,
  resolvedHall,
  highlightedField,
  qrImageDataUrl,
}) => {
  const scene = resolveFrontMatterScene({
    page,
    book,
    resolvedHall,
    qrImageDataUrl,
  });

  switch (scene.kind) {
    case 'cover_inside':
    case 'back_cover_inside': {
      const bgUrl =
        scene.background.kind === 'custom_image' ? scene.background.url : null;
      const bgColor =
        scene.background.kind === 'solid' || scene.background.kind === 'cloth'
          ? scene.background.color
          : scene.background.fallbackColor;
      return (
        <div
          data-blank-liner-type={scene.kind}
          aria-label={page.title || '空白内衬页'}
          className="relative h-full min-h-0 flex-1 overflow-hidden bg-white"
          style={bgColor ? { backgroundColor: bgColor } : undefined}
        >
          {bgUrl && (
            <img
              src={bgUrl}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover"
            />
          )}
        </div>
      );
    }
    case 'cover':
      return (
        <CoverPageView scene={scene} highlightedField={highlightedField} />
      );
    case 'back_cover':
      return <BackCoverPageView scene={scene} />;
    case 'title_page':
      return (
        <TitlePageView scene={scene} highlightedField={highlightedField} />
      );
    case 'copyright':
      return (
        <CopyrightPageView scene={scene} highlightedField={highlightedField} />
      );
  }
};
