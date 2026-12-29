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
    await expect(page.getByTestId('nc-sidebar-userinfo')).toBeVisible({
      timeout: 15_000,
    });
  });
});
