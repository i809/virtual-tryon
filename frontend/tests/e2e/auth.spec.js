import { test, expect } from '@playwright/test';

test.describe('Authentication Flow', () => {
  test('shows login button when logged out', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Login', { exact: true })).toBeVisible();
  });

  test('opens auth modal when clicking login', async ({ page }) => {
    await page.goto('/');
    await page.getByText('Login', { exact: true }).click();
    await expect(page.getByText('Welcome Back')).toBeVisible();
    await expect(page.getByPlaceholder('Email')).toBeVisible();
    await expect(page.getByPlaceholder('Password')).toBeVisible();
  });

  test('switches between login and register tabs', async ({ page }) => {
    await page.goto('/');
    await page.getByText('Login', { exact: true }).click();
    await expect(page.getByText('Welcome Back')).toBeVisible();
    await page.getByText('Register').click();
    await expect(page.getByText('Create Account')).toBeVisible();
    await expect(page.getByPlaceholder('Name')).toBeVisible();
  });

  test('closes auth modal with X button', async ({ page }) => {
    await page.goto('/');
    await page.getByText('Login', { exact: true }).click();
    await expect(page.getByText('Welcome Back')).toBeVisible();
    await page.getByRole('button', { name: /\u00d7/ }).first().click();
    await expect(page.getByText('Welcome Back')).not.toBeVisible();
  });

  test('shows email in navbar after login', async ({ page }) => {
    await page.goto('/');
    await page.getByText('Login', { exact: true }).click();
    await page.getByPlaceholder('Email').fill('test@test.com');
    await page.getByPlaceholder('Password').fill('password123');
    await page.getByRole('button', { name: 'Login' }).click();
    await expect(page.getByText('test@test.com')).toBeVisible({ timeout: 5000 });
  });

  test('persists session after page refresh', async ({ page }) => {
    await page.goto('/');
    await page.getByText('Login', { exact: true }).click();
    await page.getByPlaceholder('Email').fill('test@test.com');
    await page.getByPlaceholder('Password').fill('password123');
    await page.getByRole('button', { name: 'Login' }).click();
    await expect(page.getByText('test@test.com')).toBeVisible({ timeout: 5000 });
    await page.reload();
    await expect(page.getByText('test@test.com')).toBeVisible();
  });

  test('logs out successfully', async ({ page }) => {
    await page.goto('/');
    await page.getByText('Login', { exact: true }).click();
    await page.getByPlaceholder('Email').fill('test@test.com');
    await page.getByPlaceholder('Password').fill('password123');
    await page.getByRole('button', { name: 'Login' }).click();
    await expect(page.getByText('test@test.com')).toBeVisible({ timeout: 5000 });
    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page.getByText('Login', { exact: true })).toBeVisible();
  });

  test('redirects from protected route when not logged in', async ({ page }) => {
    await page.goto('/my-tryons');
    await expect(page).toHaveURL('/');
  });
});
