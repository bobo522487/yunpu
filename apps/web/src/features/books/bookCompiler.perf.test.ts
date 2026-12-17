// @vitest-environment happy-dom
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { JSONContent } from '@tiptap/core';
import {
  createEmptyBookSections as createEmptySections,
  DEFAULT_BOOK_LAYOUT,
  type PersonDto,
  type RelationDto,
} from '@yunpu/shared';
import type { ArticleDocument } from '../articles/types';
import type { TreeItem } from '../../components/common/Tree/types';
import { makeArticleStorageKey } from '../articles/articleData';
import { compileBookEdition } from './bookCompiler';
import { generateProofHtmlDocument } from './bookProofHtml';
import { applyBookCatalogCommand, getSectionItems } from './domain/bookCatalog';
import {
  buildLineageGraphIndex,
  type LineageGraphIndex,
} from '../lineage/domain/lineageGraphIndex';
import type { BookRecord, CatalogChapterNode } from './types';
import { BookLayoutStep } from './components/BookLayoutStep';
import { CompiledPageRenderer } from './components/CompiledPageRenderer';

const runPerf = process.env.YUNPU_BOOK_PERF === '1';

function uuid(n: number): string {
  const hex = n.toString(16).padStart(12, '0');
  return `00000000-0000-4000-8000-${hex}`;
}

const PROJECT_ID = uuid(1);
const CHART_ID = uuid(2);
const ISO = '2026-01-01T00:00:00.000Z';
const SURNAME = '张';

function makeParagraphDoc(articleIndex: number, paragraphs: number): JSONContent {
  const content = Array.from({ length: paragraphs }, (_, p) => {
    const text = `第${articleIndex + 1}篇第${p + 1}段：清河张氏自始祖挥公受姓以来，世居清河，耕读传家，支派繁衍，谱牒相承，今续修宗谱以昭世序而笃宗亲。`.repeat(
      2,
    );
    return {
      type: 'paragraph',
      content: [{ type: 'text', text }],
    };
  });
  return { type: 'doc', content };
}

function makePersons(personCount: number): PersonDto[] {
  return Array.from({ length: personCount }, (_, i) => {
    const given = `族${i + 1}`;
    const id = uuid(1000 + i);
    return {
      id,
      projectId: PROJECT_ID,
      lineageId: CHART_ID,
      displayName: `${SURNAME}${given}`,
      sex: i % 2 === 0 ? 'male' : 'female',
      surname: SURNAME,
      birthYear: null,
      deathYear: null,
      isLiving: i % 4 !== 0,
      generationWord: null,
      relationTitle: null,
      biography: i % 2 === 0 ? `传记：${SURNAME}${given}，勤勉持家，敦亲睦族。` : null,
      biographyManual: false,
      notes: null,
      avatarKey: null,
      version: 1,
      createdAt: ISO,
      updatedAt: ISO,
      names: [
        {
          id: uuid(200000 + i),
          projectId: PROJECT_ID,
          personId: id,
          kind: 'formal',
          value: `${SURNAME}${given}`,
          surname: SURNAME,
          label: null,
          isPrimary: true,
          createdAt: ISO,
          updatedAt: ISO,
        },
      ],
    } satisfies PersonDto;
  });
}

function makeRelations(personCount: number): RelationDto[] {
  const relations: RelationDto[] = [];
  for (let i = 1; i < personCount; i += 1) {
    const parentIndex = Math.floor((i - 1) / 2);
    relations.push({
      id: uuid(300000 + i),
      projectId: PROJECT_ID,
      fromPersonId: uuid(1000 + parentIndex),
      toPersonId: uuid(1000 + i),
      kind: 'biological_parent',
      fromRoleLabel: null,
      toRoleLabel: null,
      sortOrder: i % 4,
      isPrimary: true,
      note: null,
      createdAt: ISO,
      updatedAt: ISO,
    });
  }
  return relations;
}

function makeGeneration(i: number): number {
  return Math.floor(Math.log2(i + 1));
}

export interface BookBenchFixture {
  book: BookRecord;
  articlesByKey: Record<string, ArticleDocument>;
  lineageTree: TreeItem[];
  personsByChart: Record<string, PersonDto[]>;
  graphIndexByChart: Record<string, LineageGraphIndex>;
  personCount: number;
  articleCount: number;
}

