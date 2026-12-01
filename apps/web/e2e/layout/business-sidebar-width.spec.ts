import { expect, test } from '@playwright/test';
import {
  DEFAULT_E2E_PASSWORD,
  ensureLiveProxyHealthy,
  registerUserViaUi,
  uniqueEmail,
} from '../auth/helpers';

test.describe('Business sidebar width persistence', () => {
  test.beforeEach(async ({ request }) => {
    await ensureLiveProxyHealthy(request);
  });

  test('键盘调宽后，真实刷新页面仍保留业务侧栏宽度', async ({ page }) => {
    test.setTimeout(90_000);
    await registerUserViaUi(page, {
      email: uniqueEmail('e2e-sidebar-width'),
      password: DEFAULT_E2E_PASSWORD,
    });

    await page.goto('/projects');
    const demoCard = page.locator(
      'article[data-family-name="眉山苏氏族谱（范例）"]',
    );
    await expect(demoCard).toBeVisible({ timeout: 15_000 });
    const projectId = await demoCard.getAttribute('data-family-id');
    expect(projectId).toBeTruthy();

    await page.goto(`/projects/${projectId}/lineage`);
    const separator = page.getByTestId('nc-business-sidebar-separator');
    await expect(separator).toBeVisible({ timeout: 15_000 });
    await expect(separator).toHaveAttribute('aria-valuenow', '252');

    await separator.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(separator).toHaveAttribute('aria-valuenow', '236');

    await page.reload();
    const separatorAfterReload = page.getByTestId(
      'nc-business-sidebar-separator',
    );
    await expect(separatorAfterReload).toBeVisible({ timeout: 15_000 });
    await expect(separatorAfterReload).toHaveAttribute('aria-valuenow', '236');
  });
});
