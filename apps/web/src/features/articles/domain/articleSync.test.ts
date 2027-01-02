import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { JSONContent } from '@tiptap/core';
import type { ArticleWriteRequest } from '../api';
import type { ArticleDocument } from '../types';
import { makeArticleStorageKey } from '../articleData';
import { createMemoryLocalDraftStore } from './articleLocalDraft';
import { createArticleSync } from './articleSync.ts';

const existing: ArticleDocument = {
  id: 'a1',
  title: '旧题',
  subtitle: '',
  author: '',
  docType: 'custom',
  status: 'draft',
  privacy: 'clan',
  linkedPersonIds: [],
  linkedChartIds: [],
  citations: [],
  version: 3,
  wordCount: 1,
  updatedAt: '2024-01-01 00:00',
};

function makeDoc(text: string): JSONContent {
  return {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  };
}

test('noteEdit 连续编辑只在定时器触发时提交一次，且仅清理一次 AST 并派生字数', async () => {
  let scheduled: (() => void) | null = null;
  let current = existing;
  const requests: ArticleWriteRequest[] = [];
  const sync = createArticleSync(
    async (request) => {
      requests.push(request);
      return {
        ok: true,
        article: { ...request.article, version: request.expectedVersion + 1 },
      };
    },
    {
      delayMs: 800,
      schedule: (fn) => {
        scheduled = fn;
        return 1;
      },
      cancel: () => {
        scheduled = null;
      },
    },
  );

  const first = makeDoc('甲');
  const second: JSONContent = {
    type: 'doc',
    content: [
      {
        type: 'figureImage',
        attrs: { assetId: 'img-1', src: 'blob:http://local/1', caption: '祠堂' },
      },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: '乙丙' },
          {
            type: 'personMention',
            attrs: { personId: 'p1', chartId: 'c1', fallbackName: '伯温' },
          },
        ],
      },
    ],
  };

  let savedDoc: ArticleDocument | null = null;
  const handlers = {
    onOptimistic: (doc: ArticleDocument) => {
      current = doc;
    },
    onSuccess: (article: ArticleDocument) => {
      savedDoc = article;
      current = article;
    },
    onConflict: () => assert.fail('不应冲突'),
  };

  sync.noteEdit({
    projectId: 'p1',
    articleId: 'a1',
    readJson: () => first,
    readCurrent: () => current,
    now: () => '2026-11-30 12:00',
    handlers,
  });
  sync.noteEdit({
    projectId: 'p1',
    articleId: 'a1',
    readJson: () => second,
    readCurrent: () => current,
    now: () => '2026-11-30 12:01',
    handlers,
  });

  assert.equal(requests.length, 0);
  assert.equal(sync.hasPending('p1', 'a1'), true);
  assert.ok(scheduled);
  (scheduled as () => void)();
  await sync.whenIdle('p1', 'a1');

  assert.equal(sync.hasPending('p1', 'a1'), false);
  assert.equal(requests.length, 1);
  assert.equal(requests[0]?.expectedVersion, 3);
  assert.equal(requests[0]?.article.contentJson?.content?.[0]?.attrs?.src, null);
  assert.equal(requests[0]?.article.wordCount, '祠堂乙丙伯温'.length);
  assert.deepEqual(requests[0]?.article.linkedPersonIds, ['p1']);
  assert.deepEqual(requests[0]?.article.linkedChartIds, ['c1']);
  assert.equal((savedDoc as ArticleDocument | null)?.version, 4);
});

test('flush 立即提交并取消定时器，并保留源 projectId 与 articleId', async () => {
  let scheduled: (() => void) | null = null;
  let current = existing;
  const sent: ArticleWriteRequest[] = [];
  const sync = createArticleSync(
    async (request) => {
      sent.push(request);
      return {
        ok: true,
        article: { ...request.article, version: request.expectedVersion + 1 },
      };
    },
    {
      delayMs: 800,
      schedule: (fn) => {
        scheduled = fn;
        return 7;
      },
      cancel: () => {
        scheduled = null;
      },
    },
  );

  sync.noteEdit({
    projectId: 'proj-alpha',
    articleId: 'article-preface',
    readJson: () => makeDoc('谱序'),
    readCurrent: () => current,
    now: () => '2026-11-30 12:02',
    handlers: {
      onOptimistic: (doc) => {
        current = doc;
      },
      onSuccess: (article) => {
        current = article;
      },
      onConflict: () => assert.fail('不应冲突'),
    },
  });

  const flushed = sync.flush('proj-alpha', 'article-preface');
  assert.ok(flushed);
  assert.equal(scheduled, null);
  assert.equal(sync.flush('proj-alpha', 'article-preface'), null);
  await sync.whenIdle('proj-alpha', 'article-preface');

  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.projectId, 'proj-alpha');
  assert.equal(sent[0]?.articleId, 'article-preface');
  assert.equal(sent[0]?.article.wordCount, 2);
});

