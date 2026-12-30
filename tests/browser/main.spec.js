// The main path, the signature interaction, narrow screens, and the parts that use
// GradBuddy (always mocked here with recorded answers).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const fixture = (name) => readFileSync(new URL(`../fixtures/${name}.json`, import.meta.url), 'utf8');

const open = async (page, hash = '') => {
  await page.goto(`/${hash}`);
  await expect(page.locator('html[data-ready]')).toHaveCount(1);
};

test('one renewal dollar changes the winner while the actual offer stays put', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await open(page);
  const before = await page.locator('#answer').textContent();
  const verdict = page.locator('#renewal-result');
  await expect(verdict).toContainText('Quillon University costs $1.19 less');
  await page.locator('[data-amount="3169"]').click();
  await expect(verdict).toContainText('Brackenford State costs $1.81 less');
  await expect(page.locator('#answer')).toHaveText(before);
  await expect(page.locator('#renewal-choices [aria-pressed=true]')).toHaveText('$3,169');
  await page.locator('[data-amount="5000"]').click();
  await expect(verdict).toContainText('$98,650.37');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
const dean = (page) => page.getByRole('slider', { name: /Dean’s Scholarship/ });
const slab = (page, year) => page.locator(`.slab[data-award="q-dean"][data-year="${year}"]`);
const middle = async (locator) => {
  await locator.scrollIntoViewIfNeeded();
  const b = await locator.boundingBox();
  return [b.x + b.width / 2, b.y + b.height / 2];
};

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
  expect(outside).toEqual([]);
  expect(errors).toEqual([]);
});

test('at 1440 by 900 a conditional award’s slider shows for both offers', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await expect(dean(page)).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('slider', { name: /Access Grant/ })).toBeInViewport({ ratio: 1 });
});

test('the keyboard pulls an award and puts it back', async ({ page }) => {
  await open(page);
  await dean(page).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(dean(page)).toHaveAttribute('aria-valuenow', '3');
  await expect(page.locator('#answer')).toContainText('Quillon University is $492 cheaper');
  await expect(page.locator('.plate').first().locator('.slab.rest').nth(2)).toHaveText('$23k');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.plate').first().locator('.slab.rest').nth(2)).toHaveText('$28k');
  await expect(dean(page)).toHaveAttribute('aria-valuetext', 'kept for two years, gone from year three');
  await expect(page.locator('#answer')).toHaveText(
    'With the Dean’s Scholarship gone from year three, Brackenford State is $4,508 cheaper over four years.');
  await expect(dean(page)).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.locator('#answer')).toHaveText('Quillon University is $5,492 cheaper over four years.');
  await page.keyboard.press('Home');
  await expect(dean(page)).toHaveAttribute('aria-valuenow', '1');
});

