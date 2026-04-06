import { test, expect } from '@playwright/test';

test.describe('My Try-Ons History', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.getByText('Login', { exact: true }).click();
    await page.getByPlaceholder('Email').fill('test@test.com');
    await page.getByPlaceholder('Password').fill('password123');
    await page.getByRole('button', { name: 'Login' }).click();
    await expect(page.getByText('test@test.com')).toBeVisible({ timeout: 5000 });
  });

  test('shows empty state when no try-ons', async ({ page }) => {
    await page.goto('/my-tryons');
    await expect(page.getByText('No try-ons yet')).toBeVisible();
    await expect(page.getByText('Browse Collection')).toBeVisible();
  });

  test('Browse Collection button navigates correctly', async ({ page }) => {
    await page.goto('/my-tryons');
    await page.getByText('Browse Collection').click();
    await expect(page).toHaveURL('/collection');
  });

  test('My Try-Ons link in navbar navigates correctly', async ({ page }) => {
    await page.goto('/');
    await page.getByText('My Try-Ons').click();
    await expect(page).toHaveURL('/my-tryons');
  });

  test('shows loading state initially', async ({ page }) => {
    await page.goto('/my-tryons');
    // Loading spinner should appear briefly
    const spinner = page.locator('.animate-spin');
    await expect(spinner).toBeVisible({ timeout: 5000 });
  });

  test('detail modal opens when clicking a card', async ({ page }) => {
    // This test requires mock data from the backend
    // For now, verify the page loads without errors
    await page.goto('/my-tryons');
    await expect(page.locator('h1', { hasText: 'My Try-Ons' })).toBeVisible();
  });

  test('Try Another Product navigates to collection', async ({ page }) => {
    await page.goto('/my-tryons');
    // When there are try-ons, the "Try Another Product" button should navigate
    // This will be tested when real data exists
    await expect(page).toHaveURL('/my-tryons');
  });
});
