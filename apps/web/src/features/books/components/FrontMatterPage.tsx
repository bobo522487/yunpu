import React from 'react';
import { resolveFrontMatterScene } from '../domain/frontMatterScene';
import type { BookRecord, CompiledPage } from '../types';
import { CopyrightPageView } from './FrontMatterCopyrightViews';
import {
  BackCoverPageView,
  CoverPageView,
} from './FrontMatterCoverViews';
import { TitlePageView } from './FrontMatterTitleViews';
import { FrontMatterCustomWidgetsOverlay } from './CompiledCanvasPageBody';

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

  const customWidgets =
    book.layoutConfig.publishingMeta?.customPageWidgets?.[scene.kind];

  let content: React.ReactNode;
  switch (scene.kind) {
    case 'cover_inside':
    case 'back_cover_inside': {
      const bgUrl =
        scene.background.kind === 'custom_image' ? scene.background.url : null;
      const bgColor =
        scene.background.kind === 'solid' || scene.background.kind === 'cloth'
          ? scene.background.color
          : scene.background.fallbackColor;
      content = (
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
      break;
    }
    case 'cover':
      content = (
        <CoverPageView scene={scene} highlightedField={highlightedField} />
      );
      break;
    case 'back_cover':
      content = <BackCoverPageView scene={scene} />;
      break;
    case 'title_page':
      content = (
        <TitlePageView scene={scene} highlightedField={highlightedField} />
      );
      break;
    case 'copyright':
      content = (
        <CopyrightPageView scene={scene} highlightedField={highlightedField} />
      );
      break;
  }

  if (!customWidgets || customWidgets.length === 0) {
    return <>{content}</>;
  }

  return (
    <div className="relative flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      {content}
      <FrontMatterCustomWidgetsOverlay widgets={customWidgets} />
    </div>
  );
};