test('commitContent 不抬本地版本，按当前期望版本提交保存', async () => {
  let current = existing;
  const sent: ArticleWriteRequest[] = [];
  const sync = createArticleSync(async (request) => {
    sent.push(request);
    return {
      ok: true,
      article: { ...request.article, version: request.expectedVersion + 1 },
    };
  });

  let saved: ArticleDocument | null = null;
  const next = sync.commitContent({
    projectId: 'p1',
    articleId: 'a1',
    existing,
    updates: { title: '新题', contentJson: makeDoc('新正文') },
    updatedAt: '2026-11-30 12:05',
    readCurrent: () => current,
    handlers: {
      onSuccess: (article) => {
        saved = article;
      },
      onConflict: () => assert.fail('不应冲突'),
    },
  });
  current = next;

  assert.equal(next.version, 3);
  assert.equal(next.title, '新题');
  assert.equal(next.wordCount, 3);

  await sync.whenIdle('p1', 'a1');
  assert.equal(sent[0]?.expectedVersion, 3);
  assert.equal((saved as ArticleDocument | null)?.version, 4);
});

test('commitMeta 走同一 CAS 串行队列：先合并待提交正文，且 409 进入谱文冲突', async () => {
  let current = existing;
  const requests: ArticleWriteRequest[] = [];
  const serverDoc: ArticleDocument = { ...existing, version: 9, title: '服务器标题' };

  const sync = createArticleSync(
    async (request) => {
      requests.push(request);
      return { ok: false, status: 409, server: serverDoc };
    },
    {
      delayMs: 800,
      schedule: () => 1,
      cancel: () => undefined,
    },
  );

  let conflictSeen: { server: ArticleDocument; local: ArticleDocument } | null = null;
  const handlers = {
    onOptimistic: (doc: ArticleDocument) => {
      current = doc;
    },
    onSuccess: () => assert.fail('不应成功'),
    onConflict: (server: ArticleDocument, local: ArticleDocument) => {
      conflictSeen = { server, local };
    },
  };

  // Pending debounced body edit
  sync.noteEdit({
    projectId: 'p1',
    articleId: 'a1',
    readJson: () => makeDoc('未落盘正文'),
    readCurrent: () => current,
    now: () => '2026-11-30 12:06',
    handlers,
  });

  // Immediately rename / update meta
  sync.commitMeta({
    projectId: 'p1',
    articleId: 'a1',
    existing: current,
    meta: { title: '改名后', status: 'review', privacy: 'editors' },
    updatedAt: '2026-11-30 12:07',
    readCurrent: () => current,
    handlers,
  });

  await sync.whenIdle('p1', 'a1');

  // Coalesced into a single PATCH carrying both body edit and meta update
  assert.equal(requests.length, 1);
  assert.equal(requests[0]?.expectedVersion, 3);
  assert.equal(requests[0]?.article.title, '改名后');
  assert.equal(requests[0]?.article.status, 'review');
  assert.equal(requests[0]?.article.privacy, 'editors');
  assert.equal(requests[0]?.article.wordCount, 5);

  // 409 surfaced to conflict handler
  assert.ok(conflictSeen);
  assert.equal((conflictSeen as { server: ArticleDocument; local: ArticleDocument }).server.version, 9);
  assert.equal((conflictSeen as { server: ArticleDocument; local: ArticleDocument }).local.title, '改名后');
});

