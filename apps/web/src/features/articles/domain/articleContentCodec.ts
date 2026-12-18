import { generateHTML, generateJSON, type JSONContent } from '@tiptap/core';
import type { PersonDto } from '../../lineage/api';
import { createArticleExtensions } from '../extensions/createArticleExtensions';
import { articleAssetUrl } from '../api';
import { resolvePersonMentionLabel } from './personMention';

export interface ArticleHeading {
  level: 1 | 2 | 3;
  text: string;
}

export interface ArticleMetrics {
  wordCount: number;
  paragraphCount: number;
  readingMinutes: number;
  headings: ArticleHeading[];
  linkedPersonIds: string[];
  linkedChartIds: string[];
}

export interface PersonMentionOutputContext {
  projectId: string;
  personsByChart: Record<string, PersonDto[]>;
}

export interface ExtractPlainTextOptions {
  formatInlineAnnotation?: (noteText: string) => string;
}

const BLOCK_TYPES = new Set([
  'paragraph',
  'heading',
  'listItem',
  'blockquote',
  'figureImage',
  'imagePlus',
  'table',
]);

function countChars(value: string): number {
  return value.replace(/\s+/g, '').length;
}

/**
 * Shared Tiptap AST text walker used by metrics extraction, paragraph diffing,
 * and DOCX block projection.
 */
export function extractPlainText(
  node: JSONContent | null | undefined,
  options?: ExtractPlainTextOptions,
): string {
  if (!node) return '';
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'personMention' && !(node.content && node.content.length > 0)) {
    return String(node.attrs?.fallbackName ?? '');
  }
  if (node.type === 'inlineAnnotation' && options?.formatInlineAnnotation) {
    const note = String(node.attrs?.noteText ?? '');
    return note ? options.formatInlineAnnotation(note) : '';
  }
  return (node.content ?? [])
    .map((child) => extractPlainText(child, options))
    .join('');
}

export function readingTimeLabel(wordCount: number): string {
  if (wordCount <= 0) return '预计阅读 0 分钟';
  return `预计阅读 ${Math.max(1, Math.ceil(wordCount / 300))} 分钟`;
}

export function extractArticleMetrics(
  doc: JSONContent | null | undefined,
): ArticleMetrics {
  const headings: ArticleHeading[] = [];
  const linkedPersonIds: string[] = [];
  const linkedChartIds: string[] = [];
  const personSeen = new Set<string>();
  const chartSeen = new Set<string>();
  let paragraphCount = 0;
  let wordCount = 0;

  const visit = (node: JSONContent | null | undefined) => {
    if (!node) return;
    if (node.type && BLOCK_TYPES.has(node.type)) paragraphCount += 1;
    if (node.type === 'heading') {
      const level = node.attrs?.level;
      if (level === 1 || level === 2 || level === 3) {
        headings.push({
          level,
          text: extractPlainText(node).replace(/\s+/g, ''),
        });
      }
    }
    if (node.type === 'personMention') {
      const personId = String(node.attrs?.personId ?? '').trim();
      const chartId = String(node.attrs?.chartId ?? '').trim();
      if (personId && !personSeen.has(personId)) {
        personSeen.add(personId);
        linkedPersonIds.push(personId);
      }
      if (chartId && !chartSeen.has(chartId)) {
        chartSeen.add(chartId);
        linkedChartIds.push(chartId);
      }
    }
    if (node.type === 'text') {
      wordCount += countChars(node.text ?? '');
    } else if (
      node.type === 'personMention' &&
      !(node.content && node.content.length > 0)
    ) {
      wordCount += countChars(String(node.attrs?.fallbackName ?? ''));
    }
    if (node.type === 'figureImage' || node.type === 'imagePlus') {
      wordCount += countChars(String(node.attrs?.caption ?? node.attrs?.alt ?? ''));
    }
    if (node.type === 'inlineAnnotation') {
      wordCount += countChars(String(node.attrs?.noteText ?? ''));
    }
    for (const child of node.content ?? []) visit(child);
  };

  visit(doc);
  return {
    wordCount,
    paragraphCount,
    readingMinutes:
      wordCount <= 0 ? 0 : Math.max(1, Math.ceil(wordCount / 300)),
    headings,
    linkedPersonIds,
    linkedChartIds,
  };
}

function clonePersistableNode(node: JSONContent): JSONContent {
  const next: JSONContent = {
    ...node,
    attrs: node.attrs ? { ...node.attrs } : undefined,
  };
  if ((next.type === 'figureImage' || next.type === 'imagePlus') && next.attrs) {
    const src = String(next.attrs.src ?? '');
    const isDurableUrl =
      src.startsWith('http://') ||
      src.startsWith('https://') ||
      (next.type === 'imagePlus' && src.startsWith('/api/v1/'));
    if (!isDurableUrl) {
      next.attrs.src = null;
    }
  }
  if (node.content) next.content = node.content.map(clonePersistableNode);
  return next;
}

export function persistableContentJson(json: JSONContent): JSONContent {
  return clonePersistableNode(json);
}

function lineagePeopleForChart(
  ctx: PersonMentionOutputContext,
  chartId: string,
): Array<{ id: string; name: string }> {
  const key = `${ctx.projectId}::${chartId}`;
  const persons = ctx.personsByChart[key] ?? [];
  return persons.map((person) => ({
    id: person.id,
    name: person.displayName || '未命名',
  }));
}

export function mapContentJsonPersonMentionsForOutput(
  json: JSONContent,
  ctx: PersonMentionOutputContext,
): JSONContent {
  if ((json.type === 'figureImage' || json.type === 'imagePlus') && json.attrs) {
    const assetId = String(json.attrs.assetId ?? '').trim();
    const rawSrc = String(json.attrs.src ?? '').trim();
    const needsHydration =
      Boolean(assetId && ctx.projectId) &&
      (!rawSrc || rawSrc.startsWith('asset://'));
    if (needsHydration) {
      return {
        ...json,
        attrs: {
          ...json.attrs,
          src: articleAssetUrl(ctx.projectId, assetId),
        },
      };
    }
  }

  if (json.type === 'personMention' && json.attrs) {
    const chartId = String(json.attrs.chartId ?? '');
    const personId = String(json.attrs.personId ?? '');
    const fallbackName = String(json.attrs.fallbackName ?? '');
    const { text } = resolvePersonMentionLabel(
      { personId, fallbackName },
      lineagePeopleForChart(ctx, chartId),
    );
    return {
      ...json,
      attrs: {
        ...json.attrs,
        fallbackName: text,
      },
    };
  }

  if (json.content?.length) {
    return {
      ...json,
      content: json.content.map((child) =>
        mapContentJsonPersonMentionsForOutput(child, ctx),
      ),
    };
  }

  return json;
}

export function htmlToContentJson(html: string): JSONContent {
  return generateJSON(html || '<p></p>', createArticleExtensions());
}

export function contentJsonToHtml(json: JSONContent): string {
  return generateHTML(json, createArticleExtensions());
}

export function contentJsonToOutputHtml(
  json: JSONContent,
  ctx: PersonMentionOutputContext,
): string {
  const projected = mapContentJsonPersonMentionsForOutput(json, ctx);
  return generateHTML(projected, createArticleExtensions());
}
