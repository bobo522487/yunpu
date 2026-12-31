import type { JSONContent } from '@tiptap/react';
import type { MediaAssetDto } from '@yunpu/shared';
import { articleAssetUrl } from '../api';
import { extractAssetFileName } from './articleAssetUtils';
import type { MentionCandidate } from './personMention';

export function createEmptyArticleDoc(): JSONContent {
  return {
    type: 'doc',
    content: [{ type: 'paragraph' }],
  };
}

export function flattenMentionCandidates(
  projectId: string | undefined,
  personsByChart: Record<string, Array<{ id: string; displayName: string }>>,
  graphIndexByChart: Record<
    string,
    { projectionByPerson: ReadonlyMap<string, { generation: number }> }
  >,
): MentionCandidate[] {
  if (!projectId) return [];
  const prefix = `${projectId}::`;
  const result: MentionCandidate[] = [];
  for (const [key, persons] of Object.entries(personsByChart)) {
    if (!key.startsWith(prefix)) continue;
    const chartId = key.slice(prefix.length);
    const projectionByPerson = graphIndexByChart[key]?.projectionByPerson;
    for (const person of persons) {
      const gen = projectionByPerson?.get(person.id)?.generation;
      result.push({
        personId: person.id,
        chartId,
        name: person.displayName || '未命名',
        generation: typeof gen === 'number' ? gen + 1 : 1,
      });
    }
  }
  return result;
}

export interface LibraryImageNodeSpec {
  type: 'imagePlus' | 'paragraph';
  attrs?: {
    assetId: string;
    src: string;
    alt: string;
    caption: string;
    width: string;
    alignment: 'center';
  };
}

export function buildLibraryImageNodes(
  projectId: string,
  selectedAssets: readonly MediaAssetDto[],
  atDocEnd: boolean,
): LibraryImageNodeSpec[] {
  const imageNodes: LibraryImageNodeSpec[] = selectedAssets.map((asset) => {
    const fileName = extractAssetFileName(asset.objectKey);
    const label = asset.title || fileName;
    return {
      type: 'imagePlus',
      attrs: {
        assetId: fileName,
        src: articleAssetUrl(projectId, fileName),
        alt: label,
        caption: '',
        width: '60%',
        alignment: 'center',
      },
    };
  });
  return atDocEnd ? [...imageNodes, { type: 'paragraph' }] : imageNodes;
}

export function computeScrolledPage(params: {
  scrollTop: number;
  pageHeight: number;
  pageGap: number;
  zoom: number;
  pageCount: number;
}): number {
  const stride = (params.pageHeight + params.pageGap) * params.zoom;
  if (stride <= 0 || params.pageCount <= 1) return 1;
  return Math.max(
    1,
    Math.min(
      params.pageCount,
      Math.floor((params.scrollTop + stride * 0.35) / stride) + 1,
    ),
  );
}

export function computeFitWidthZoom(params: {
  containerWidth: number;
  pageWidth: number;
  minZoom: number;
  maxZoom: number;
  horizontalPadding?: number;
}): number {
  const padding = params.horizontalPadding ?? 64;
  const available = Math.max(240, params.containerWidth - padding);
  if (params.pageWidth <= 0) return params.minZoom;
  return Math.min(
    params.maxZoom,
    Math.max(params.minZoom, Number((available / params.pageWidth).toFixed(2))),
  );
}

export function stepZoom(
  currentZoom: number,
  delta: number,
  minZoom: number,
  maxZoom: number,
): number {
  const next = Number((currentZoom + delta).toFixed(2));
  return Math.min(maxZoom, Math.max(minZoom, next));
}
