import { describe, expect, it } from 'vitest';
import type { ProjectRecord } from '../api';
import { buildFamilyCoverPreview } from './familyCoverPreview';

function makeProject(overrides: Partial<ProjectRecord> = {}): ProjectRecord {
  return {
    id: 'proj-1',
    name: '桐梓毛台陈氏',
    status: 'in_progress',
    surname: '陈',
    ancestor: '箕公支系',
    junwang: '颍川郡',
    hallName: '聚兴堂',
    generationWords: [],
    originText: '贵州遵义',
    description: null,
    projectLevel: 0,
    iconKey: null,
    version: 1,
    myRole: 'owner',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('buildFamilyCoverPreview', () => {
  it('uses default cinnabar_gold book cover template without volumeNo when project has no custom book', () => {
    const { coverPage } = buildFamilyCoverPreview(makeProject());
    expect(coverPage.pageTemplate).toBe('cinnabar_gold');
    expect(coverPage.frontMatter?.title).toBe('桐梓毛台陈氏');
    expect(coverPage.frontMatter?.junwang).toBe('颍川郡');
    expect(coverPage.frontMatter?.hallName).toBe('聚兴堂');
    expect(coverPage.frontMatter?.subtitle).toBe('箕公支系');
    expect(coverPage.frontMatter?.volumeNo).toBeUndefined();
    expect(coverPage.frontMatter?.sealText).toBe('聚兴堂印');
  });

  it('inherits latest custom book cover style, typography, and metadata while stripping volumeNo', () => {
    const { coverPage } = buildFamilyCoverPreview(
      makeProject({
        latestBookCover: {
          bookName: '桐梓毛台陈氏宗谱',
          hallName: '聚兴堂',
          compilationDate: '2026-10-01',
          layoutConfig: {
            publishingMeta: {
              pageTemplates: { cover: 'indigo_gold' },
              junwang: '颍川郡',
              coverSubtitle: '丙午三修',
              fieldStyles: {
                'cover.title': {
                  fontFamily: 'song',
                  fontSize: 32,
                  letterSpacing: 4,
                },
              },
            },
          },
        },
      }),
    );

    expect(coverPage.pageTemplate).toBe('indigo_gold');
    expect(coverPage.frontMatter?.title).toBe('桐梓毛台陈氏宗谱');
    expect(coverPage.frontMatter?.subtitle).toBe('丙午三修');
    expect(coverPage.frontMatter?.volumeNo).toBeUndefined();
    expect(coverPage.frontMatter?.fieldStyles?.['cover.title']?.fontFamily).toBe(
      'song',
    );
  });
});