test('tapping, sweeping and lifting a block work with the mouse, and a shaky tap is a tap', async ({ page }) => {
  await open(page);
  await slab(page, 3).click();
  await expect(dean(page)).toHaveAttribute('aria-valuenow', '2');
  await slab(page, 3).click();
  await expect(dean(page)).toHaveAttribute('aria-valuenow', '3');

  const [x4] = await middle(slab(page, 4));
  const [x2, y2] = await middle(slab(page, 2));
  await page.mouse.move(x4, y2);
  await page.mouse.down();
  await page.mouse.move(x2, y2, { steps: 8 });
  await page.mouse.up();
  await expect(dean(page)).toHaveAttribute('aria-valuenow', '2');
  await page.getByRole('button', { name: 'Put every award back' }).click();

  const [x, y] = await middle(slab(page, 4));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 60, { steps: 6 });
  await page.mouse.up();
  await expect(dean(page)).toHaveAttribute('aria-valuenow', '3');

  const [a, b] = await middle(slab(page, 3));
  await page.mouse.move(a, b);
  await page.mouse.down();
  await page.mouse.move(a + 8, b - 7, { steps: 3 });
  await page.mouse.up();
  await expect(dean(page)).toHaveAttribute('aria-valuenow', '2');
  await dean(page).locator('.handle').click();
  await expect(dean(page)).toHaveAttribute('aria-valuenow', '2');
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('a tap pulls a year and a sideways swipe moves the cut', async ({ page }) => {
    await open(page);
    await slab(page, 3).scrollIntoViewIfNeeded();
    await slab(page, 3).tap();
    await expect(dean(page)).toHaveAttribute('aria-valuenow', '2');
    // Once the headline has scrolled away, the answer is repeated at the bottom.
    await slab(page, 3).evaluate((node) => node.scrollIntoView({ block: 'center' }));
    await expect(page.locator('#dock')).toHaveText('Brackenford State is $4,508 cheaper over four years.');
    await expect(page.locator('#dock')).toBeInViewport();

    await dean(page).evaluate((node) => node.scrollIntoView({ block: 'center' }));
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

test('flips, the could-end switch and the combined change', async ({ page }) => {
  await open(page);
  await expect(page.locator('#share-note')).toContainText('272 scenarios');
  await page.getByLabel('Vary every renewing award instead').check();
  await expect(page.locator('#share-note')).toContainText('1,088 scenarios');
  await expect(page.locator('#shares')).toContainText('975 of 1,088');

  const combined = page.locator('#flip-list li').filter({ hasText: 'A smaller loss is enough' });
  await expect(combined).toContainText('3.26% a year, not 3%');
  await combined.getByRole('button').click();
  await expect(page.locator('#rate-out')).toHaveText('3.5%');
  await expect(dean(page)).toHaveAttribute('aria-valuenow', '3');
  await expect(page.locator('#answer')).toContainText('Brackenford State is');
});

test('entering offers: edit, add, remove, undo, five years, share and reopen', async ({ page }) => {
  await open(page);
  const first = page.locator('.offer-form').first();
  await first.getByLabel('College name').fill('Test College');
  await first.getByLabel('Tuition and fees a year').fill('30000');
  await expect(page.locator('#answer')).toContainText('Test College is');
  await expect(page.locator('#invented')).toContainText('invented example offers');

  await page.getByRole('button', { name: 'Add another offer' }).click();
  await expect(page.locator('.plate')).toHaveCount(3);
  await expect(page.locator('#answer')).toContainText('Type in each offer’s prices');
  await page.getByRole('button', { name: 'Remove College 3' }).click();
  await expect(page.locator('.plate')).toHaveCount(2);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.plate')).toHaveCount(3);
  await page.getByRole('button', { name: 'Remove College 3' }).click();

  await page.getByLabel('5 years').check();
  await expect(page.locator('#answer')).toContainText('five years');
  await expect(page.locator('.plate').first().locator('.year-name')).toHaveCount(5);
  await expect(dean(page).locator('.segment').nth(4)).toHaveText('ends');

  await page.getByRole('button', { name: 'Make a share link' }).click();
  const link = await page.locator('#share-out').inputValue();
  expect(link).toContain('#o=');
  const other = await page.context().newPage();
  await other.goto(link);
  await expect(other.locator('#invented')).toContainText('shared link');
  await expect(other.locator('.plate h2').first()).toHaveText('Test College');
  await expect(other.locator('#answer')).toHaveText(await page.locator('#answer').textContent());

  await open(other, '#o=nonsense');
  await other.reload();
  await expect(other.locator('#invented')).toContainText('damaged');
});

test('four offers, work-study larger than the bill, and columns that never pass the price', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Add another offer' }).click();
  await page.getByRole('button', { name: 'Add another offer' }).click();
  await expect(page.locator('.plate')).toHaveCount(4);
  await expect(page.getByRole('button', { name: 'Add another offer' })).toHaveCount(0);
  const fourth = page.locator('.offer-form').nth(3);
  await fourth.getByLabel('Tuition and fees a year').fill('10000');
  await fourth.getByLabel('Dollars a year').fill('15000');
  await expect(page.locator('.plate').nth(3).locator('.limits')).toContainText('more than the price');
  // every column's blocks stay under its price label
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('.stack')].filter((stack) => {
    const total = [...stack.querySelectorAll('.slab:not([hidden])')].reduce((n, s) => n + parseFloat(s.style.height), 0);
    return total - parseFloat(stack.querySelector('.price').style.bottom) > 0.01;
  }).length)).toBe(0);
});