test('过期的 200 只推进版本，后续 commitMeta 使用新版本', async () => {
  let current: ArticleDocument = { ...existing, title: '一' };
  const versionsSent: number[] = [];
  let releaseFirst: () => void = () => undefined;
  const firstHeld = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });

  let finalArticle: ArticleDocument | null = null;
  const sync = createArticleSync(async (request) => {
    versionsSent.push(request.expectedVersion);
    if (versionsSent.length === 1) {
      sync.commitMeta({
        projectId: 'p1',
        articleId: 'a1',
        existing: current,
        meta: { title: '二' },
        updatedAt: '2026-11-30 12:11',
        readCurrent: () => current,
        handlers: {
          onOptimistic: (doc) => {
            current = doc;
          },
          onSuccess: (article) => {
            finalArticle = article;
            current = article;
          },
          onConflict: () => assert.fail('不应冲突'),
          onSupersededSuccess: (article) => {
            current = { ...current, version: article.version };
          },
        },
      });
      releaseFirst();
      await firstHeld;
    }
    return {
      ok: true,
      article: { ...request.article, version: request.expectedVersion + 1 },
    };
  });

  const first = sync.commitContent({
    projectId: 'p1',
    articleId: 'a1',
    existing,
    updates: { title: '一' },
    updatedAt: '2026-11-30 12:10',
    readCurrent: () => current,
    handlers: {
      onOptimistic: (doc) => {
        current = doc;
      },
      onSuccess: () => assert.fail('过期保存不应替换正文'),
      onConflict: () => assert.fail('不应冲突'),
    },
  });
  current = first;

  await sync.whenIdle('p1', 'a1');
  assert.deepEqual(versionsSent, [3, 4]);
  assert.equal((finalArticle as ArticleDocument | null)?.version, 5);
  assert.equal((finalArticle as ArticleDocument | null)?.title, '二');
});

test('resolveConflict 取服务器采用服务器谱文并作废进行中保存；留本地改用服务器版本重存', async () => {
  let saves = 0;
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let started: () => void = () => undefined;
  const startedPromise = new Promise<void>((resolve) => {
    started = resolve;
  });
  let replaced = false;
  const sent: ArticleWriteRequest[] = [];

  const sync = createArticleSync(async (request) => {
    saves += 1;
    sent.push(request);
    if (saves === 1) {
      started();
      await held;
      return { ok: true, article: { ...existing, version: 4, title: '过期成功' } };
    }
    return {
      ok: true,
      article: { ...request.article, version: request.expectedVersion + 1 },
    };
  });

  sync.commitContent({
    projectId: 'p1',
    articleId: 'a1',
    existing,
    updates: { title: '本地新题' },
    updatedAt: '2026-11-30 12:12',
    readCurrent: () => existing,
    handlers: {
      onSuccess: () => {
        replaced = true;
      },
      onConflict: () => assert.fail('不应冲突'),
    },
  });
  await startedPromise;

  const server = { ...existing, version: 8, title: '服务器' };
  const adopted = sync.resolveConflict({
    choice: 'take-server',
    projectId: 'p1',
    articleId: 'a1',
    local: { ...existing, title: '本地新题' },
    server,
    readCurrent: () => server,
    handlers: {
      onSuccess: () => assert.fail('取服务器不应再保存'),
      onConflict: () => assert.fail('不应冲突'),
    },
  });
  release();
  await sync.whenIdle('p1', 'a1');
  assert.equal(adopted.title, '服务器');
  assert.equal(adopted.version, 8);
  assert.equal(saves, 1);
  assert.equal(replaced, false);

  // Now test keep-local
  let current: ArticleDocument | undefined;
  let keptSaved: ArticleDocument | null = null;
  const resolved = sync.resolveConflict({
    choice: 'keep-local',
    projectId: 'p1',
    articleId: 'a1',
    local: { ...existing, title: '本地', version: 3 },
    server,
    readCurrent: () => current,
    handlers: {
      onOptimistic: (doc) => {
        current = doc;
      },
      onSuccess: (article) => {
        keptSaved = article;
      },
      onConflict: () => assert.fail('不应冲突'),
    },
  });
  assert.equal(resolved.title, '本地');
  assert.equal(resolved.version, 8);

  await sync.whenIdle('p1', 'a1');
  assert.equal(sent[1]?.expectedVersion, 8);
  assert.equal((keptSaved as ArticleDocument | null)?.version, 9);
});

