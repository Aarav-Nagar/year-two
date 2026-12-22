import { test, expect } from '@playwright/test';

const open = async (page) => {
  await page.goto('/');
  await expect(page.locator('html[data-ready]')).toHaveCount(1);
};
const dean = (page) => page.getByRole('slider', { name: /Dean’s Scholarship/ });

test('opens on the worked example, without any outside request', async ({ page }) => {
  const outside = [];
  const errors = [];
  page.on('request', (r) => { if (!r.url().startsWith('http://127.0.0.1') && !r.url().startsWith('data:')) outside.push(r.url()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);
  await expect(page.locator('#answer')).toHaveText('Quillon University is $5,492 cheaper over four years.');
  await expect(page.locator('#answer-if')).toHaveText('If you lose the Dean’s Scholarship before year three, Brackenford State is cheaper.');
  await expect(page.locator('#answer-year-one')).toContainText('Brackenford State looks $2,500 cheaper');
  await expect(page.locator('#invented')).toContainText('invented');
  await expect(page.locator('#share-note')).toContainText('1,088 scenarios');
  expect(outside).toEqual([]);
  expect(errors).toEqual([]);
});

test('the keyboard pulls an award and puts it back', async ({ page }) => {
  await open(page);
  await dean(page).scrollIntoViewIfNeeded();
  await dean(page).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(dean(page)).toHaveAttribute('aria-valuenow', '3');
  await expect(page.locator('#answer')).toContainText('Quillon University is $492 cheaper');
  await page.keyboard.press('ArrowLeft');
  await expect(dean(page)).toHaveAttribute('aria-valuetext', 'kept for 2 years, gone from year three');
  await expect(page.locator('#answer')).toHaveText(
    'With the Dean’s Scholarship gone from year three, Brackenford State is $4,508 cheaper over four years.');
  await expect(dean(page)).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.locator('#answer')).toHaveText('Quillon University is $5,492 cheaper over four years.');
  await page.keyboard.press('Home');
  await expect(dean(page)).toHaveAttribute('aria-valuenow', '1');
});

test('tapping a year, sweeping and pulling a slab up all work with the mouse', async ({ page }) => {
  await open(page);
  const slab = (year) => page.locator(`.slab[data-award="q-dean"][data-year="${year}"]`);
  const middle = async (locator) => {
    const b = await locator.boundingBox();
    return [b.x + b.width / 2, b.y + b.height / 2];
  };
  await slab(3).scrollIntoViewIfNeeded();
  await slab(3).click();
  await expect(dean(page)).toHaveAttribute('aria-valuenow', '2');
  await slab(3).click();
  await expect(dean(page)).toHaveAttribute('aria-valuenow', '3');

  const [x2, y2] = await middle(slab(2));
  const [x4] = await middle(slab(4));
  await page.mouse.move(x4, y2);
  await page.mouse.down();
  await page.mouse.move(x2, y2, { steps: 8 });
  await page.mouse.up();
  await expect(dean(page)).toHaveAttribute('aria-valuenow', '2');
  await page.getByRole('button', { name: 'Put every award back' }).click();

  await slab(4).scrollIntoViewIfNeeded();
  const [x, y] = await middle(slab(4));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 60, { steps: 6 });
  await page.mouse.up();
  await expect(dean(page)).toHaveAttribute('aria-valuenow', '3');
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('a tap pulls a year and a sideways swipe moves the cut', async ({ page }) => {
    await open(page);
    const slab = (year) => page.locator(`.slab[data-award="q-dean"][data-year="${year}"]`);
    await slab(3).scrollIntoViewIfNeeded();
    await slab(3).tap();
    await expect(dean(page)).toHaveAttribute('aria-valuenow', '2');
    // Once the headline has scrolled away, the answer is repeated at the bottom.
    await slab(3).evaluate((node) => node.scrollIntoView({ block: 'center' }));
    await expect(page.locator('#dock')).toHaveText('Brackenford State is $4,508 cheaper over four years.');
    await expect(page.locator('#dock')).toBeInViewport();

    await dean(page).scrollIntoViewIfNeeded();
    const box = await dean(page).boundingBox();
    const y = box.y + box.height / 2;
    const touch = await page.context().newCDPSession(page);
    const send = (type, x) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: x == null ? [] : [{ x, y }] });
    await send('touchStart', box.x + box.width * 0.4);
    for (const share of [0.55, 0.7, 0.9]) await send('touchMove', box.x + box.width * share);
    await send('touchEnd');
    await expect(dean(page)).toHaveAttribute('aria-valuenow', '4');
  });
});

test('a shaky tap is a tap, the handle alone does nothing, and combined flips show', async ({ page }) => {
  await open(page);
  const slab = page.locator('.slab[data-award="q-dean"][data-year="3"]');
  await slab.scrollIntoViewIfNeeded();
  const box = await slab.boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 8, y - 7, { steps: 3 });
  await page.mouse.up();
  await expect(dean(page)).toHaveAttribute('aria-valuenow', '2');

  await dean(page).scrollIntoViewIfNeeded();
  await dean(page).locator('.handle').click();
  await expect(dean(page)).toHaveAttribute('aria-valuenow', '2');

  const combined = page.locator('#flip-list li').filter({ hasText: 'A smaller loss is enough' });
  await expect(combined).toContainText('3.26% a year, not 3%');
  await combined.getByRole('button').click();
  await expect(page.locator('#rate-out')).toHaveText('3.5%');
  await expect(dean(page)).toHaveAttribute('aria-valuenow', '3');
  await expect(page.locator('#answer')).toContainText('Brackenford State is');
});

test('nothing overflows at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await open(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
