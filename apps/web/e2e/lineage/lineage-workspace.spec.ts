import { expect, test } from '@playwright/test';
import {
  DEFAULT_E2E_PASSWORD,
  ensureLiveProxyHealthy,
  registerUserViaUi,
  uniqueEmail,
} from '../auth/helpers';

test.describe('Lineage Workspace End-to-End Persistence', () => {
  test.beforeEach(async ({ request }) => {
    await ensureLiveProxyHealthy(request);
  });

  test('new user demo project, flat folders, multi-lineage creation, person/alias/event persistence across reload, and delete', async ({
    page,
  }) => {
    const email = uniqueEmail('e2e-lineage');
    await registerUserViaUi(page, { email, password: DEFAULT_E2E_PASSWORD });

    // 1. Verify pre-seeded demo family project exists on /projects
    await page.goto('/projects');
    const demoCard = page.locator(
      'article[data-family-name="眉山苏氏族谱（范例）"]',
    );
    await expect(demoCard).toBeVisible({ timeout: 15_000 });
    const demoProjectId = await demoCard.getAttribute('data-family-id');
    expect(demoProjectId).toBeTruthy();

    // Enter demo lineage workspace directly
    await page.goto(`/projects/${demoProjectId}/lineage`);
    await expect(page.getByText('总谱系与支系')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('眉山苏氏总谱系')).toBeVisible();
    await expect(
      page.locator('[role="group"][aria-label*="苏序"]'),
    ).toBeVisible({ timeout: 15_000 });

    // 2. Create a flat folder in LineageTreePanel
    const createFolderRes = page.waitForResponse(
      (res) =>
        res.request().method() === 'POST' &&
        /\/api\/v1\/projects\/[^/]+\/folders$/.test(res.url()),
    );
    await page.getByRole('button', { name: '新建分组', exact: true }).click();
    expect((await createFolderRes).status()).toBe(201);
    await expect(page.getByText('新建谱系分组').first()).toBeVisible();

    // 3. Create a second lineage with a progenitor person
    await page.getByRole('button', { name: '新建谱系', exact: true }).click();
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

    await expect(
      page.locator('[role="group"][aria-label*="陈分祖"]'),
    ).toBeVisible({ timeout: 15_000 });

    // Reload and confirm both folder & second lineage remain persisted
    await page.reload();
    await expect(page.getByText('新建谱系分组').first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText('德安分房世系').first()).toBeVisible();

    // 4. Delete pre-seeded folder and confirm contained lineage remains unbound at root
    const folderRow = page.locator('li', { hasText: '总谱系与支系' }).first();
    await folderRow.hover();
    await folderRow.locator('button[title="更多操作"]').click();
    const deleteFolderRes = page.waitForResponse(
      (res) =>
        res.request().method() === 'DELETE' &&
        /\/api\/v1\/projects\/[^/]+\/folders\/[^/]+$/.test(res.url()),
    );
    await page.getByRole('button', { name: '删除', exact: true }).click();
    expect((await deleteFolderRes).status()).toBe(200);

    await expect(page.getByText('总谱系与支系')).toHaveCount(0);
    await expect(page.getByText('眉山苏氏总谱系').first()).toBeVisible();

    // 5. Switch back to 眉山苏氏总谱系, switch to vertical view, select 苏序, add child + alias + event
    await page.getByText('眉山苏氏总谱系').first().click();
    await page.getByTestId('lineage-view-menu-button').click();
    await page.getByRole('menuitemradio', { name: '竖向' }).click();
    const suXuNode = page.locator('[role="group"][aria-label*="苏序"]');
    await expect(suXuNode).toBeVisible({ timeout: 15_000 });
    await suXuNode.click();

    const drawer = page.getByRole('complementary', { name: '人物详情抽屉' });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByText('仲先')).toBeVisible();

    // Add child via canvas PersonNode quick-add menu (atomic POST /relatives)
    await suXuNode.getByRole('button', { name: '为苏序加入亲属' }).click();
    await page.getByRole('menuitem', { name: '加入儿子' }).click();
    await page.getByTestId('zh-first-name').fill('季常');
    const createChildRes = page.waitForResponse(
      (res) =>
        res.request().method() === 'POST' &&
        /\/api\/v1\/projects\/[^/]+\/relatives$/.test(res.url()),
    );
    await page.getByRole('button', { name: '保存', exact: true }).click();
    expect((await createChildRes).status()).toBe(201);
    await expect(
      page.locator('[role="group"][aria-label*="苏季常"]'),
    ).toBeVisible({ timeout: 15_000 });

    // Add alias to 苏序 via attributes section (PUT /persons/:personId/aggregate)
    await suXuNode.click();
    await drawer
      .getByTestId('section-card-attributes')
      .getByRole('button', { name: '新增属性' })
      .click();
    const attrDialog = page.getByRole('dialog');
    await attrDialog.getByRole('combobox', { name: '类型' }).click();
    await page.getByRole('option', { name: '别名', exact: true }).click();
    await attrDialog.getByLabel('名字', { exact: true }).fill('义门公');
    const createNameRes = page.waitForResponse(
      (res) =>
        res.request().method() === 'PUT' &&
        /\/api\/v1\/projects\/[^/]+\/persons\/[^/]+\/aggregate$/.test(res.url()),
    );
    await attrDialog.getByRole('button', { name: '保存', exact: true }).click();
    expect((await createNameRes).status()).toBe(200);
    await expect(drawer.getByText('义门公')).toBeVisible();

    // Add fact event to 苏序 via facts section (PUT /persons/:personId/aggregate)
    await drawer
      .getByTestId('section-card-facts')
      .getByRole('button', { name: '新增事实' })
      .click();
    const eventDialog = page.getByRole('dialog');
    await eventDialog.getByRole('combobox', { name: '类型' }).click();
    await page.getByRole('option', { name: '求学', exact: true }).click();
    await eventDialog.getByLabel('备注', { exact: true }).fill('立义门家法三十三条');
    const createEventRes = page.waitForResponse(
      (res) =>
        res.request().method() === 'PUT' &&
        /\/api\/v1\/projects\/[^/]+\/persons\/[^/]+\/aggregate$/.test(res.url()),
    );
    await eventDialog.getByRole('button', { name: '保存', exact: true }).click();
    expect((await createEventRes).status()).toBe(200);
    await expect(drawer.getByText('立义门家法三十三条')).toBeVisible();

    // 6. Reload and verify all genealogy mutations persist in PostgreSQL
    await page.reload();
    await page.getByText('眉山苏氏总谱系').first().click();
    await expect(
      page.locator('[role="group"][aria-label*="苏季常"]'),
    ).toBeVisible({ timeout: 15_000 });
    await page.locator('[role="group"][aria-label*="苏序"]').click();
    await expect(drawer.getByText('义门公')).toBeVisible({ timeout: 15_000 });
    await expect(drawer.getByText('立义门家法三十三条')).toBeVisible();

    // 7. Delete the demo project cleanly and verify absence after reload
    await page.goto('/projects');
    await expect(demoCard).toBeVisible({ timeout: 15_000 });
    await demoCard.getByRole('button', { name: '删除家族' }).click();
    await page.getByRole('button', { name: '删除', exact: true }).click();
    await expect(demoCard).toHaveCount(0, { timeout: 15_000 });
    await page.reload();
    await expect(demoCard).toHaveCount(0, { timeout: 15_000 });
  });
});