export function buildBookBenchFixture(
  personCount: number,
  articleCount: number,
): BookBenchFixture {
  const persons = makePersons(personCount);
  const relations = makeRelations(personCount);
  const graphIndex = buildLineageGraphIndex({
    persons,
    relations,
    projections: persons.map((person, i) => ({
      personId: person.id,
      primaryPath: `p${i}`,
      generation: makeGeneration(i),
    })),
  });

  const articleIds = Array.from({ length: articleCount }, (_, i) =>
    uuid(400000 + i),
  );
  const articlesByKey: Record<string, ArticleDocument> = {};
  articleIds.forEach((id, i) => {
    const title = `谱文 ${String(i + 1).padStart(2, '0')}`;
    articlesByKey[makeArticleStorageKey(PROJECT_ID, id)] = {
      id,
      title,
      subtitle: '',
      author: '张氏编委会',
      docType: i < 4 ? 'preface' : 'biography',
      status: 'approved',
      privacy: 'clan',
      contentJson: makeParagraphDoc(i, 6),
      linkedPersonIds: [],
      linkedChartIds: [],
      citations: [],
      version: 1,
      wordCount: 1400,
      updatedAt: ISO,
    };
  });

  let sections = createEmptySections();
  const apply = (command: Parameters<typeof applyBookCatalogCommand>[1]) => {
    sections = applyBookCatalogCommand(sections, command).sections;
  };
  const addChapter = (
    sectionCode: 'preface' | 'body' | 'appendix',
    title: string,
  ): string => {
    const index = getSectionItems(sections, sectionCode).length;
    apply({ type: 'add_chapter', sectionCode, title });
    return (sections[sectionCode].items[index] as CatalogChapterNode).id;
  };
  const articleRef = (i: number) => ({
    sourceArticleId: articleIds[i],
    sourceTitle: `谱文 ${String(i + 1).padStart(2, '0')}`,
  });

  // 卷首：4 篇序跋凡例
  apply({
    type: 'add_articles',
    sectionCode: 'preface',
    articles: [0, 1, 2, 3].map(articleRef),
  });

  // 正文三章：8 篇 + 4 篇 + 10 篇，含 2 个谱系引用
  const bodyChapter1 = addChapter('body', '卷一 谱序与凡例');
  apply({
    type: 'add_articles',
    sectionCode: 'body',
    chapterId: bodyChapter1,
    articles: [4, 5, 6, 7, 8, 9, 10, 11].map(articleRef),
  });
  const bodyChapter2 = addChapter('body', '卷二 世系图录');
  apply({
    type: 'add_articles',
    sectionCode: 'body',
    chapterId: bodyChapter2,
    articles: [12, 13, 14, 15].map(articleRef),
  });
  apply({
    type: 'add_lineage_ref',
    sectionCode: 'body',
    chapterId: bodyChapter2,
    payload: {
      chartId: CHART_ID,
      chartName: '清河张氏总谱',
      startMemberId: uuid(1000),
      startMemberName: `张族1`,
      descendantScope: 'all',
      totalTitle: '清河张氏总谱',
      eyebrowTitle: '清河张氏总谱 · 总谱',
      indexConfig: { enabled: true, inToc: true, tocTitle: '族丁检索表' },
      diaoxianConfig: { enabled: true, inToc: true, tocTitle: '吊线图' },
      shixiConfig: { enabled: true, inToc: true, tocTitle: '谱系表' },
    },
  });
  apply({
    type: 'add_lineage_ref',
    sectionCode: 'body',
    chapterId: bodyChapter2,
    payload: {
      chartId: CHART_ID,
      chartName: '清河张氏总谱',
      startMemberId: uuid(1000),
      startMemberName: `张族1`,
      descendantScope: 'generations',
      maxGenerations: 5,
      totalTitle: '长房支谱',
      eyebrowTitle: '清河张氏总谱 · 长房',
      indexConfig: { enabled: true, inToc: true, tocTitle: '族丁检索表' },
      diaoxianConfig: { enabled: true, inToc: true, tocTitle: '吊线图' },
      shixiConfig: { enabled: true, inToc: true, tocTitle: '谱系表' },
    },
  });
  const bodyChapter3 = addChapter('body', '卷三 人物传记');
  apply({
    type: 'add_articles',
    sectionCode: 'body',
    chapterId: bodyChapter3,
    articles: [16, 17, 18, 19, 20, 21, 22, 23, 24, 25].map(articleRef),
  });

  // 卷末：4 篇附录
  apply({
    type: 'add_articles',
    sectionCode: 'appendix',
    articles: [26, 27, 28, 29].slice(0, Math.max(0, articleCount - 26)).map(articleRef),
  });

  const book: BookRecord = {
    id: uuid(500),
    bookName: '清河张氏宗谱',
    headerName: '清河张氏',
    hallName: '百忍堂',
    volumeNo: '卷一',
    editor: '张氏编委会',
    compilationDate: '2026-12-16',
    sections,
    layoutConfig: {
      ...DEFAULT_BOOK_LAYOUT,
      publishingMeta: {
        junwang: '清河郡',
        editionRound: '第五届续修',
        publisher: '张氏宗谱编纂委员会',
        archiveCode: 'YP-2026-001',
      },
    },
    updatedAt: '2026-12-16T00:00:00.000Z',
  };

  return {
    book,
    articlesByKey,
    lineageTree: [
      {
        id: CHART_ID,
        type: 'chart',
        data: { name: '清河张氏总谱' },
        children: [],
      },
    ],
    personsByChart: { [`${PROJECT_ID}::${CHART_ID}`]: persons },
    graphIndexByChart: { [`${PROJECT_ID}::${CHART_ID}`]: graphIndex },
    personCount,
    articleCount,
  };
}

interface TimingSummary {
  median: number;
  p95: number;
  min: number;
  max: number;
  samples: number;
}

