import { test, expect } from '@playwright/test';

test('dataset selector is hidden when only one dataset is configured', async ({ page }) => {
 await page.goto('/');
 await page.waitForSelector('[data-testid="expected-days"]');
 // With a single dataset, the dataset selector should not render
 await expect(page.locator('[data-testid="dataset-select"]')).toHaveCount(0);
});

test('switching window updates GlobalStats expected days', async ({ page }) => {
  await page.goto('/');
  await page.waitForSelector('[data-testid="expected-days"]');
  const before = await page.textContent('[data-testid="expected-days"]');

  await page.selectOption('[data-testid="window-select"]', '1w');
  await page.waitForFunction(
    (prev) =>
      document.querySelector('[data-testid="expected-days"]')?.textContent !==
      prev,
    before,
  );
  expect(await page.textContent('[data-testid="expected-days"]')).not.toBe(
    before,
  );
});

test('tabs are reachable and the Compare tab renders', async ({ page }) => {
  await page.goto('/');
  await page.waitForSelector('[data-testid="tab-overview"]');
  await page.click('[data-testid="tab-compare"]');
  await expect(page.locator('[data-testid="plot-l"]')).toBeVisible();
});