test('the questions print on one page', async ({ page }) => {
  await open(page);
  await expect(page.locator('#question-list')).toContainText('What exactly keeps the Dean’s Scholarship');
  const pages = async () => (await page.pdf({ format: 'Letter', preferCSSPageSize: true }))
    .toString('latin1').match(/\/Type\s*\/Page[^s]/g).length;
  expect(await pages()).toBe(1);

  // the longest list: four offers, each with several awards of every kind
  const offer = (name) => [name, 30000, 12000, 3000, [
    ['First Scholarship', 0, 4000, 1, 4, null, 'a 3.0 college GPA'], ['Second Scholarship', 0, 3000, 1, 4, null, 'full-time enrollment'],
    ['Third Grant', 0, 2000, 1, 4, null, ''], ['Fourth Grant', 0, 1000, 1, 4, null, 'a new aid form each year'],
    ['Fifth Award', 0, 1000, 1, 4, null, ''], ['Welcome Award', 0, 2000, 0, 4, null, ''],
    ['Work-study', 1, 2000, 1, 4, null, ''], ['Federal loan', 2, 5000, 1, 4, null, ''], ['Parent loan', 3, 5000, 1, 4, null, '']]];
  const link = { v: 1, r: 0.03, y: 4, o: ['North', 'South', 'East', 'West'].map((n) => offer(`${n} College`)) };
  await open(page, `#o=${Buffer.from(JSON.stringify(link)).toString('base64url')}`);
  await page.reload();
  await expect(page.locator('.plate')).toHaveCount(4);
  expect(await pages()).toBe(1);
});

async function mockGradBuddy(page, plan = 'plan.response') {
  const sent = [];
  await page.route('https://plan.gradbuddy.io/**', async (route) => {
    const url = route.request().url();
    const reply = (body) => route.fulfill({ body, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' } });
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type' } });
    if (url.includes('/majors')) return reply(fixture('majors'));
    if (url.includes('/colleges')) return reply(fixture('colleges-ga'));
    const body = route.request().postDataJSON();
    sent.push(body);
    return reply(fixture(body.person.tuition === undefined ? 'prefill.response' : plan));
  });
  return sent;
}
async function pick(page) {
  await page.getByLabel('Your home state').selectOption('GA');
  await page.getByLabel('Real college this offer is from').selectOption('139959');
  await page.locator('#gb-major').selectOption('52.03');
}

test('a loan plan for the pulled scenario is labelled as averaged, and sent once', async ({ page }) => {
  const sent = await mockGradBuddy(page);
  await open(page);
  await dean(page).focus();
  await page.keyboard.press('ArrowLeft');
  await pick(page);
  await page.getByRole('button', { name: 'Get a loan plan' }).click();
  const result = page.locator('#gb-result');
  await expect(result).toContainText('Borrow $49,325');
  await expect(result).toContainText('Averaged');
  await expect(result).toContainText('Dean’s Scholarship gone from year four');
  await expect(result.getByRole('link', { name: 'Open this plan on GradBuddy' })).toHaveAttribute('href', /^https:\/\/uat\.gradbuddy\.io\//);
  await page.getByRole('button', { name: 'Get a loan plan' }).click();
  await expect(result).toContainText('Borrow $49,325');
  expect(sent).toHaveLength(1);
  expect(JSON.stringify(sent[0])).not.toMatch(/Quillon|Dean|Founders/);
});

test('a plan that does not fit is shown as an answer, not an error', async ({ page }) => {
  await mockGradBuddy(page, 'no-plan.response');
  await open(page);
  await pick(page);
  await page.getByRole('button', { name: 'Get a loan plan' }).click();
  await expect(page.locator('#gb-result')).toContainText('more than your budget');
});

test('estimated prices replace an invented offer and drop its invented awards', async ({ page }) => {
  await mockGradBuddy(page);
  await open(page);
  await pick(page);
  await page.getByRole('button', { name: 'Use GradBuddy’s estimate' }).click();
  await expect(page.locator('.plate h2').first()).toHaveText('University of Georgia');
  await expect(page.locator('.plate').first()).toContainText('GradBuddy estimates');
  await expect(page.locator('.plate').first().getByRole('slider')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.plate h2').first()).toHaveText('Quillon University');
});

test('when GradBuddy cannot be reached the rest keeps working', async ({ page }) => {
  await page.route('https://plan.gradbuddy.io/**', (route) => route.abort());
  await open(page);
  await page.getByLabel('Your home state').selectOption('GA');
  await expect(page.locator('#gb-status')).toContainText('Could not reach GradBuddy');
  await dean(page).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#answer')).toContainText('$492 cheaper');
});

test('nothing overflows at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await open(page);
  await page.locator('summary').click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