test('invalidate 同时取消待触发防抖与作废进行中的保存；网络异常触发 onError', async () => {
  let cancelled = false;
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let replaced = false;
  let failedVersion: number | null = null;

  const sync = createArticleSync(
    async (request) => {
      if (request.articleId === 'a1') {
        await held;
        return { ok: true, article: { ...existing, version: 4, title: '迟到' } };
      }
      throw new Error('network down');
    },
    {
      delayMs: 800,
      schedule: () => 42,
      cancel: () => {
        cancelled = true;
      },
    },
  );

  sync.commitContent({
    projectId: 'p1',
    articleId: 'a1',
    existing,
    updates: { title: '本地新题' },
    updatedAt: '2026-11-30 12:15',
    readCurrent: () => existing,
    handlers: {
      onSuccess: () => {
        replaced = true;
      },
      onConflict: () => assert.fail('不应冲突'),
    },
  });
  sync.noteEdit({
    projectId: 'p1',
    articleId: 'a1',
    readJson: () => makeDoc('待防抖'),
    readCurrent: () => existing,
    handlers: {
      onSuccess: () => {
        replaced = true;
      },
      onConflict: () => assert.fail('不应冲突'),
    },
  });

  sync.invalidate('p1', 'a1');
  assert.equal(cancelled, true);
  assert.equal(sync.hasPending('p1', 'a1'), false);
  release();
  await sync.whenIdle('p1', 'a1');
  assert.equal(replaced, false);

  sync.commitContent({
    projectId: 'p1',
    articleId: 'a2',
    existing: { ...existing, id: 'a2' },
    updates: { title: '失败篇' },
    updatedAt: '2026-11-30 12:16',
    readCurrent: () => ({ ...existing, id: 'a2', title: '失败篇' }),
    handlers: {
      onSuccess: () => assert.fail('不应成功'),
      onConflict: () => assert.fail('不应冲突'),
      onError: (expectedVersion) => {
        failedVersion = expectedVersion;
      },
    },
  });
  await sync.whenIdle('p1', 'a2');
  assert.equal(failedVersion, 3);
});

test('保存失败后记录 hasFailed，调用 retry 可重新提交并恢复成功状态（#694）', async () => {
  let current = existing;
  let calls = 0;
  const sync = createArticleSync(async (request) => {
    calls += 1;
    if (calls === 1) {
      throw new Error('API 不可达');
    }
    return {
      ok: true,
      article: { ...request.article, version: request.expectedVersion + 1 },
    };
  });

  let errorCount = 0;
  let saved: ArticleDocument | null = null;
  sync.commitContent({
    projectId: 'p1',
    articleId: 'a1',
    existing,
    updates: { contentJson: makeDoc('离线编辑内容') },
    updatedAt: '2026-12-30 07:00',
    readCurrent: () => current,
    handlers: {
      onOptimistic: (doc) => {
        current = doc;
      },
      onSuccess: (article) => {
        saved = article;
      },
      onConflict: () => assert.fail('不应冲突'),
      onError: () => {
        errorCount += 1;
      },
    },
  });

  await sync.whenIdle('p1', 'a1');
  assert.equal(errorCount, 1);
  assert.equal(sync.hasFailed('p1', 'a1'), true);
  assert.equal(sync.hasFailed(), true);

  assert.equal(sync.retry(), true);
  await sync.whenIdle('p1', 'a1');
  assert.equal(calls, 2);
  assert.equal(sync.hasFailed('p1', 'a1'), false);
  assert.equal((saved as ArticleDocument | null)?.version, 4);
});

test('ADR-0247: 持续编辑时 maxWaitMs 到期强制落盘，避免防抖饥饿', async () => {
  let nextHandle = 1;
  const timers = new Map<number, { fn: () => void; ms: number }>();
  let current: ArticleDocument = { ...existing, contentJson: makeDoc('初始') };
  const requests: ArticleWriteRequest[] = [];

  const sync = createArticleSync(
    async (request) => {
      requests.push(request);
      return {
        ok: true,
        article: { ...request.article, version: request.expectedVersion + 1 },
      };
    },
    {
      delayMs: 1500,
      maxWaitMs: 10_000,
      schedule: (fn, ms) => {
        const handle = nextHandle++;
        timers.set(handle, { fn, ms });
        return handle;
      },
      cancel: (handle) => {
        timers.delete(handle);
      },
    },
  );

  const handlers = {
    onOptimistic: (doc: ArticleDocument) => {
      current = doc;
    },
    onSuccess: (article: ArticleDocument) => {
      current = article;
    },
    onConflict: () => assert.fail('不应冲突'),
  };

  sync.noteEdit({
    projectId: 'p1',
    articleId: 'a1',
    readJson: () => makeDoc('第一次输入'),
    readCurrent: () => current,
    handlers,
  });
  sync.noteEdit({
    projectId: 'p1',
    articleId: 'a1',
    readJson: () => makeDoc('第二次连续输入'),
    readCurrent: () => current,
    handlers,
  });

  // 应存在 1 个 1500ms 防抖定时器与 1 个 10000ms maxWait 定时器
  const maxWaitEntry = [...timers.entries()].find(([, t]) => t.ms === 10_000);
  assert.ok(maxWaitEntry, '应注册 maxWait 定时器');
  timers.delete(maxWaitEntry[0]);
  maxWaitEntry[1].fn();
  await sync.whenIdle('p1', 'a1');

  assert.equal(requests.length, 1);
  assert.equal(requests[0]?.article.wordCount, '第二次连续输入'.length);
});

