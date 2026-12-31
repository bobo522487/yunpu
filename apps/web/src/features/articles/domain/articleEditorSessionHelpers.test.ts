import { describe, expect, it } from 'vitest';
import type { MediaAssetDto } from '@yunpu/shared';
import {
  buildLibraryImageNodes,
  computeFitWidthZoom,
  computeScrolledPage,
  flattenMentionCandidates,
  stepZoom,
} from './articleEditorSessionHelpers';

describe('articleEditorSessionHelpers', () => {
  describe('flattenMentionCandidates', () => {
    it('filters charts by projectId prefix and computes 1-based generation', () => {
      const personsByChart = {
        'proj-1::chart-a': [
          { id: 'p1', displayName: '陈文祥' },
          { id: 'p2', displayName: '' },
        ],
        'proj-2::chart-b': [{ id: 'p3', displayName: '他族人' }],
      };
      const graphIndexByChart = {
        'proj-1::chart-a': {
          projectionByPerson: new Map([['p1', { generation: 2 }]]),
        },
      };

      expect(
        flattenMentionCandidates('proj-1', personsByChart, graphIndexByChart),
      ).toEqual([
        { personId: 'p1', chartId: 'chart-a', name: '陈文祥', generation: 3 },
        { personId: 'p2', chartId: 'chart-a', name: '未命名', generation: 1 },
      ]);
    });

    it('returns empty array when projectId is missing', () => {
      expect(flattenMentionCandidates(undefined, {}, {})).toEqual([]);
    });
  });

  describe('buildLibraryImageNodes', () => {
    const asset = {
      id: 'a1',
      objectKey: 'projects/proj-1/assets/photo-01.png',
      title: '老宅门楼',
    } as unknown as MediaAssetDto;

    it('appends trailing paragraph when inserting at document end', () => {
      const nodes = buildLibraryImageNodes('proj-1', [asset], true);
      expect(nodes).toHaveLength(2);
      expect(nodes[0]).toMatchObject({
        type: 'imagePlus',
        attrs: {
          assetId: 'photo-01.png',
          alt: '老宅门楼',
          width: '60%',
          alignment: 'center',
        },
      });
      expect(nodes[1]).toEqual({ type: 'paragraph' });
    });

    it('omits trailing paragraph when inserting mid-document', () => {
      const nodes = buildLibraryImageNodes('proj-1', [asset], false);
      expect(nodes).toHaveLength(1);
    });
  });

  describe('computeScrolledPage', () => {
    it('tracks active page based on 35% stride threshold and clamps to bounds', () => {
      expect(
        computeScrolledPage({
          scrollTop: 0,
          pageHeight: 1000,
          pageGap: 28,
          zoom: 1,
          pageCount: 4,
        }),
      ).toBe(1);

      expect(
        computeScrolledPage({
          scrollTop: 700,
          pageHeight: 1000,
          pageGap: 28,
          zoom: 1,
          pageCount: 4,
        }),
      ).toBe(2);

      expect(
        computeScrolledPage({
          scrollTop: 99999,
          pageHeight: 1000,
          pageGap: 28,
          zoom: 1,
          pageCount: 4,
        }),
      ).toBe(4);
    });
  });

  describe('computeFitWidthZoom & stepZoom', () => {
    it('clamps fit-width zoom within adapter bounds', () => {
      expect(
        computeFitWidthZoom({
          containerWidth: 1000,
          pageWidth: 800,
          minZoom: 0.5,
          maxZoom: 2,
        }),
      ).toBe(1.17);

      expect(
        computeFitWidthZoom({
          containerWidth: 2000,
          pageWidth: 800,
          minZoom: 0.5,
          maxZoom: 1.6,
        }),
      ).toBe(1.6);
    });

    it('steps zoom cleanly without floating point drift', () => {
      expect(stepZoom(0.88, 0.1, 0.55, 1.6)).toBe(0.98);
      expect(stepZoom(0.55, -0.1, 0.55, 1.6)).toBe(0.55);
      expect(stepZoom(2, 0.1, 0.5, 2)).toBe(2);
    });
  });
});
