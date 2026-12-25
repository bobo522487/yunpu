import { useEffect, useState } from 'react';
import type { BookScriptConversion } from '@yunpu/shared';
import type { BookRecord, CompiledPage } from '../types';

export type SyncTextConverter = (text: string) => string;

const IDENTITY_CONVERTER: SyncTextConverter = (text) => text;

let cachedS2T: SyncTextConverter | null = null;
let cachedT2S: SyncTextConverter | null = null;

/**
 * 懒加载 OpenCC 转换器并缓存同步函数，供成书预览、阅读器与 PDF 导出共用（ADR-0125）。
 * 仅在渲染层做非破坏性转换，不改动数据库中的原始族人与谱文数据。
 */
export async function loadBookScriptConverter(
  mode: BookScriptConversion | undefined,
): Promise<SyncTextConverter> {
  if (!mode || mode === 'none') return IDENTITY_CONVERTER;
  if (mode === 'traditional' && cachedS2T) return cachedS2T;
  if (mode === 'simplified' && cachedT2S) return cachedT2S;

  const OpenCC = await import('opencc-js');
  if (mode === 'traditional') {
    const fn = OpenCC.Converter({ from: 'cn', to: 'tw' });
    cachedS2T = (text: string) => (text ? fn(text) : text);
    return cachedS2T;
  }
  const fn = OpenCC.Converter({ from: 'tw', to: 'cn' });
  cachedT2S = (text: string) => (text ? fn(text) : text);
  return cachedT2S;
}

/**
 * React Hook：按当前 `scriptConversion` 返回同步转换函数。
 * `mode === 'none'` 时零开销直接返回恒等函数；加载完成后触发一次平滑重绘。
 */