test('ADR-0247: 正文与上次已保存快照一致时跳过无效 PATCH 并触发 onNoopSaved', async () => {
  const current: ArticleDocument = { ...existing, contentJson: makeDoc('原文') };
  const requests: ArticleWriteRequest[] = [];
  let noopCount = 0;

  const sync = createArticleSync(
    async (request) => {
      requests.push(request);
      return {
        ok: true,
        article: { ...request.article, version: request.expectedVersion + 1 },
      };
    },
    {
      delayMs: 1500,
      schedule: () => 1,
      cancel: () => undefined,
    },
  );

  sync.noteEdit({
    projectId: 'p1',
    articleId: 'a1',
    readJson: () => makeDoc('原文'),
    readCurrent: () => current,
    handlers: {
      onSuccess: () => assert.fail('无变更不应发请求'),
      onConflict: () => assert.fail('不应冲突'),
      onNoopSaved: () => {
        noopCount += 1;
      },
    },
  });

  sync.flush('p1', 'a1');
  await sync.whenIdle('p1', 'a1');

  assert.equal(requests.length, 0);
  assert.equal(noopCount, 1);
});

test('ADR-0247: 本地草稿在编辑后落盘，云端保存成功后自动清理；离页 flushKeepalive 同时保活与落盘', async () => {
  let nextHandle = 1;
  const timers = new Map<number, { fn: () => void; ms: number }>();
  const draftStore = createMemoryLocalDraftStore();
  let current: ArticleDocument = { ...existing, contentJson: makeDoc('初始') };
  const keepaliveSent: ArticleWriteRequest[] = [];

  const sync = createArticleSync(
    async (request) => ({
      ok: true,
      article: { ...request.article, version: request.expectedVersion + 1 },
    }),
    {
      delayMs: 1500,
      maxWaitMs: 10_000,
      localDraftDelayMs: 300,
      localDraftStore: draftStore,
      saveKeepalive: (req) => {
        keepaliveSent.push(req);
        return true;
      },
      schedule: (fn, ms) => {
        const handle = nextHandle++;
        timers.set(handle, { fn, ms });
        return handle;
      },
      cancel: (handle) => {
        timers.delete(handle);
      },
    },
  );

  const handlers = {
    onOptimistic: (doc: ArticleDocument) => {
      current = doc;
    },
    onSuccess: (article: ArticleDocument) => {
      current = article;
    },
    onConflict: () => assert.fail('不应冲突'),
  };

  sync.noteEdit({
    projectId: 'p1',
    articleId: 'a1',
    readJson: () => makeDoc('新草稿内容'),
    readCurrent: () => current,
    handlers,
  });

  const draftTimer = [...timers.entries()].find(([, t]) => t.ms === 300);
  assert.ok(draftTimer);
  timers.delete(draftTimer[0]);
  draftTimer[1].fn();

  const key = makeArticleStorageKey('p1', 'a1');
  const savedDraft = await draftStore.get(key);
  assert.ok(savedDraft);
  assert.equal(savedDraft?.wordCount, 5);

  // 云端保存成功后清理本地草稿
  sync.flush('p1', 'a1');
  await sync.whenIdle('p1', 'a1');
  assert.equal(await draftStore.get(key), null);

  // 再次编辑后触发离页 keepalive
  sync.noteEdit({
    projectId: 'p1',
    articleId: 'a1',
    readJson: () => makeDoc('离页前最后一句'),
    readCurrent: () => current,
    handlers,
  });
  assert.equal(sync.flushKeepalive('p1', 'a1'), true);
  assert.equal(keepaliveSent.length, 1);
  assert.ok(await draftStore.get(key));
});

