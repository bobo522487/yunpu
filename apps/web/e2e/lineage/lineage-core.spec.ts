import { expect, test } from '@playwright/test';
import { ensureLiveProxyHealthy } from '../auth/helpers';
import { createIsolatedTenantViaApi } from '../fixtures/workspace-fixture';

test.describe('Lineage Core E2E（世系核心闭环）', () => {
  test.beforeEach(async ({ request }) => {
    await ensureLiveProxyHealthy(request);
  });

  test('新建世系图、切换视图、新增亲属与编辑人物属性并刷新持久化', async ({
    page,
  }) => {
    const { demoProjectId } = await createIsolatedTenantViaApi(page, {
      emailPrefix: 'e2e-lineage-core',
    });

    await page.goto(`/projects/${demoProjectId}/lineage`);

    // 1. 验证范例世系目录与画布始祖节点正常渲染（同姓世系默认省姓显示「序」）
    const treePanel = page.getByTestId('lineage-tree-panel');
    await expect(treePanel).toBeVisible({ timeout: 15_000 });
    await expect(treePanel.getByText('总世系与支系')).toBeVisible();
    await expect(treePanel.getByText('眉山苏氏总世系')).toBeVisible();
    await expect(
      page.locator('[role="group"][aria-label*="序，男"]').first(),
    ).toBeVisible({ timeout: 15_000 });

    // 2. 新建第二张世系图并验证开基始祖渲染
    await page.getByTestId('lineage-tree-create-btn').click();
    await page.getByRole('menuitem', { name: '新建世系图' }).click();
    await page.locator('#addLineageName').fill('德安分房世系');
    await page.locator('#addLineageSurname').fill('陈');
    await page.locator('#addLineageProgenitor').fill('陈分祖');

    const createLineageRes = page.waitForResponse(
      (res) =>
        res.request().method() === 'POST' &&
        /\/api\/v1\/projects\/[^/]+\/lineages$/.test(res.url()),
    );
    await page.locator('#lineageModalSubmitBtn').click();
    expect((await createLineageRes).status()).toBe(201);

    // 3. 切换至竖向视图并在新建世系图画布上为始祖「分祖」加入儿女（POST /relatives）
    await page.getByTestId('lineage-view-menu-button').click();
    await page.getByRole('menuitemradio', { name: '竖向' }).click();

    const progenitorNode = page
      .locator('[role="group"][aria-label*="分祖"]')
      .first();
    await expect(progenitorNode).toBeVisible({ timeout: 15_000 });

    await progenitorNode.click();
    const drawer = page.getByRole('complementary', { name: '人物详情抽屉' });
    await expect(drawer).toBeVisible({ timeout: 15_000 });

    await progenitorNode.locator('button[aria-label*="加入亲属"]').click();
    await page.getByRole('menuitem', { name: '加入儿女' }).click();
    await page.getByTestId('zh-first-name').fill('季常');

    const createChildRes = page.waitForResponse(
      (res) =>
        res.request().method() === 'POST' &&
        /\/api\/v1\/projects\/[^/]+\/relatives$/.test(res.url()),
    );
    await page.getByRole('button', { name: '保存', exact: true }).click();
    expect((await createChildRes).status()).toBe(201);

    await expect(
      page.locator('[role="group"][aria-label*="季常"]').first(),
    ).toBeVisible({ timeout: 15_000 });

    // 4. 在人物详情抽屉为始祖「分祖」新增称谓属性（PUT /persons/:personId/aggregate）
    await progenitorNode.click();
    await expect(drawer).toBeVisible();
    await drawer.getByTestId('basic-info-add-trigger').click();

    const attrForm = drawer.getByTestId('person-attribute-subview');
    await expect(attrForm).toBeVisible();
    await attrForm
      .getByTestId('attribute-kind-tiles')
      .getByRole('radio', { name: '称谓', exact: true })
      .click();
    await attrForm.getByLabel('名称').fill('义门公');

    const saveAttrRes = page.waitForResponse(
      (res) =>
        res.request().method() === 'PUT' &&
        /\/api\/v1\/projects\/[^/]+\/persons\/[^/]+\/aggregate$/.test(res.url()),
    );
    await attrForm.getByRole('button', { name: '保存', exact: true }).click();
    expect((await saveAttrRes).status()).toBe(200);
    await expect(
      drawer.getByTestId('basic-info-alias-item').filter({ hasText: '义门公' }),
    ).toBeVisible({ timeout: 15_000 });

    // 5. 切回「眉山苏氏总世系」验证多世系目录切换正常，随后刷新验证持久化
    await treePanel.getByText('眉山苏氏总世系').first().click();
    await expect(
      page.locator('[role="group"][aria-label*="序，男"]').first(),
    ).toBeVisible({ timeout: 15_000 });

    await page.reload();
    await expect(treePanel.getByText('德安分房世系').first()).toBeVisible({
      timeout: 15_000,
    });
    await treePanel.getByText('德安分房世系').first().click();
    await expect(
      page.locator('[role="group"][aria-label*="季常"]').first(),
    ).toBeVisible({ timeout: 15_000 });

    await page.locator('[role="group"][aria-label*="分祖"]').first().click();
    await expect(
      drawer.getByTestId('basic-info-alias-item').filter({ hasText: '义门公' }),
    ).toBeVisible({ timeout: 15_000 });
  });
});
