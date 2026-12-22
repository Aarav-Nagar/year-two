import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RATES, yearly, totals, ranking, countScenarios, smallestFlips, combinedFlip, breakEven, rateForMultiplier,
} from '../docs/js/core.js';
import { exampleOffers } from '../docs/js/example.js';

// --- Hand-worked cases (3% price increase) ---
// Price multiplier over four years: 1 + 1.03 + 1.0609 + 1.092727 = 4.183627
// Quillon:     58,000 x 4.183627 = 242,650.37; grants 4 x 36,000 = 144,000; after grants  98,650.37
// Brackenford: 28,000 x 4.183627 = 117,141.56; grants 4 x 1,500 + 7,000 = 13,000; after  104,141.56
const [quillon, brackenford] = exampleOffers();
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} is not ${b}`);

test('year one: Brackenford looks $2,500 cheaper', () => {
  assert.equal(yearly(quillon, 0.03)[0].net, 22000);
  assert.equal(yearly(brackenford, 0.03)[0].net, 19500);
});

test('four years: Quillon is cheaper', () => {
  near(totals(quillon, 0.03).net, 98650.37);
  near(totals(brackenford, 0.03).net, 104141.556);
  assert.equal(ranking([quillon, brackenford], 0.03).best, 0);
});

test('work-study is money earned, loans change nothing', () => {
  const t = totals(quillon, 0.03);
  assert.equal(t.earned, 10000);
  near(t.rest, 98650.37 - 10000);
  const noLoan = { ...quillon, lines: quillon.lines.filter((l) => l.type !== 'federal') };
  assert.deepEqual(totals(noLoan, 0.03), t);
  const noWork = { ...quillon, lines: quillon.lines.filter((l) => l.type !== 'work') };
  near(totals(noWork, 0.03).net, t.net);
});

test('an award can end before year two, three or four', () => {
  near(totals(quillon, 0.03, { 'q-dean': 1 }).net, 98650.37 + 15000);
  near(totals(quillon, 0.03, { 'q-dean': 2 }).net, 98650.37 + 10000);
  near(totals(quillon, 0.03, { 'q-dean': 3 }).net, 98650.37 + 5000);
});

test('a one-time award counts in year one only', () => {
  assert.deepEqual(yearly(brackenford, 0.03).map((y) => y.free), [8500, 1500, 1500, 1500]);
});

test('free money above the year-one price is not counted', () => {
  const rich = { name: 'x', tuition: 10000, housing: 0, other: 0,
    lines: [{ id: 'g', type: 'grant', amount: 15000, renews: true }] };
  assert.deepEqual(yearly(rich, 0.03).map((y) => y.free), [10000, 10000, 10000, 10000]);
  near(yearly(rich, 0.03)[1].net, 300);
});

test('smallest flips: two, neither contains the other', () => {
  const { flips } = smallestFlips([quillon, brackenford], 0.03);
  assert.deepEqual(flips.map((f) => f.lost.map((l) => [l.id, l.beforeYear])),
    [[['q-dean', 3]], [['q-founders', 4]]]);
  assert.equal(flips[0].winner, 1);
  assert.equal(flips[0].gap, 108650 - 104142);
});

test('losing the Dean’s award only in year four is not enough', () => {
  assert.equal(ranking([quillon, brackenford], 0.03, { 'q-dean': 3 }).best, 0);
});

test('break-even price increase', () => {
  // grants gap 131,000 / price gap 30,000 = multiplier 4.3667
  const [point] = breakEven([quillon, brackenford]);
  const g = point.rate;
  near(1 + (1 + g) + (1 + g) ** 2 + (1 + g) ** 3, 131000 / 30000);
  assert.ok(g > 0.0585 && g < 0.0595, String(g));
  assert.equal(ranking([quillon, brackenford], g - 0.001).best, 0);
  assert.equal(ranking([quillon, brackenford], g + 0.001).best, 1);
});

test('no break-even when the prices are equal or the crossing is out of range', () => {
  assert.equal(rateForMultiplier(3.9), null);
  assert.equal(rateForMultiplier(9), null);
  assert.deepEqual(breakEven([quillon, { ...quillon, lines: [] }]), []);
});

test('scenario count for the example', () => {
  const c = countScenarios([quillon, brackenford]);
  assert.equal(c.scenarios, 4 ** 3 * RATES.length);
  assert.equal(c.scenarios, 1088);
  assert.equal(c.wins[0] + c.wins[1] + c.ties, c.scenarios);
});

// --- Independent brute force: its own loops, no helpers from core.js ---
function bruteNet(offer, rate, kept) {
  const first = offer.tuition + offer.housing + offer.other;
  let sum = 0;
  for (let year = 1; year <= 4; year++) {
    const price = first * (1 + rate) ** (year - 1);
    let grants = 0;
    for (const line of offer.lines) {
      if (line.type !== 'grant') continue;
      if (!line.renews && year === 1) grants += line.amount;
      if (line.renews && year <= (kept[line.id] ?? 4)) grants += line.amount;
    }
    sum += price - Math.min(grants, first);
  }
  return sum;
}
function bruteStates(offer) {
  let states = [{}];
  for (const line of offer.lines.filter((l) => l.type === 'grant' && l.renews)) {
    states = states.flatMap((s) => [1, 2, 3, 4].map((k) => ({ ...s, [line.id]: k })));
  }
  return states;
}
function bruteCount(offers) {
  const wins = offers.map(() => 0);
  let ties = 0;
  let scenarios = 0;
  for (let step = 0; step <= 16; step++) {
    const walk = (i, nets) => {
      if (i === offers.length) {
        scenarios++;
        const low = Math.min(...nets);
        const at = nets.flatMap((n, k) => (n - low < 0.5 ? [k] : []));
        if (at.length === 1) wins[at[0]]++; else ties++;
        return;
      }
      for (const s of bruteStates(offers[i])) walk(i + 1, [...nets, bruteNet(offers[i], step * 0.005, s)]);
    };
    walk(0, []);
  }
  return { wins, ties, scenarios };
}
function bruteMinimalFlips(offers, rate) {
  const base = offers.map((o) => bruteNet(o, rate, {}));
  const win = base.indexOf(Math.min(...base));
  const rivals = Math.min(...base.filter((_, i) => i !== win));
  const flipping = bruteStates(offers[win]).filter((s) => bruteNet(offers[win], rate, s) - rivals >= 0.5);
  const ids = offers[win].lines.filter((l) => l.type === 'grant' && l.renews).map((l) => l.id);
  return flipping
    .filter((s) => !flipping.some((o) => o !== s && ids.every((id) => o[id] >= s[id]) && ids.some((id) => o[id] > s[id])))
    .map((s) => ids.filter((id) => s[id] < 4).map((id) => `${id}<${s[id] + 1}`).join())
    .sort();
}

function randomOffers(seed) {
  let x = seed;
  const rnd = (n) => { x = (x * 48271) % 2147483647; return x % n; };
  const count = 2 + rnd(2);
  return Array.from({ length: count }, (_, o) => ({
    name: `o${o}`,
    // round figures, so exact ties happen too
    tuition: 1000 * (10 + rnd(6)),
    housing: 1000 * (8 + rnd(3)),
    other: 2000,
    lines: Array.from({ length: rnd(4) }, (_, i) => ({
      id: `o${o}-${i}`, type: rnd(5) === 0 ? 'work' : 'grant', amount: 1000 * (1 + rnd(9)), renews: rnd(4) !== 0,
    })),
  }));
}

test('counting matches brute force on 60 random sets of offers', () => {
  let tied = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const offers = randomOffers(seed * 7919);
    const { wins, ties, scenarios } = countScenarios(offers);
    assert.deepEqual({ wins, ties, scenarios }, bruteCount(offers), `seed ${seed}`);
    tied += ties;
  }
  assert.ok(tied > 0, 'no ties were compared');
});

test('smallest flips match brute force', () => {
  let checked = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const offers = randomOffers(seed * 104729);
    const result = smallestFlips(offers, 0.03);
    if (result.base.tie) continue;
    const got = result.flips.map((f) => f.lost.map((l) => `${l.id}<${l.beforeYear}`).join()).sort();
    assert.deepEqual(got, bruteMinimalFlips(offers, 0.03), `seed ${seed}`);
    checked += got.length;
  }
  assert.ok(checked > 20, `only ${checked} flips were compared`);
});

test('break-even points match a fine scan', () => {
  let found = 0;
  for (let seed = 1; seed <= 150; seed++) {
    // Pairs built so that most cross somewhere: the dearer offer gets about four
    // times the price gap back in free money.
    const [k, extra, base] = [1 + (seed % 9), (seed * 37) % 900, 1000 * (seed % 5)];
    const flat = (name, price, amount, once) => ({ name, tuition: price, housing: 9000, other: 2000,
      lines: [{ id: `${name}-r`, type: 'grant', amount, renews: true },
        { id: `${name}-o`, type: 'grant', amount: once, renews: false }] });
    const offers = [flat('a', 20000 + 1000 * k, base + 1000 * k, k * extra), flat('b', 20000, base, 0)];
    const gap = (g) => bruteNet(offers[0], g, {}) - bruteNet(offers[1], g, {});
    const scanned = [];
    for (let i = 0; i < 1500; i++) {
      const [a, b] = [gap(i / 10000), gap((i + 1) / 10000)];
      if ((a < 0 && b > 0) || (a > 0 && b < 0)) scanned.push((i + 0.5) / 10000);
    }
    const exact = breakEven(offers).map((p) => p.rate);
    found += exact.length;
    assert.equal(exact.length, scanned.length, `seed ${seed}`);
    exact.forEach((r, i) => assert.ok(Math.abs(r - scanned[i]) < 0.0002, `seed ${seed}: ${r} vs ${scanned[i]}`));
  }
  assert.ok(found > 100, `only ${found} break-even points were compared`);
});

test('combined: losing one year of the Dean’s award flips it if prices rise a little faster', () => {
  // grants gap (144,000 - 5,000) - 13,000 = 126,000; price gap 30,000; multiplier 4.2
  const c = combinedFlip([quillon, brackenford], 0.03);
  assert.deepEqual(c.lost.map((l) => [l.id, l.beforeYear]), [['q-dean', 4]]);
  assert.equal(c.above, true);
  assert.equal(c.winner, 1);
  near(1 + (1 + c.rate) + (1 + c.rate) ** 2 + (1 + c.rate) ** 3, 4.2);
  assert.ok(c.rate > 0.032 && c.rate < 0.033, String(c.rate));
});

test('combined flips match brute force', () => {
  let compared = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const k = 1 + (seed % 9);
    const offer = (name, tuition, amounts) => ({ name, tuition, housing: 9000, other: 2000,
      lines: amounts.map((amount, i) => ({ id: `${name}${i}`, type: 'grant', amount, renews: true })) });
    const offers = [
      offer('a', 20000 + 1000 * k, [1000 * k + (seed % 5) * 300, 200 + (seed * 53) % 900]),
      offer('b', 20000, [500]),
    ];
    const rate = 0.03;
    const nets = offers.map((o) => bruteNet(o, rate, {}));
    const win = nets[0] < nets[1] ? 0 : 1;
    const gap = (ends, g) => bruteNet(offers[win], g, ends) - bruteNet(offers[1 - win], g, {});
    const dollars = (s) => offers[win].lines.reduce((n, l) => n + l.amount * (4 - s[l.id]), 0);
    const count = (s) => offers[win].lines.filter((l) => s[l.id] < 4).length;
    const pure = bruteStates(offers[win]).filter((s) => gap(s, rate) >= 0.5);
    const cases = [];
    for (const s of bruteStates(offers[win])) {
      if (!count(s) || gap(s, rate) >= 0.5) continue;
      if (pure.some((p) => count(p) < count(s) || (count(p) === count(s) && dollars(p) <= dollars(s)))) continue;
      let nearest = null;
      for (let i = 0; i <= 1500; i++) {
        const g = i / 10000;
        if (gap(s, g) >= 0.5 && (nearest === null || Math.abs(g - rate) < Math.abs(nearest - rate))) nearest = g;
      }
      if (nearest !== null) cases.push({ count: count(s), dollars: dollars(s), rate: nearest });
    }
    cases.sort((a, b) => a.count - b.count || a.dollars - b.dollars || Math.abs(a.rate - rate) - Math.abs(b.rate - rate));
    const got = combinedFlip(offers, rate);
    assert.equal(got === null, cases.length === 0, `seed ${seed}`);
    if (!got) continue;
    assert.deepEqual([got.lost.length, got.dollars], [cases[0].count, cases[0].dollars], `seed ${seed}`);
    assert.ok(Math.abs(got.rate - cases[0].rate) < 0.0002, `seed ${seed}: ${got.rate} vs ${cases[0].rate}`);
    compared++;
  }
  assert.ok(compared > 10, `only ${compared} compared`);
});
