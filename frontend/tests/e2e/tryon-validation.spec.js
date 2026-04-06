import { test, expect } from '@playwright/test';

test.describe('Try-On Validation', () => {
  test('rejects non-image file type', async ({ page }) => {
    await page.goto('/collection');
    await page.getByRole('button', { name: 'Try It On' }).first().click();

    await page.setInputFiles('#face-input', { name: 'test.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
    await expect(page.getByText('Please upload JPEG, PNG or WebP')).toBeVisible({ timeout: 5000 });
  });

  test('Continue button disabled without both photos', async ({ page }) => {
    await page.goto('/collection');
    await page.getByRole('button', { name: 'Try It On' }).first().click();

    const faceBuffer = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    await page.setInputFiles('#face-input', { name: 'face.jpg', mimeType: 'image/jpeg', buffer: faceBuffer });

    await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled();
  });

  test('Continue button disabled on screen 2 without height', async ({ page }) => {
    await page.goto('/collection');
    await page.getByRole('button', { name: 'Try It On' }).first().click();

    const faceBuffer = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    const bodyBuffer = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

    await page.setInputFiles('#face-input', { name: 'face.jpg', mimeType: 'image/jpeg', buffer: faceBuffer });
    await page.setInputFiles('#body-input', { name: 'body.jpg', mimeType: 'image/jpeg', buffer: bodyBuffer });
    await page.waitForTimeout(3000);
    await page.getByRole('button', { name: 'Continue' }).click();

    // Don't fill height, just click Continue
    await page.getByRole('button', { name: 'Continue' }).last().click();
    // Should stay on screen 2
    await expect(page.getByText('Your Details')).toBeVisible();
  });

  test('can clear uploaded photo', async ({ page }) => {
    await page.goto('/collection');
    await page.getByRole('button', { name: 'Try It On' }).first().click();

    const faceBuffer = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    await page.setInputFiles('#face-input', { name: 'face.jpg', mimeType: 'image/jpeg', buffer: faceBuffer });

    // Click the X button to clear
    await page.locator('#face-input').locator('..').locator('button').click();
    await expect(page.getByText('Face Photo')).toBeVisible();
  });
});
