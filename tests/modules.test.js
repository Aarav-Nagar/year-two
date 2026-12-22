// The share link, the questions, the sentences and what goes to and from GradBuddy.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { exampleOffers } from '../docs/js/example.js';
import { totals } from '../docs/js/core.js';
import { encodeShare, decodeShare } from '../docs/js/share.js';
import { questionList, questionsAsText } from '../docs/js/questions.js';
import { offerSummary, verdict } from '../docs/js/words.js';
import { call, planRequest, prefillRequest, readPlan, readPrefill, safeLink } from '../docs/js/gradbuddy.js';

const fixture = (name) => JSON.parse(readFileSync(new URL(`fixtures/${name}.json`, import.meta.url), 'utf8'));
const where = { college: '139959', major: '52.03', state: 'GA' };

test('a share link gives back the same offers and the same totals', () => {
  const offers = exampleOffers();
  offers[0].lines[0].couldEnd = true;
  offers[1].name = 'Café “Ω” College';
  const back = decodeShare(encodeShare({ offers, rate: 0.045 }));
  assert.equal(back.rate, 0.045);
  assert.equal(back.offers[1].name, 'Café “Ω” College');
  assert.equal(back.offers[0].lines[0].couldEnd, true);
  assert.equal(back.offers[0].lines[1].couldEnd, undefined);
  back.offers.forEach((o, i) => assert.deepEqual(totals(o, 0.045), totals(offers[i], 0.045)));
});

test('damaged or hostile links are refused', () => {
  const link = (data) => `#o=${Buffer.from(JSON.stringify(data)).toString('base64url')}`;
  const offer = ['A', 1000, 0, 0, []];
  const good = { v: 1, r: 0.03, y: 4, o: [offer, offer] };
  assert.ok(decodeShare(link(good)));
  const five = Array.from({ length: 6 }, () => ['g', 0, 100, 1, 4, null, '']);
  for (const bad of [
    { ...good, v: 2 }, { ...good, y: 7 }, { ...good, r: -1 }, { ...good, r: '0.03' },
    { ...good, o: [offer] }, { ...good, o: Array(5).fill(offer) },
    { ...good, o: [offer, ['A', -5, 0, 0, []]] }, { ...good, o: [offer, ['A', 1e12, 0, 0, []]] },
    { ...good, o: [offer, ['x'.repeat(61), 0, 0, 0, []]] },
    { ...good, o: [offer, ['A', 0, 0, 0, [['l', 9, 1, 1, 4, null, '']]]] },
    { ...good, o: [offer, ['A', 0, 0, 0, five]] },
    { ...good, o: [offer, null] }, null, [],
  ]) assert.equal(decodeShare(link(bad)), null, JSON.stringify(bad));
  for (const junk of ['#o=%%%', '#o=', '#picture', `#o=${'a'.repeat(30000)}`]) assert.equal(decodeShare(junk), null);
});

test('questions come from what was entered', () => {
  const text = questionsAsText(questionList(exampleOffers()));
  assert.match(text, /What exactly keeps the Dean’s Scholarship \(3\.0 college GPA\)/);
  assert.match(text, /Is the Founders Grant \(\$31,000 a year\) guaranteed for all four years/);
  assert.match(text, /The Welcome Award is listed for year one only/);
  assert.doesNotMatch(text, /private or parent/);
});

test('unused free money and work-study are said in words', () => {
  const busy = { name: 'x', tuition: 10000, housing: 0, other: 0, lines: [
    { id: 'g', type: 'grant', amount: 9000, renews: true }, { id: 'w', type: 'work', amount: 4000, renews: true }] };
  assert.match(offerSummary(busy, 0, {}).notes[0], /\$12,000 of the work-study/);
  const blank = { ...busy, tuition: 0 };
  assert.equal(verdict([blank, busy], 0.03), 'Type in each offer’s prices to compare them.');
});

test('a scenario with an ended award is sent as one one-time total, and says so', () => {
  const [quillon] = exampleOffers();
  const made = planRequest({ offer: quillon, rate: 0.03, ends: { 'q-dean': 2 }, ...where });
  assert.equal(made.averagedGrants, true);
  assert.deepEqual(made.body.person.scholarships, [{ name: 'Grants and scholarships', amount: 134000, is_recurring: false }]);
  assert.equal(made.body.person.student_employment_contribution, 2500);
});

test('the same free money every year is sent as recurring', () => {
  const [quillon] = exampleOffers();
  const made = planRequest({ offer: quillon, rate: 0.03, ...where });
  assert.equal(made.averagedGrants, false);
  assert.deepEqual(made.body.person.scholarships, [{ name: 'Grants and scholarships', amount: 36000, is_recurring: true }]);
});

test('no names, no income and no rates of our own are sent', () => {
  for (const offer of exampleOffers()) {
    const { body } = planRequest({ offer, rate: 0.03, ...where });
    const text = JSON.stringify(body);
    for (const name of [offer.name, ...offer.lines.map((l) => l.name)].filter((n) => n !== 'Work-study')) {
      assert.ok(!text.includes(name), name);
    }
    assert.equal(body.person.family_income, 0);
    assert.ok(!/rate"/.test(text.replace('tuition_increase_rate', '')));
  }
  assert.deepEqual(prefillRequest({ college: '1', state: 'GA' }).person.scholarships, []);
  assert.equal(prefillRequest({ college: '1', state: 'GA', income: 5 }).person.scholarships, undefined);
});

test('recorded answers are read correctly', () => {
  const plan = readPlan(fixture('plan.response'));
  assert.equal(plan.kind, 'plan');
  assert.ok(plan.borrowed > 0 && plan.monthly > 0);
  assert.match(plan.link, /^https:\/\/uat\.gradbuddy\.io\//);
  const none = readPlan(fixture('no-plan.response'));
  assert.equal(none.kind, 'no-plan');
  assert.ok(none.borrowed > 0);
  assert.equal(none.monthly, null);
  const prices = readPrefill(fixture('prefill.response'), false);
  assert.deepEqual([prices.tuition, prices.grant], [12622, 0]);
  assert.ok(readPrefill(fixture('prefill-grants.response'), true).grant > 0);
});

test('GradBuddy treats a one-time total exactly like its yearly average', () => {
  const a = fixture('no-plan-one-time.response').outcome.borrowed_if_funded;
  const b = fixture('no-plan-recurring.response').outcome.borrowed_if_funded;
  assert.deepEqual(a.borrowed_by_year, b.borrowed_by_year);
});

test('only https links to GradBuddy are shown', () => {
  assert.ok(safeLink('https://uat.gradbuddy.io/x?plan=1'));
  for (const bad of ['http://gradbuddy.io/x', 'https://gradbuddy.io.evil.example/x', 'https://evilgradbuddy.io', 'javascript:alert(1)', undefined]) {
    assert.equal(safeLink(bad), null, String(bad));
  }
});

test('calls are cached, and failures become plain sentences', async () => {
  let count = 0;
  const ok = async () => { count++; return new Response('{"a":1}'); };
  await call('/test-cache', null, ok);
  await call('/test-cache', null, ok);
  assert.equal(count, 1);
  const fails = (status, body, headers) => async () => new Response(body, { status, headers });
  await assert.rejects(call('/t1', null, async () => { throw new TypeError('offline'); }), /Could not reach GradBuddy/);
  await assert.rejects(call('/t2', null, fails(429, '{}', { 'retry-after': '7' })), /in 7 seconds/);
  await assert.rejects(call('/t3', null, fails(400, '{"error":"bad state"}')), /bad state/);
  await assert.rejects(call('/t4', null, fails(503, 'busy')), /could not answer/);
});
