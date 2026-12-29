import { expect, test } from '@playwright/test';
import { ensureLiveProxyHealthy } from '../auth/helpers';
import { createIsolatedTenantViaApi } from '../fixtures/workspace-fixture';

test.describe('Articles Core E2E（谱文核心闭环）', () => {
  test.beforeEach(async ({ request }) => {
    await ensureLiveProxyHealthy(request);
  });

  test('新建谱文、富文本编辑自动保存、刷新校验持久化、重命名与删除', async ({
    page,
  }) => {
    const { demoProjectId } = await createIsolatedTenantViaApi(page, {
      emailPrefix: 'e2e-articles-core',
    });

    await page.goto(`/projects/${demoProjectId}/articles`);

    const treePanel = page.getByTestId('article-tree-panel');
    await expect(treePanel).toBeVisible({ timeout: 15_000 });

    // 1. 新建谱文
    await page.getByTestId('article-tree-create-btn').click();
    await page.getByRole('menuitem', { name: '新建谱文' }).click();

    const titleInput = page.locator('#articleTitleInput');
    await expect(titleInput).toBeVisible();
    await titleInput.fill('桐梓修谱序言');

    const createArticleRes = page.waitForResponse(
      (res) =>
        res.request().method() === 'POST' &&
        /\/api\/v1\/projects\/[^/]+\/articles$/.test(res.url()),
    );
    await page.getByRole('button', { name: '创建', exact: true }).click();
    expect((await createArticleRes).status()).toBe(201);

    await expect(treePanel.getByText('桐梓修谱序言').first()).toBeVisible({
      timeout: 15_000,
    });

    // 2. 在富文本编辑器输入正文并等待自动保存落库（PATCH /articles/:id）
    const editorRoot = page.getByTestId('word-article-editor');
    await expect(editorRoot).toBeVisible({ timeout: 15_000 });
    const proseMirror = editorRoot.locator('.ProseMirror[contenteditable="true"]').first();
    await expect(proseMirror).toBeVisible({ timeout: 15_000 });
    await proseMirror.click();

    const uniqueBody = '饮水思源，敬宗收族，今重修谱牒以传后世。';
    const autoSaveRes = page.waitForResponse(
      (res) =>
        res.request().method() === 'PATCH' &&
        /\/api\/v1\/projects\/[^/]+\/articles\/[^/]+$/.test(res.url()),
      { timeout: 20_000 },
    );
    await page.keyboard.type(uniqueBody);
    expect((await autoSaveRes).status()).toBe(200);

    // 3. 整页刷新后验证正文内容持久化
    await page.reload();
    await expect(treePanel.getByText('桐梓修谱序言').first()).toBeVisible({
      timeout: 15_000,
    });
    await treePanel.getByText('桐梓修谱序言').first().click();
    await expect(
      page.getByTestId('word-article-editor').locator('.ProseMirror').first(),
    ).toContainText(uniqueBody, { timeout: 15_000 });

    // 4. 通过侧栏更多菜单编辑属性完成重命名
    const articleRow = treePanel.locator('li', { hasText: '桐梓修谱序言' }).first();
    await articleRow.hover();
    await articleRow.getByRole('button', { name: '更多操作', exact: true }).click();
    await page.getByRole('menuitem', { name: '编辑属性' }).click();

    await expect(titleInput).toBeVisible();
    await titleInput.fill('桐梓重修谱序');

    const renameRes = page.waitForResponse(
      (res) =>
        res.request().method() === 'PATCH' &&
        /\/api\/v1\/projects\/[^/]+\/articles\/[^/]+$/.test(res.url()),
    );
    await page.getByRole('button', { name: '保存', exact: true }).click();
    expect((await renameRes).status()).toBe(200);

    await expect(treePanel.getByText('桐梓重修谱序').first()).toBeVisible({
      timeout: 15_000,
    });

    // 刷新验证重命名持久化
    await page.reload();
    await expect(treePanel.getByText('桐梓重修谱序').first()).toBeVisible({
      timeout: 15_000,
    });

    // 5. 删除该谱文并刷新验证彻底移除
    const renamedRow = treePanel.locator('li', { hasText: '桐梓重修谱序' }).first();
    await renamedRow.hover();
    await renamedRow.getByRole('button', { name: '更多操作', exact: true }).click();
    await page.getByRole('menuitem', { name: '删除谱文' }).click();

    const deleteRes = page.waitForResponse(
      (res) =>
        res.request().method() === 'DELETE' &&
        /\/api\/v1\/projects\/[^/]+\/articles\/[^/]+$/.test(res.url()),
    );
    await page.getByRole('button', { name: '确认删除', exact: true }).click();
    expect((await deleteRes).status()).toBe(200);

    await expect(treePanel.getByText('桐梓重修谱序')).toHaveCount(0, {
      timeout: 15_000,
    });

    await page.reload();
    await expect(treePanel.getByText('桐梓重修谱序')).toHaveCount(0, {
      timeout: 15_000,
    });
  });
});
