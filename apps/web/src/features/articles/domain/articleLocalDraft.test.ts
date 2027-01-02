import { describe, expect, it } from 'vitest';
import type { JSONContent } from '@tiptap/core';
import {
  buildArticleContentFingerprint,
  buildLocalDraftRecord,
  createMemoryLocalDraftStore,
  evaluateRecoverableLocalDraft,
} from './articleLocalDraft';

function makeDoc(text: string): JSONContent {
  return {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  };
}

describe('articleLocalDraft (ADR-0247)', () => {
  it('stores, reads, and deletes local drafts cleanly via memory store', async () => {
    const store = createMemoryLocalDraftStore();
    const record = buildLocalDraftRecord({
      projectId: 'p1',
      articleId: 'a1',
      baseVersion: 4,
      title: '宗谱序',
      contentJson: makeDoc('甲乙丙丁'),
      savedAt: '2027-01-02T12:00:00.000Z',
    });

    expect(record.wordCount).toBe(4);
    await store.put(record);
    expect(await store.get(record.key)).toEqual(record);

    await store.delete(record.key);
    expect(await store.get(record.key)).toBeNull();
  });

  it('ignores local draft when content fingerprint matches server article', () => {
    const doc = makeDoc('相同正文');
    const draft = buildLocalDraftRecord({
      projectId: 'p1',
      articleId: 'a1',
      baseVersion: 2,
      title: '谱序',
      contentJson: doc,
    });

    expect(
      evaluateRecoverableLocalDraft(draft, {
        id: 'a1',
        version: 2,
        contentJson: makeDoc('相同正文'),
      }),
    ).toBeNull();
    expect(buildArticleContentFingerprint(doc)).toBe(
      buildArticleContentFingerprint(makeDoc('相同正文')),
    );
  });

  it('marks recoverable draft as non-behind when baseVersion equals server version', () => {
    const draft = buildLocalDraftRecord({
      projectId: 'p1',
      articleId: 'a1',
      baseVersion: 5,
      title: '谱序',
      contentJson: makeDoc('本地未同步改动'),
    });

    const result = evaluateRecoverableLocalDraft(draft, {
      id: 'a1',
      version: 5,
      contentJson: makeDoc('云端旧正文'),
    });
    expect(result).not.toBeNull();
    expect(result?.isVersionBehind).toBe(false);
  });

  it('marks recoverable draft as isVersionBehind when server advanced', () => {
    const draft = buildLocalDraftRecord({
      projectId: 'p1',
      articleId: 'a1',
      baseVersion: 5,
      title: '谱序',
      contentJson: makeDoc('离线期间的改动'),
    });

    const result = evaluateRecoverableLocalDraft(draft, {
      id: 'a1',
      version: 7,
      contentJson: makeDoc('他人已更新的云端正文'),
    });
    expect(result).not.toBeNull();
    expect(result?.isVersionBehind).toBe(true);
  });

  it('ignores PostgreSQL jsonb key-order differences when comparing draft and server content', () => {
    const clientDoc: JSONContent = {
      type: 'doc',
      attrs: { writingMode: 'horizontal', pageSetup: { mode: 'pageless', pagelessWidth: 'standard' } },
      content: [
        {
          type: 'paragraph',
          attrs: { textAlign: 'left' },
          content: [{ type: 'text', text: '宗谱正文' }],
        },
      ],
    };
    const pgReorderedDoc: JSONContent = {
      attrs: { pageSetup: { pagelessWidth: 'standard', mode: 'pageless' }, writingMode: 'horizontal' },
      content: [
        {
          attrs: { textAlign: 'left' },
          content: [{ text: '宗谱正文', type: 'text' }],
          type: 'paragraph',
        },
      ],
      type: 'doc',
    };

    expect(buildArticleContentFingerprint(clientDoc)).toBe(
      buildArticleContentFingerprint(pgReorderedDoc),
    );

    const draft = buildLocalDraftRecord({
      projectId: 'p1',
      articleId: 'a1',
      baseVersion: 3,
      title: '谱序',
      contentJson: clientDoc,
    });
    expect(
      evaluateRecoverableLocalDraft(draft, {
        id: 'a1',
        version: 4,
        contentJson: pgReorderedDoc,
      }),
    ).toBeNull();
  });
});
