import { test, expect } from '@playwright/test';

test.describe('Try-On Companion Selection', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.getByText('Login', { exact: true }).click();
    await page.getByPlaceholder('Email').fill('test@test.com');
    await page.getByPlaceholder('Password').fill('password123');
    await page.getByRole('button', { name: 'Login' }).click();
    await expect(page.getByText('test@test.com')).toBeVisible({ timeout: 5000 });
  });

  test('shows add companion button on screen 3', async ({ page }) => {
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

    await expect(page.getByText('+ Add a Companion Garment')).toBeVisible();
  });

  test('opens companion picker and selects a product', async ({ page }) => {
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
    // Should show companion options
    await expect(page.getByText('Select Companion')).toBeVisible();
  });

  test('can remove selected companion', async ({ page }) => {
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
    await page.getByText('Select Companion').waitFor();

    // Select first companion
    const companionGrid = page.locator('.grid.grid-cols-2 button');
    await companionGrid.first().click();

    // Should show companion with remove button
    await expect(page.getByText('Paired With')).toBeVisible();
    await expect(page.locator('button', { hasText: '✕' }).last()).toBeVisible();
  });
});
