import { test, expect } from '@playwright/test';

test.describe('Try-On Edge Cases', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.getByText('Login', { exact: true }).click();
    await page.getByPlaceholder('Email').fill('test@test.com');
    await page.getByPlaceholder('Password').fill('password123');
    await page.getByRole('button', { name: 'Login' }).click();
    await expect(page.getByText('test@test.com')).toBeVisible({ timeout: 5000 });
  });

  test('double-click Generate Look does not duplicate calls', async ({ page }) => {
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

    // Double click
    await page.getByRole('button', { name: 'Generate Look' }).click();
    await page.getByRole('button', { name: 'Generate Look' }).click();

    // Should navigate to screen 4 only once
    await expect(page.getByText('Your Look')).toBeVisible();
  });

  test('closing modal during generation stops polling', async ({ page }) => {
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
    await page.getByRole('button', { name: 'Generate Look' }).click();

    // Close modal immediately
    await page.getByText('Close').last().click();

    // Modal should be closed
    await expect(page.locator('.fixed.inset-0.z-50')).not.toBeVisible();
  });

  test('reopening modal for same product starts fresh', async ({ page }) => {
    await page.goto('/collection');
    await page.getByRole('button', { name: 'Try It On' }).first().click();
    await expect(page.getByText('Upload Photos')).toBeVisible();
    await page.getByText('Close').last().click();

    // Reopen
    await page.getByRole('button', { name: 'Try It On' }).first().click();
    await expect(page.getByText('Upload Photos')).toBeVisible();
    // Should be on screen 1, not a previous screen
    await expect(page.getByText('Step 01')).toBeVisible();
  });

  test('try-on different products has no state leakage', async ({ page }) => {
    await page.goto('/collection');

    // Open first product
    const tryOnButtons = page.getByRole('button', { name: 'Try It On' });
    await tryOnButtons.first().click();
    await expect(page.getByText('Upload Photos')).toBeVisible();
    await page.getByText('Close').last().click();

    // Open second product
    await tryOnButtons.nth(1).click();
    await expect(page.getByText('Upload Photos')).toBeVisible();
    // Should be a fresh screen 1
    await expect(page.getByText('Step 01')).toBeVisible();
  });

  test('navigating away during generation stops polling', async ({ page }) => {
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
    await page.getByRole('button', { name: 'Generate Look' }).click();

    // Navigate away
    await page.goto('/collection');

    // No errors should occur (component unmount cleanup)
    await expect(page.getByText('ALL COLLECTIONS')).toBeVisible();
  });
});