export function useBookScriptConverter(
  mode: BookScriptConversion | undefined,
): SyncTextConverter {
  const [converter, setConverter] = useState<SyncTextConverter>(() => {
    if (mode === 'traditional' && cachedS2T) return cachedS2T;
    if (mode === 'simplified' && cachedT2S) return cachedT2S;
    return IDENTITY_CONVERTER;
  });

  useEffect(() => {
    if (!mode || mode === 'none') {
      setConverter(() => IDENTITY_CONVERTER);
      return;
    }
    if (mode === 'traditional' && cachedS2T) {
      setConverter(() => cachedS2T!);
      return;
    }
    if (mode === 'simplified' && cachedT2S) {
      setConverter(() => cachedT2S!);
      return;
    }
    let cancelled = false;
    void loadBookScriptConverter(mode).then((fn) => {
      if (!cancelled) {
        setConverter(() => fn);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [mode]);

  return converter;
}

function convertHtmlTextNodes(html: string, convert: SyncTextConverter): string {
  if (!html || convert === IDENTITY_CONVERTER) return html;
  // 仅转换标签之外的文本片段，保护 HTML 属性与实体不变
  return html.replace(/>([^<]+)</g, (_, inner: string) => `>${convert(inner)}<`);
}

function convertOptionalString(
  value: string | undefined,
  convert: SyncTextConverter,
): string | undefined {
  if (value === undefined) return undefined;
  return convert(value);
}

/**
 * 对单页已编译页面执行非破坏性简繁转换，返回新对象。
 */
export function convertCompiledPageScript(
  page: CompiledPage,
  convert: SyncTextConverter,
): CompiledPage {
  if (convert === IDENTITY_CONVERTER) return page;
  return {
    ...page,
    headerTitle: convert(page.headerTitle),
    eyebrowTitle: convert(page.eyebrowTitle),
    hallName: convert(page.hallName),
    chapterTitle: convertOptionalString(page.chapterTitle, convert),
    banxinTitle: convertOptionalString(page.banxinTitle, convert),
    title: convertOptionalString(page.title, convert),
    author: convertOptionalString(page.author, convert),
    contentHtml: page.contentHtml
      ? convertHtmlTextNodes(page.contentHtml, convert)
      : page.contentHtml,
    tocEntries: page.tocEntries?.map((entry) => ({
      ...entry,
      title: convert(entry.title),
      sectionLabel: convert(entry.sectionLabel),
    })),
    indexRows: page.indexRows?.map((row) => ({
      ...row,
      name: convert(row.name),
      fatherName: convert(row.fatherName),
    })),
    treePersons: page.treePersons?.map((person) => ({
      ...person,
      name: convert(person.name),
      rank: convertOptionalString(person.rank, convert),
      briefBio: convertOptionalString(person.briefBio, convert),
      spousesText: convertOptionalString(person.spousesText, convert),
      spouses: person.spouses?.map((sp) => ({
        prefix: convert(sp.prefix),
        name: convert(sp.name),
      })),
    })),
    eulerGridPage: page.eulerGridPage
      ? {
          ...page.eulerGridPage,
          windowRangeTitle: convert(page.eulerGridPage.windowRangeTitle),
          ...(page.eulerGridPage.continuationBadgeLabel !== undefined
            ? {
                continuationBadgeLabel: convert(
                  page.eulerGridPage.continuationBadgeLabel,
                ),
              }
            : {}),
          tiers: page.eulerGridPage.tiers.map((tier) => ({
            ...tier,
            chineseLabel: convert(tier.chineseLabel),
            fragments: tier.fragments.map((frag) => ({
              ...frag,
              name: convert(frag.name),
              ...(frag.avatar
                ? {
                    avatar: {
                      ...frag.avatar,
                      alt: convert(frag.avatar.alt),
                    },
                  }
                : {}),
              columns: frag.columns.map((col) => ({
                ...col,
                spans: col.spans.map((sp) => ({
                  ...sp,
                  text: convert(sp.text),
                })),
                ...(col.childColumn
                  ? {
                      childColumn: {
                        ...col.childColumn,
                        ...(col.childColumn.groupHeader !== undefined
                          ? { groupHeader: convert(col.childColumn.groupHeader) }
                          : {}),
                        childName: convert(col.childColumn.childName),
                        ...(col.childColumn.pageBadgeText !== undefined
                          ? { pageBadgeText: convert(col.childColumn.pageBadgeText) }
                          : {}),
                        ...(col.childColumn.pageSuffixText !== undefined
                          ? { pageSuffixText: convert(col.childColumn.pageSuffixText) }
                          : {}),
                      },
                    }
                  : {}),
              })),
            })),
          })),
        }
      : page.eulerGridPage,
    lineageEntries: page.lineageEntries?.map((entry) => ({
      ...entry,
      name: convert(entry.name),
      surname: convertOptionalString(entry.surname, convert),
      aliasesText: convertOptionalString(entry.aliasesText, convert),
      rank: convertOptionalString(entry.rank, convert),
      fatherName: convertOptionalString(entry.fatherName, convert),
      spousesText: convertOptionalString(entry.spousesText, convert),
      spouseFallbackPrefix: convertOptionalString(entry.spouseFallbackPrefix, convert),
      summaryText: convert(entry.summaryText),
      summaryRuns: entry.summaryRuns?.map((run) => ({
        ...run,
        text: convert(run.text),
      })),
      highlightNames: entry.highlightNames?.map((n) => convert(n)),
      childrenNames: entry.childrenNames.map((n) => convert(n)),
      childrenRefs: entry.childrenRefs?.map((ref) => ({
        ...ref,
        name: convert(ref.name),
      })),
    })),
  };
}

/**
 * 对谱书元数据执行非破坏性简繁转换（用于版心书名、堂号、封面等）。
 */
export function convertBookRecordScript(
  book: BookRecord,
  convert: SyncTextConverter,
): BookRecord {
  if (convert === IDENTITY_CONVERTER) return book;
  const meta = book.layoutConfig.publishingMeta;
  return {
    ...book,
    bookName: convert(book.bookName),
    headerName: convert(book.headerName),
    hallName: convert(book.hallName),
    volumeNo: convert(book.volumeNo),
    editor: convert(book.editor),
    compilationDate: convert(book.compilationDate),
    layoutConfig: meta
      ? {
          ...book.layoutConfig,
          publishingMeta: {
            ...meta,
            junwang: convertOptionalString(meta.junwang, convert),
            coverSubtitle: convertOptionalString(meta.coverSubtitle, convert),
            ancestorLine: convertOptionalString(meta.ancestorLine, convert),
            subtitleOverride: convertOptionalString(meta.subtitleOverride, convert),
            editionRound: convertOptionalString(meta.editionRound, convert),
            summary: convertOptionalString(meta.summary, convert),
            responsibleEditor: convertOptionalString(meta.responsibleEditor, convert),
            editorialBoard: convertOptionalString(meta.editorialBoard, convert),
            publisher: convertOptionalString(meta.publisher, convert),
            issueDate: convertOptionalString(meta.issueDate, convert),
          },
        }
      : book.layoutConfig,
  };
}
