import { test, expect } from '@playwright/test';

test.describe('Try-On Flow', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.getByText('Login', { exact: true }).click();
    await page.getByPlaceholder('Email').fill('test@test.com');
    await page.getByPlaceholder('Password').fill('password123');
    await page.getByRole('button', { name: 'Login' }).click();
    await expect(page.getByText('test@test.com')).toBeVisible({ timeout: 5000 });
  });

  test('opens VirtualTryOn modal from product card', async ({ page }) => {
    await page.goto('/collection');
    await page.getByRole('button', { name: 'Try It On' }).first().click();
    await expect(page.getByText('Upload Photos')).toBeVisible();
  });

  test('opens VirtualTryOn modal from product detail page', async ({ page }) => {
    await page.goto('/collection');
    await page.getByRole('link').first().click();
    await expect(page.getByText('Try It On')).toBeVisible();
    await page.getByRole('button', { name: 'Try It On' }).click();
    await expect(page.getByText('Upload Photos')).toBeVisible();
  });

  test('shows screen 1 with upload zones', async ({ page }) => {
    await page.goto('/collection');
    await page.getByRole('button', { name: 'Try It On' }).first().click();
    await expect(page.getByText('Face Photo')).toBeVisible();
    await expect(page.getByText('Full Body Photo')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled();
  });

  test('uploads photos and continues to screen 2', async ({ page }) => {
    await page.goto('/collection');
    await page.getByRole('button', { name: 'Try It On' }).first().click();

    // Create test images
    const faceBuffer = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    const bodyBuffer = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

    await page.setInputFiles('#face-input', { name: 'face.jpg', mimeType: 'image/jpeg', buffer: faceBuffer });
    await page.setInputFiles('#body-input', { name: 'body.jpg', mimeType: 'image/jpeg', buffer: bodyBuffer });

    // Wait for analysis or timeout
    await page.waitForTimeout(3000);
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByText('Your Details')).toBeVisible();
  });

  test('fills measurements and continues to screen 3', async ({ page }) => {
    await page.goto('/collection');
    await page.getByRole('button', { name: 'Try It On' }).first().click();

    const faceBuffer = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    const bodyBuffer = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

    await page.setInputFiles('#face-input', { name: 'face.jpg', mimeType: 'image/jpeg', buffer: faceBuffer });
    await page.setInputFiles('#body-input', { name: 'body.jpg', mimeType: 'image/jpeg', buffer: bodyBuffer });
    await page.waitForTimeout(3000);
    await page.getByRole('button', { name: 'Continue' }).click();

    // Fill height
    await page.getByPlaceholder('175').fill('175');
    // Select size
    await page.getByRole('button', { name: 'M' }).nth(3).click();
    await page.getByRole('button', { name: 'Continue' }).last().click();
    await expect(page.getByText('Confirm')).toBeVisible();
  });

  test('screen 3 shows product info and generate button', async ({ page }) => {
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

    await expect(page.getByText('Confirm')).toBeVisible();
    await expect(page.getByText('Generate Look')).toBeVisible();
    await expect(page.getByText('Comfort')).toBeVisible();
  });

  test('screen 4 shows after clicking Generate Look', async ({ page }) => {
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

    await expect(page.getByText('Your Look')).toBeVisible();
    await expect(page.getByText('Uploading your photos...')).toBeVisible();
  });

  test('screen 5 shows View Checkout button when image is ready', async ({ page }) => {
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

    // Wait for image to appear (mocked response should be immediate)
    await page.waitForTimeout(5000);
    // View Checkout button should appear once image is ready
    const viewCheckout = page.getByRole('button', { name: 'View Checkout' });
    await expect(viewCheckout).toBeVisible({ timeout: 15000 });
  });
});
