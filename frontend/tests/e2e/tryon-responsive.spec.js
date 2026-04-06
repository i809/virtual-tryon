import { test, expect } from '@playwright/test';

test.describe('Try-On Responsive Design', () => {
  test('modal is full-width on mobile (375px)', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/collection');
    await page.getByRole('button', { name: 'Try It On' }).first().click();
    await expect(page.getByText('Upload Photos')).toBeVisible();
    const modal = page.locator('.fixed.inset-0 > div');
    const box = await modal.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(370);
  });

  test('modal is centered on tablet (768px)', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/collection');
    await page.getByRole('button', { name: 'Try It On' }).first().click();
    await expect(page.getByText('Upload Photos')).toBeVisible();
    const modal = page.locator('.sm\\:max-w-2xl');
    const box = await modal.boundingBox();
    expect(box.width).toBeLessThan(768);
  });

  test('modal is max-w-2xl on desktop (1280px)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/collection');
    await page.getByRole('button', { name: 'Try It On' }).first().click();
    await expect(page.getByText('Upload Photos')).toBeVisible();
    const modal = page.locator('.sm\\:max-w-2xl');
    const box = await modal.boundingBox();
    expect(box.width).toBeLessThanOrEqual(768);
  });

  test('companion grid is 2 columns on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/collection');
    await page.getByRole('button', { name: 'Try It On' }).first().click();

    const faceBuffer = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    const bodyBuffer = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

    await page.setInputFiles('#face-input', { name: 'face.jpg', mimeType: 'image/jpeg', buffer: faceBuffer });
    await page.setInputFiles('#body-input', { name: 'body.jpg', mimeType: 'image/jpeg', buffer: bodyBuffer });
    await page.waitForTimeout(3000);
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByPlaceholder('175').fill('175');
    await page.getByRole('button', { name: 'M' }).nth(3).click();
    await page.getByRole('button', { name: 'Continue' }).last().click();

    await page.getByText('+ Add a Companion Garment').click();
    const grid = page.locator('.grid.grid-cols-2');
    await expect(grid).toBeVisible();
  });
});
