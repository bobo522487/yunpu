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

  if (scene.kind === 'cover') {
    return (
      <CoverPageView scene={scene} highlightedField={highlightedField} />
    );
  }

  if (scene.kind === 'back_cover') {
    return <BackCoverPageView scene={scene} />;
  }

  if (scene.kind === 'title_page') {
    return (
      <TitlePageView scene={scene} highlightedField={highlightedField} />
    );
  }

  return (
    <CopyrightPageView scene={scene} highlightedField={highlightedField} />
  );
};