test('ADR-0247 回归: PostgreSQL jsonb 重排键序回包后仍能正确命中内容指纹去重', async () => {
  const clientDoc = {
    type: 'doc',
    attrs: { writingMode: 'horizontal' },
    content: [{ type: 'paragraph', content: [{ type: 'text', text: '同文不同键序' }] }],
  };
  const pgReorderedDoc = {
    attrs: { writingMode: 'horizontal' },
    content: [{ content: [{ text: '同文不同键序', type: 'text' }], type: 'paragraph' }],
    type: 'doc',
  };
  let current: ArticleDocument = { ...existing, contentJson: makeDoc('旧文') };
  let saveCalls = 0;
  let noopCalls = 0;

  const sync = createArticleSync(async (request) => {
    saveCalls += 1;
    return {
      ok: true,
      article: {
        ...request.article,
        contentJson: pgReorderedDoc,
        version: request.expectedVersion + 1,
      },
    };
  });

  const handlers = {
    onOptimistic: (doc: ArticleDocument) => {
      current = doc;
    },
    onSuccess: (article: ArticleDocument) => {
      current = article;
    },
    onNoopSaved: () => {
      noopCalls += 1;
    },
    onConflict: () => assert.fail('不应冲突'),
  };

  sync.noteEdit({
    projectId: 'p1',
    articleId: 'a1',
    readJson: () => clientDoc,
    readCurrent: () => current,
    handlers,
  });
  sync.flush('p1', 'a1');
  await sync.whenIdle('p1', 'a1');
  assert.equal(saveCalls, 1);

  // 再次提交语义相同但键序为 ProseMirror 原序的文档，应命中去重不再发 PATCH
  sync.noteEdit({
    projectId: 'p1',
    articleId: 'a1',
    readJson: () => clientDoc,
    readCurrent: () => current,
    handlers,
  });
  sync.flush('p1', 'a1');
  await sync.whenIdle('p1', 'a1');
  assert.equal(saveCalls, 1);
  assert.equal(noopCalls, 1);
});

test('ADR-0247 回归: PATCH 在途期间有新编辑排队时，前一次保存成功不得误删新本地草稿', async () => {
  let nextHandle = 1;
  const timers = new Map<number, { fn: () => void; ms: number }>();
  const draftStore = createMemoryLocalDraftStore();
  let current: ArticleDocument = { ...existing, contentJson: makeDoc('初始') };
  const firstSaveGate: {
    resolve?: (res: { ok: true; article: ArticleDocument }) => void;
  } = {};
  let saveCalls = 0;

  const sync = createArticleSync(
    async (request) => {
      saveCalls += 1;
      if (saveCalls === 1) {
        return new Promise((resolve) => {
          firstSaveGate.resolve = resolve;
        });
      }
      return {
        ok: true,
        article: { ...request.article, version: request.expectedVersion + 1 },
      };
    },
    {
      delayMs: 1500,
      maxWaitMs: 10_000,
      localDraftDelayMs: 300,
      localDraftStore: draftStore,
      schedule: (fn, ms) => {
        const handle = nextHandle++;
        timers.set(handle, { fn, ms });
        return handle;
      },
      cancel: (handle) => {
        timers.delete(handle);
      },
    },
  );

  const handlers = {
    onOptimistic: (doc: ArticleDocument) => {
      current = doc;
    },
    onSuccess: (article: ArticleDocument) => {
      current = article;
    },
    onConflict: () => assert.fail('不应冲突'),
  };

  sync.noteEdit({
    projectId: 'p1',
    articleId: 'a1',
    readJson: () => makeDoc('第一段'),
    readCurrent: () => current,
    handlers,
  });
  sync.flush('p1', 'a1');

  // 第一次 PATCH 在途期间，用户继续输入并触发 300ms 本地草稿落盘
  sync.noteEdit({
    projectId: 'p1',
    articleId: 'a1',
    readJson: () => makeDoc('第一段加新字'),
    readCurrent: () => current,
    handlers,
  });
  const draftTimer = [...timers.entries()].find(([, t]) => t.ms === 300);
  assert.ok(draftTimer);
  timers.delete(draftTimer[0]);
  draftTimer[1].fn();

  const key = makeArticleStorageKey('p1', 'a1');
  assert.ok(await draftStore.get(key), '新本地草稿应已写入');

  // 第一次 PATCH 完成：因为仍有新编辑在 pending 队列中，本地草稿应保留
  assert.ok(firstSaveGate.resolve);
  firstSaveGate.resolve({
    ok: true,
    article: { ...current, contentJson: makeDoc('第一段'), version: current.version + 1 },
  });
  await sync.whenIdle('p1', 'a1');
  const draftAfterFirstSave = await draftStore.get(key);
  assert.ok(draftAfterFirstSave, '存在待发送新编辑时不应误删本地草稿');
  assert.equal(draftAfterFirstSave?.wordCount, 6);

  // 第二次保存完成后再清理本地草稿
  sync.flush('p1', 'a1');
  await sync.whenIdle('p1', 'a1');
  assert.equal(await draftStore.get(key), null);
});
