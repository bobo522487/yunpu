import { expect, test } from '@playwright/test';
import { ensureLiveProxyHealthy } from '../auth/helpers';
import { createIsolatedTenantViaApi } from '../fixtures/workspace-fixture';

test.describe('E2E Infrastructure & Isolated Tenant Fixture Smoke', () => {
  test.beforeEach(async ({ request }) => {
    await ensureLiveProxyHealthy(request);
  });

  test('provisions an isolated tenant via API and renders the authenticated family workspace', async ({
    page,
  }) => {
    const tenant = await createIsolatedTenantViaApi(page, {
      emailPrefix: 'e2e-smoke',
    });

    await page.goto(`/projects/${tenant.demoProjectId}`);
    await expect(page).toHaveURL(new RegExp(`/projects/${tenant.demoProjectId}`));
    await expect(
      page.getByRole('navigation', { name: '业务工作台导航' }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: '用户菜单' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      page.getByTestId('nc-family-switcher-trigger'),
    ).toContainText('眉山苏氏族谱（范例）', { timeout: 15_000 });
  });
});
