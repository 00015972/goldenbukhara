import { expect, test, type Page } from '@playwright/test';
import { E2E_ADMIN } from './prepare-values.ts';

/** A date `days` ahead in New Zealand, as YYYY-MM-DD. */
function nzDate(days: number): string {
	return new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Auckland' }).format(new Date(Date.now() + days * 86_400_000));
}

async function requestOrder(page: Page): Promise<string> {
	await page.goto('/');
	await page.getByRole('link', { name: 'Build your own order' }).first().click();
	await expect(page).toHaveURL(/\/order$/);
	await page.evaluate(() => localStorage.clear());
	await page.reload();

	const more = page.getByRole('button', { name: 'One more Beef Samsa' }).first();
	await more.click();
	await more.click();
	const addFor5 = page.getByRole('button', { name: /^Add for 5/ });
	// The innermost block holding both the package's heading and its buttons is that package's row.
	const plovFeast = page.locator('div', { has: page.getByRole('heading', { name: 'Bukharian Plov Feast', exact: true }) }).filter({ has: addFor5 }).last();
	await plovFeast.getByRole('button', { name: /^Add for 5/ }).click();
	await expect(page.locator('#sum-total')).toHaveText('NZ$109');

	await page.locator('#o-name').fill('Aziza Karimova');
	await page.locator('#o-phone').fill('021 123 4567');
	await page.locator('#o-email').fill('aziza@example.com');
	await page.getByRole('button', { name: 'Collection', exact: true }).click();
	await page.locator('#o-date').fill(nzDate(3));
	await page.locator('#o-time').fill('12:30');
	// Turnstile's test key passes after a moment; a person would see the widget tick first.
	await expect.poll(() => page.locator('input[name="cf-turnstile-response"]').inputValue(), { timeout: 15_000 }).not.toBe('');
	await page.getByRole('button', { name: 'Request order' }).click();

	await expect(page.getByRole('heading', { level: 1 })).toContainText('Thank you');
	const number = (await page.locator('strong', { hasText: /^GB-\d{4}$/ }).textContent())!.trim();
	expect(number).toMatch(/^GB-\d{4}$/);
	return number;
}

async function confirmInAdmin(page: Page, number: string) {
	await page.goto('/admin/login');
	await page.locator('#email').fill(E2E_ADMIN.email);
	await page.locator('#password').fill(E2E_ADMIN.password);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page).toHaveURL(/\/admin\/orders$/);

	await page.getByRole('link', { name: number }).click();
	await page.getByRole('button', { name: 'Confirmed', exact: true }).click();
	await expect(page).toHaveURL(new RegExp(`/admin/orders/${number}\\?saved=status$`));
	await expect(page.locator('.gba-status').first()).toHaveText('Confirmed');
}

test('a customer requests an order and the owner confirms it', async ({ page }) => {
	const number = await requestOrder(page);
	await confirmInAdmin(page, number);
});

test.describe('on a phone', () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test('the same flow works and shows the bottom summary bar', async ({ page }) => {
		await page.goto('/order');
		await page.getByRole('button', { name: 'One more Beef Samsa' }).first().click();
		await expect(page.locator('.gbo-bar')).toBeVisible();
		await expect(page.locator('.gbo-bar')).toContainText('Subtotal');
		const number = await requestOrder(page);
		await confirmInAdmin(page, number);
	});
});