function measure(fn: () => void, warmup = 2, samples = 7): TimingSummary {
  for (let i = 0; i < warmup; i += 1) fn();
  const values: number[] = [];
  for (let i = 0; i < samples; i += 1) {
    const start = performance.now();
    fn();
    values.push(performance.now() - start);
  }
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(sorted.length * 0.95) - 1),
  );
  return {
    median: Number(sorted[Math.floor(sorted.length / 2)].toFixed(2)),
    p95: Number(sorted[index].toFixed(2)),
    min: Number(sorted[0].toFixed(2)),
    max: Number(sorted[sorted.length - 1].toFixed(2)),
    samples: sorted.length,
  };
}

function roundMs(value: number): number {
  return Number(value.toFixed(2));
}

describe('book compiler performance baseline (W15)', () => {
  it.skipIf(!runPerf)(
    'compiles representative large lineage and reports timing baseline',
    () => {
      const fixture = buildBookBenchFixture(1000, 30);
      const edition = compileBookEdition({
        projectId: PROJECT_ID,
        book: fixture.book,
        articlesByKey: fixture.articlesByKey,
        lineageTree: fixture.lineageTree,
        personsByChart: fixture.personsByChart,
        graphIndexByChart: fixture.graphIndexByChart,
        projectSurname: SURNAME,
        generationWords: ['永', '世', '其', '昌'],
      });
      expect(edition.pageCount).toBeGreaterThan(50);
      expect(edition.memberCount).toBe(fixture.personCount);
      expect(edition.pages.some((page) => page.type === 'lineage_table')).toBe(
        true,
      );

      const compileSamples = measure(() =>
        compileBookEdition({
          projectId: PROJECT_ID,
          book: fixture.book,
          articlesByKey: fixture.articlesByKey,
          lineageTree: fixture.lineageTree,
          personsByChart: fixture.personsByChart,
          graphIndexByChart: fixture.graphIndexByChart,
          projectSurname: SURNAME,
          generationWords: ['永', '世', '其', '昌'],
        }),
      );
      const proofSamples = measure(() =>
        generateProofHtmlDocument(fixture.book, edition, 'print'),
      );
      const articlePage =
        edition.pages.find((page) => page.type === 'article') ??
        edition.pages[0];
      const lineagePage =
        edition.pages.find((page) => page.type === 'lineage_table') ??
        edition.pages[0];
      const previewArticleSamples = measure(() =>
        renderToStaticMarkup(
          React.createElement(CompiledPageRenderer, {
            page: articlePage,
            book: fixture.book,
            layout: edition.layoutSnapshot,
            resolvedHall: '百忍堂',
          }),
        ),
      );
      const previewLineageSamples = measure(() =>
        renderToStaticMarkup(
          React.createElement(CompiledPageRenderer, {
            page: lineagePage,
            book: fixture.book,
            layout: edition.layoutSnapshot,
            resolvedHall: '百忍堂',
          }),
        ),
      );

      const noop = () => undefined;
      const stepSwitchSamples = measure(() =>
        renderToStaticMarkup(
          React.createElement(BookLayoutStep, {
            book: fixture.book,
            edition,
            resolvedHall: '百忍堂',
            customTemplates: [],
            onLayoutPatch: noop,
            onApplyTemplate: noop,
            onSaveCurrentAsTemplate: noop,
            onRenameCustomTemplate: noop,
            onDeleteCustomTemplate: noop,
            onPrintPdf: noop,
            onPrevStep: noop,
            onNextStep: noop,
          }),
        ),
      );

      const scaleRows = [300, 1000, 2500].map((personCount) => {
        const scaleFixture = buildBookBenchFixture(personCount, 30);
        // 固定夹具构建时间不计入；仅测 compileBookEdition。
        const samples: number[] = [];
        const build = () =>
          compileBookEdition({
            projectId: PROJECT_ID,
            book: scaleFixture.book,
            articlesByKey: scaleFixture.articlesByKey,
            lineageTree: scaleFixture.lineageTree,
            personsByChart: scaleFixture.personsByChart,
            graphIndexByChart: scaleFixture.graphIndexByChart,
            projectSurname: SURNAME,
          });
        const result = build();
        for (let i = 0; i < 5; i += 1) {
          const start = performance.now();
          build();
          samples.push(performance.now() - start);
        }
        samples.sort((a, b) => a - b);
        return {
          personCount,
          pages: result.pageCount,
          memberCount: result.memberCount,
          medianMs: roundMs(samples[2]),
          minMs: roundMs(samples[0]),
          maxMs: roundMs(samples[4]),
        };
      });

      const baseline = {
        environment: {
          node: process.version,
          platform: process.platform,
        },
        fixture: {
          persons: fixture.personCount,
          articles: fixture.articleCount,
          pages: edition.pageCount,
          members: edition.memberCount,
        },
        compileMs: compileSamples,
        proofHtmlMs: proofSamples,
        previewArticlePageMs: previewArticleSamples,
        previewLineagePageMs: previewLineageSamples,
        stepSwitchLayoutMs: stepSwitchSamples,
        scale: scaleRows,
      };
      console.log(`BOOK_COMPILER_BASELINE ${JSON.stringify(baseline)}`);
    },
    120_000,
  );
});
