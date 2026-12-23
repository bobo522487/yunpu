import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import '../extensions/articleSchema.happy-dom.ts';
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createInitialArticleSeed } from '../articleData.ts';
import { ARTICLE_TEMPLATES, getArticleTemplate } from './articleTemplates.ts';

const ctx = {
  familyName: '陈氏',
  surname: '陈',
  hallName: '德星堂',
  ancestor: '陈伯温',
  region: null,
};

test('十三个模板都能生成非空正文', () => {
  assert.equal(ARTICLE_TEMPLATES.length, 13);
  for (const template of ARTICLE_TEMPLATES) {
    const html = template.buildContent(ctx);
    assert.equal(html.includes('<'), true, template.id);
  }
  assert.equal(getArticleTemplate('donors')?.name, '捐资芳名录');
  assert.equal(getArticleTemplate('blank')?.buildContent(ctx), '<p></p>');
});

test('种子谱文改为模板投影并带上文体', () => {
  const seed = createInitialArticleSeed('proj-1', ctx);
  const preface = seed.articles['proj-1::article-preface'];
  assert.equal(preface.docType, 'preface');
  assert.equal(preface.status, 'draft');
  assert.equal(preface.privacy, 'clan');
  assert.equal(preface.version, 1);
  assert.equal(preface.contentJson?.type, 'doc');
  assert.match(JSON.stringify(preface.contentJson), /修谱缘起/);
  assert.ok(preface.wordCount > 20);
});
test('ADR-0177 新建弹窗与空态接入常用模板快选与双入口内容生成', () => {
  const modalSrc = readFileSync(
    resolve(__dirname, '../components/ArticleMetaModal.tsx'),
    'utf-8',
  );
  assert.match(modalSrc, /article-template-picker/);
  assert.match(modalSrc, /article-more-templates-toggle/);
  assert.match(modalSrc, /PRIMARY_TEMPLATE_IDS/);

  const pageSrc = readFileSync(
    resolve(__dirname, '../pages/ArticlesPage.tsx'),
    'utf-8',
  );
  assert.match(pageSrc, /article-empty-quickstart/);
  assert.match(pageSrc, /article-folder-quickstart/);
  assert.match(pageSrc, /handleQuickCreateFromTemplate/);

  const treeSrc = readFileSync(
    resolve(__dirname, '../../project/components/ArticleTreePanel.tsx'),
    'utf-8',
  );
  assert.match(treeSrc, /getArticleTemplate/);
  assert.match(treeSrc, /buildContent\(seedContext\)/);
});
