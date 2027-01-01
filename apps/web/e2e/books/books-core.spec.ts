import { expect, test } from '@playwright/test';
import { ensureLiveProxyHealthy } from '../auth/helpers';
import {
  createArticleViaApi,
  createIsolatedTenantViaApi,
} from '../fixtures/workspace-fixture';

test.describe('Books Core E2E（谱书核心闭环与 #644-#649/#653 回归）', () => {
  test.beforeEach(async ({ request }) => {
    await ensureLiveProxyHealthy(request);
  });

  test('新建谱书、添加谱文禁用校验(#646)、撤销落库(#645)、全书设置钻取自动保存(#644/#653)、右侧无溢出(#649)与全屏预览(#647/#648)', async ({
    page,
  }) => {
    const { demoProjectId } = await createIsolatedTenantViaApi(page, {
      emailPrefix: 'e2e-books-core',
    });

    await page.goto(`/projects/${demoProjectId}/books`);
    await expect(page.getByTestId('book-overview-hub')).toBeVisible({
      timeout: 15_000,
    });
    await page.getByTestId('book-overview-edit-btn').click();
    await expect(page.getByTestId('book-workbench-unified')).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId('book-app-tree-sidebar')).toBeVisible();

    // 1. 新建谱书（勾选自动装入全套固定页与全族世系、谱文）
    const newBookName = 'E2E 回归测试谱书';
    await page.getByTestId('book-list-create-btn').click();
    await page.getByRole('menuitem', { name: '新建谱书' }).click();
    await page.getByTestId('book-basic-name-input').fill(newBookName);
    await page.getByTestId('book-basic-auto-assemble-checkbox').check();

    const createBookResPromise = page.waitForResponse(
      (res) =>
        res.request().method() === 'POST' &&
        /\/api\/v1\/projects\/[^/]+\/books$/.test(res.url()),
    );
    await page.getByTestId('create-book-submit-btn').click();
    const createBookRes = await createBookResPromise;
    expect(createBookRes.status()).toBe(201);
    const createdPayload = (await createBookRes.json()) as {
      book?: { id?: string };
    };
    if (createdPayload.book?.id) {
      await expect(page).toHaveURL(
        new RegExp(`book=${createdPayload.book.id}`),
        { timeout: 15_000 },
      );
    }

    const pagesTree = page.getByTestId('book-sidebar-unified-tree');
    await expect(pagesTree).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('book-checklist-front-matter')).toBeVisible({
      timeout: 15_000,
    });

    // 2. 通过 API 追加一篇尚未入册的谱文，验证 AddArticleModal 中已入册禁用（#646）与新增入册
    const extraArticleTitle = 'E2E 独立家训';
    await createArticleViaApi(page, demoProjectId, {
      title: extraArticleTitle,
      contentText: '崇德向善，耕读传家。',
    });
    await page.reload();
    await expect(pagesTree).toBeVisible({ timeout: 15_000 });

    const newBookRow = page
      .locator('[role="treeitem"]', { hasText: newBookName })
      .first()
      .locator('[data-slot="tree-row"]')
      .first();
    await expect(newBookRow).toBeVisible({ timeout: 15_000 });
    const addContentBtn = page.getByRole('button', {
      name: `向「${newBookName}」添加内容`,
      exact: true,
    });
    await expect(async () => {
      await newBookRow.scrollIntoViewIfNeeded();
      await newBookRow.hover();
      await expect(addContentBtn).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 15_000 });
    await addContentBtn.click();
    await page.getByRole('menuitem', { name: '添加谱文页面' }).click();

    // 回归 #646：范例谱文已在册，应展示「已入册」且复选框禁用
    const seededArticleRow = page
      .locator('label', { hasText: '眉山苏氏修谱凡例与字辈考' })
      .first();
    await expect(seededArticleRow).toBeVisible({ timeout: 15_000 });
    await expect(seededArticleRow.getByText('已入册')).toBeVisible();
    await expect(seededArticleRow.locator('input[type="checkbox"]')).toBeDisabled();

    // 勾选新谱文并添加至谱书
    const extraArticleRow = page
      .locator('label', { hasText: extraArticleTitle })
      .first();
    await expect(extraArticleRow).toBeVisible();
    await extraArticleRow.locator('input[type="checkbox"]').check();

    const addArticleSaveRes = page.waitForResponse(
      (res) =>
        res.request().method() === 'PATCH' &&
        /\/api\/v1\/projects\/[^/]+\/books\/[^/]+$/.test(res.url()),
      { timeout: 20_000 },
    );
    await page.getByRole('button', { name: '添加至谱书' }).click();
    expect((await addArticleSaveRes).status()).toBe(200);
    await expect(pagesTree.getByText(extraArticleTitle).first()).toBeVisible({
      timeout: 15_000,
    });

    // 3. 回归 #645：目录撤销后必须真实落库，刷新页面不应回弹
    const undoSaveRes = page.waitForResponse(
      (res) =>
        res.request().method() === 'PATCH' &&
        /\/api\/v1\/projects\/[^/]+\/books\/[^/]+$/.test(res.url()),
      { timeout: 20_000 },
    );
    await page.getByTestId('book-undo-btn').click();
    expect((await undoSaveRes).status()).toBe(200);
    await expect(pagesTree.getByText(extraArticleTitle)).toHaveCount(0, {
      timeout: 15_000,
    });

    await page.reload();
    await expect(pagesTree).toBeVisible({ timeout: 15_000 });
    await expect(pagesTree.getByText(extraArticleTitle)).toHaveCount(0);

    // 4. 回归 #653 & #644：选中目录页后打开全书设置，画布不跳回封面；进入钻取页修改装订方式能自动保存并落库
    await page.getByTestId('book-checklist-toc').click();
    const previewPane = page.getByTestId('book-live-preview-pane');
    await expect(
      previewPane.locator('[data-front-matter-type="cover"]'),
    ).toHaveCount(0);

    await page.getByTestId('book-global-settings-btn').click();
    // 回归 #653：打开全书设置时画布停留在当前目录页，不跳回封面
    await expect(
      previewPane.locator('[data-front-matter-type="cover"]'),
    ).toHaveCount(0);

    // 回归 #644：进入「简繁转换」钻取页修改为「全部繁体」，自动保存队列仍正常落库
    await page.getByTestId('script-conversion-group').click();
    const choiceSubView = page.getByTestId('book-inspector-choice-subview');
    await expect(choiceSubView).toBeVisible();

    const drillSaveRes = page.waitForResponse(
      (res) =>
        res.request().method() === 'PUT' &&
        /\/api\/v1\/projects\/[^/]+\/layout-config$/.test(res.url()),
      { timeout: 20_000 },
    );
    await choiceSubView.getByRole('radio', { name: /全部繁体/ }).click();
    expect((await drillSaveRes).status()).toBe(200);

    // 刷新页面验证钻取页保存的「全部繁体」已持久化
    await page.reload();
    await expect(pagesTree).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('book-global-settings-btn').click();
    await expect(page.getByTestId('script-conversion-group')).toContainText(
      '全部繁体',
      { timeout: 15_000 },
    );

    // 5. 回归 #649：选中封面（封一）及其组件后，右侧属性面板与透明度胶囊无横向溢出
    await pagesTree.getByText('封面（封一）').first().click();
    const firstComponentRow = page
      .getByTestId('book-tree-components-slot')
      .locator('[data-testid^="book-component-list-row-"]')
      .first();
    await expect(firstComponentRow).toBeVisible({ timeout: 15_000 });
    await firstComponentRow.click();

    const opacityInput = page.getByTestId('component-opacity-input');
    await expect(opacityInput).toBeVisible({ timeout: 15_000 });

    const overflowCheck = await page.evaluate(() => {
      const pane = document.querySelector<HTMLElement>(
        '[data-testid="book-contextual-edit-pane"]',
      );
      const upper = document.querySelector<HTMLElement>(
        '[data-testid="book-inspector-upper-pane"]',
      );
      const opacity = document.querySelector<HTMLElement>(
        '[data-testid="component-opacity-input"]',
      );
      if (!pane || !upper || !opacity) {
        return { ok: false, reason: 'missing elements' };
      }
      const paneRect = pane.getBoundingClientRect();
      const opacityRect = opacity.getBoundingClientRect();
      return {
        ok:
          upper.scrollWidth <= upper.clientWidth + 1 &&
          opacityRect.right <= paneRect.right + 1,
        upperScrollWidth: upper.scrollWidth,
        upperClientWidth: upper.clientWidth,
        opacityRight: opacityRect.right,
        paneRight: paneRect.right,
      };
    });
    expect(
      overflowCheck.ok,
      `Right inspector horizontal overflow detected: ${JSON.stringify(overflowCheck)}`,
    ).toBe(true);

    // 6. 回归 #648 & #647：全屏预览缩略图真实高度渲染，退出预览清空 mode=launch 且刷新不反弹
    await page.getByTestId('book-launch-preview-btn').click();
    const previewOverlay = page.getByTestId('book-launch-preview-overlay');
    await expect(previewOverlay).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveURL(/mode=launch/);

    // 切换缩略图标签并验证封面缩略图真实高度未塌陷（#648）
    await page.getByTestId('unified-reader-tab-thumbnails').click();
    const coverThumb = page
      .getByTestId('unified-reader-sidebar')
      .locator('[data-front-matter-type="cover"]')
      .first();
    await expect(coverThumb).toBeVisible({ timeout: 15_000 });
    const thumbBox = await coverThumb.boundingBox();
    expect(thumbBox?.height ?? 0).toBeGreaterThan(40);

    // 退出全屏预览并验证 URL 清除 mode=launch（#647）
    await page.getByTestId('book-launch-exit-btn').click();
    await expect(previewOverlay).toHaveCount(0, { timeout: 15_000 });
    await expect(page).not.toHaveURL(/mode=launch/);

    await page.reload();
    await expect(page.getByTestId('book-workbench-unified')).toBeVisible({
      timeout: 15_000,
    });
    await expect(previewOverlay).toHaveCount(0);
  });

  test('家族设置 → 生成设置完整 12 项与谱书属性面板风格统一且可持久化', async ({
    page,
  }) => {
    const { demoProjectId } = await createIsolatedTenantViaApi(page, {
      emailPrefix: 'e2e-family-gen-settings',
    });

    await page.goto(
      `/projects/${demoProjectId}/settings?section=settings&focus=general`,
    );

    // 侧边栏应完整展示 11 个生成设置子项（全局已合并字体，含封面/扉页/目录/封底）
    for (const focus of [
      'general',
      'cover',
      'cover_inside',
      'title_page',
      'copyright',
      'toc',
      'index',
      'lineage_tree',
      'lineage_table',
      'back_cover_inside',
      'back_cover',
    ]) {
      await expect(
        page.getByTestId(`family-nav-focus-${focus}`),
      ).toBeVisible({ timeout: 15_000 });
    }

    // 全局页展示谱书信息、全书体例与字体设置完整控件
    await expect(
      page.getByTestId('family-generation-section-general'),
    ).toBeVisible();
    await expect(page.getByTestId('inline-preset-group-binding')).toBeVisible();

    // 切换至「封面-封一」可渲染装帧设置表单
    await page.getByTestId('family-nav-focus-cover').click();
    await expect(
      page.getByTestId('family-settings-section-cover'),
    ).toBeVisible({ timeout: 15_000 });

    // 切换至「目录」可渲染与谱书一致的目录设置
    await page.getByTestId('family-nav-focus-toc').click();
    await expect(page.getByTestId('inline-toc-group-visibility')).toBeVisible({
      timeout: 15_000,
    });

    // 切换至「世系图」验证丢失的每页世数/图谱样式已恢复，并能切换保存
    await page.getByTestId('family-nav-focus-lineage_tree').click();
    await expect(
      page.getByTestId('inline-preset-group-generations'),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByTestId('inline-preset-group-tree-variant'),
    ).toBeVisible();

    // 切换至「世系表」验证行传样式/世数边框/显示照片已恢复，且点击下钻采用谱书同款面板内下钻视图
    await page.getByTestId('family-nav-focus-lineage_table').click();
    await expect(
      page.getByTestId('inline-preset-group-register-style'),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('inline-preset-group-photo')).toBeVisible();

    const standaloneBtn = page.getByTestId('inline-preset-photo-standalone');
    const isStandaloneChecked =
      (await standaloneBtn.getAttribute('aria-checked')) === 'true';
    const targetPhotoTestId = isStandaloneChecked
      ? 'inline-preset-photo-none'
      : 'inline-preset-photo-standalone';

    const saveRes = page.waitForResponse(
      (res) =>
        res.request().method() === 'PUT' &&
        /\/api\/v1\/projects\/[^/]+\/layout-config$/.test(res.url()),
      { timeout: 20_000 },
    );
    await page.getByTestId(targetPhotoTestId).click();
    expect((await saveRes).status()).toBe(200);

    // 刷新页面验证持久化生效
    await page.reload();
    await expect(page.getByTestId(targetPhotoTestId)).toHaveAttribute(
      'aria-checked',
      'true',
      { timeout: 15_000 },
    );
  });
});
