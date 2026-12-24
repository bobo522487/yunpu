import '../extensions/articleSchema.happy-dom.ts';
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { JSONContent } from '@tiptap/core';
import type { PersonDto } from '../../lineage/api';
import {
  contentJsonToHtml,
  contentJsonToOutputHtml,
  extractArticleMetrics,
  extractPlainText,
  htmlToContentJson,
  mapContentJsonPersonMentionsForOutput,
  persistableContentJson,
  readingTimeLabel,
} from './articleContentCodec.ts';

const sampleDoc: JSONContent = {
  type: 'doc',
  content: [
    {
      type: 'heading',
      attrs: { level: 2 },
      content: [{ type: 'text', text: '修谱缘起' }],
    },
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: '吾族 ' },
        {
          type: 'personMention',
          attrs: { personId: 'p1', chartId: 'c1', fallbackName: '伯温', generation: 1 },
        },
        { type: 'text', text: '迁居。' },
      ],
    },
    {
      type: 'figureImage',
      attrs: { assetId: 'img1', caption: '宗祠', widthPct: 80, align: 'center' },
    },
  ],
};

test('extractPlainText 提取文本、人物兜底名，并支持自定义行内注记格式', () => {
  const paragraph: JSONContent = {
    type: 'paragraph',
    content: [
      { type: 'text', text: '序文' },
      {
        type: 'personMention',
        attrs: { personId: 'p1', chartId: 'c1', fallbackName: '伯温' },
      },
      {
        type: 'inlineAnnotation',
        attrs: { mode: 'interlinear', noteText: '待考' },
      },
    ],
  };

  assert.equal(extractPlainText(paragraph), '序文伯温');
  assert.equal(
    extractPlainText(paragraph, {
      formatInlineAnnotation: (note) => `（注：${note}）`,
    }),
    '序文伯温（注：待考）',
  );
  assert.equal(extractPlainText(null), '');
});

test('extractArticleMetrics 统计汉字、标题、人物和支派', () => {
  const metrics = extractArticleMetrics(sampleDoc);
  assert.equal(metrics.wordCount, '修谱缘起吾族伯温迁居。宗祠'.length);
  assert.equal(metrics.paragraphCount, 3);
  assert.deepEqual(metrics.headings, [{ level: 2, text: '修谱缘起' }]);
  assert.deepEqual(metrics.linkedPersonIds, ['p1']);
  assert.deepEqual(metrics.linkedChartIds, ['c1']);
  assert.equal(metrics.readingMinutes, 1);
});

test('空文档是 0，而不是伪造 1 段，阅读时长按 300 字一分钟向上取整', () => {
  const metrics = extractArticleMetrics({ type: 'doc', content: [] });
  assert.equal(metrics.wordCount, 0);
  assert.equal(metrics.paragraphCount, 0);
  assert.equal(readingTimeLabel(0), '预计阅读 0 分钟');
  assert.equal(readingTimeLabel(301), '预计阅读 2 分钟');
});

test('inlineAnnotation 的 noteText 计入字数', () => {
  const metrics = extractArticleMetrics({
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          {
            type: 'inlineAnnotation',
            attrs: { mode: 'interlinear', noteText: '待考' },
          },
        ],
      },
    ],
  });
  assert.equal(metrics.wordCount, 2);
});

test('persistableContentJson 去掉 blob 和 data src，保留 http/https src', () => {
  const next = persistableContentJson({
    type: 'doc',
    content: [
      {
        type: 'figureImage',
        attrs: { assetId: 'a1', src: 'blob:http://local/1', caption: '图一' },
      },
      {
        type: 'figureImage',
        attrs: { assetId: 'a2', src: 'data:image/png;base64,aaaa', caption: '图二' },
      },
      {
        type: 'figureImage',
        attrs: { assetId: 'a3', src: 'https://cdn.example.com/a3.png', caption: '图三' },
      },
      {
        type: 'paragraph',
        content: [{ type: 'text', text: '正文' }],
      },
    ],
  });
  assert.equal(next.content?.[0]?.attrs?.src, null);
  assert.equal(next.content?.[0]?.attrs?.assetId, 'a1');
  assert.equal(next.content?.[1]?.attrs?.src, null);
  assert.equal(next.content?.[2]?.attrs?.src, 'https://cdn.example.com/a3.png');
  assert.equal(next.content?.[3]?.content?.[0]?.text, '正文');
});

test('htmlToContentJson 与 contentJsonToHtml 往返投影保留标题与正文', () => {
  const json = htmlToContentJson('<h2>修谱缘起</h2><p>吾族迁居。</p>');
  assert.equal(json.type, 'doc');
  const html = contentJsonToHtml(json);
  assert.match(html, /修谱缘起/);
  assert.match(html, /吾族迁居/);
});

test('mapContentJsonPersonMentionsForOutput 与 contentJsonToOutputHtml 用最新世系姓名替换兜底名', () => {
  const personsByChart: Record<string, PersonDto[]> = {
    'proj-1::c1': [
      {
        id: 'p1',
        projectId: 'proj-1',
        lineageId: 'c1',
        displayName: '陈伯温公',
        sex: 'male',
        surname: '陈',
        birthYear: null,
        deathYear: null,
        isLiving: false,
        generationWord: null,
        relationTitle: null,
        biography: null,
        notes: null,
        avatarKey: null,
        version: 1,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ],
  };
  const mapped = mapContentJsonPersonMentionsForOutput(sampleDoc, {
    projectId: 'proj-1',
    personsByChart,
  });
  assert.equal(
    mapped.content?.[1]?.content?.[1]?.attrs?.fallbackName,
    '陈伯温公',
  );
  // Original AST is not mutated
  assert.equal(
    sampleDoc.content?.[1]?.content?.[1]?.attrs?.fallbackName,
    '伯温',
  );

  const outputHtml = contentJsonToOutputHtml(sampleDoc, {
    projectId: 'proj-1',
    personsByChart,
  });
  assert.match(outputHtml, /陈伯温公/);
});

test('imagePlus 经 HTML 往返后保留百分比、像素与 data-width-pct 宽度属性', () => {
  const fromWidthAttr = htmlToContentJson(
    '<img src="/api/v1/projects/p1/article-assets/a.png" width="46.0481%" alignment="center" data-asset-id="a.png" data-caption="图一">',
  );
  assert.equal(fromWidthAttr.content?.[0]?.attrs?.width, '46.0481%');

  const outHtml = contentJsonToOutputHtml(fromWidthAttr, {
    projectId: 'p1',
    personsByChart: {},
  });
  assert.match(outHtml, /width="46\.0481%"/);
  assert.match(outHtml, /style="width: 46\.0481%;"/);
  assert.match(outHtml, /data-width-pct="46"/);

  const fromDataPct = htmlToContentJson(
    '<img src="/api/v1/projects/p1/article-assets/b.png" data-width-pct="38" data-asset-id="b.png">',
  );
  assert.equal(fromDataPct.content?.[0]?.attrs?.width, '38%');

  const fromPx = htmlToContentJson(
    '<img src="/api/v1/projects/p1/article-assets/c.png" width="291" data-asset-id="c.png">',
  );
  assert.equal(fromPx.content?.[0]?.attrs?.width, '291px');
});
