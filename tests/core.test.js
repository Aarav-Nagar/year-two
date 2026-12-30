import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RATES, yearly, totals, ranking, countScenarios, smallestFlips, combinedFlip, breakEven,
  renewalFloor, bands, states, renewableAwards, MAX_AWARDS,
} from '../docs/js/core.js';
import { exampleOffers } from '../docs/js/example.js';

// --- Hand-worked cases (3% price increase) ---
// Price multiplier over four years: 1 + 1.03 + 1.0609 + 1.092727 = 4.183627
// Quillon:     58,000 x 4.183627 = 242,650.37; grants 4 x 36,000 = 144,000; after grants  98,650.37
// Brackenford: 28,000 x 4.183627 = 117,141.56; grants 4 x 1,500 + 7,000 = 13,000; after  104,141.56
const [quillon, brackenford] = exampleOffers();
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} is not ${b}`);

test('a single renewal dollar changes the lower-cost degree without changing the offers', () => {
  const offers = exampleOffers();
  const { minimum, grant, choices } = renewalFloor(offers, 0.03);
  assert.equal(grant.id, 'q-dean');
  assert.equal(minimum, 3170);
  assert.deepEqual(choices.map(c => c.amount), [3169, 3170, 5000]);
  near(choices[0].gap, -1.81);
  near(choices[1].gap, 1.19);
  near(choices[2].total, 98650.37);
  assert.deepEqual(offers, exampleOffers());
});

test('partial renewals respect the first year, the cap, shortened terms, ties and marked awards', () => {
  const school = (tuition, lines = []) => ({ tuition, housing: 0, other: 0, lines });
  const grant = { id: 'x', type: 'grant', amount: 150, upTo: 2, renews: true, couldEnd: true };
  const first = school(100, [grant]), other = school(60);
  const r = renewalFloor([first, other, school(90)], 0);
  assert.equal(r.minimum, 61);
  assert.equal(r.choices[0].tie, true);
  assert.deepEqual(r.choices.map(c => c.total), [240, 239, 200]);
  assert.equal(renewalFloor([first, school(50)], 0), null); // already tied
  assert.equal(renewalFloor([first, school(80)], 0), null); // cannot lose
  grant.couldEnd = false;
  assert.equal(renewalFloor([first, other], 0), null);
});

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

test('free money never counts for more than that year’s price', () => {
  const rich = { name: 'x', tuition: 10000, housing: 0, other: 0,
    lines: [{ id: 'g', type: 'grant', amount: 15000, renews: true }] };
  const rows = yearly(rich, 0.03);
  assert.deepEqual(rows.map((y) => Math.round(y.free)), [10000, 10300, 10609, 10927]);
  assert.deepEqual(rows.map((y) => y.net), [0, 0, 0, 0]);
  near(rows[1].spare, 15000 - 10300);
});

test('work-study never counts for more than what is left', () => {
  const busy = { name: 'x', tuition: 10000, housing: 0, other: 0, lines: [
    { id: 'g', type: 'grant', amount: 9000, renews: true },
    { id: 'w', type: 'work', amount: 4000, renews: true }] };
  const [first] = yearly(busy, 0);
  assert.deepEqual([first.free, first.earned, first.rest, first.idleWork], [9000, 1000, 0, 3000]);
});

test('every column’s blocks add up to its price, with nothing negative', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const offer = randomOffers(seed * 131, { large: true })[0];
    const ends = Object.fromEntries(offer.lines.map((l, i) => [l.id, 1 + ((seed + i) % 4)]));
    for (const column of bands(offer, 0.04, ends)) {
      for (const block of column.blocks) assert.ok(block.value >= -1e-9, `seed ${seed} ${block.kind}`);
      near(column.blocks.reduce((n, b) => n + b.value, 0), column.price);
    }
  }
});

test('a five-year program: an award that stops after four leaves year five uncovered', () => {
  const five = { ...quillon, years: 5 };
  const rows = yearly(five, 0.03);
  assert.equal(rows.length, 5);
  assert.equal(rows[4].free, 0);
  const paid = { ...five, lines: five.lines.map((l) => ({ ...l, upTo: 5 })) };
  assert.equal(yearly(paid, 0.03)[4].free, 36000);
  assert.equal(states(paid).length, 25);
  assert.equal(states(five).length, 16);
  const gone = bands(five, 0.03)[4].blocks.filter((b) => b.kind === 'gone');
  assert.deepEqual(gone.map((b) => b.value), [31000, 5000]);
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

test('no break-even when the offers never change places', () => {
  assert.deepEqual(breakEven([quillon, { ...quillon, lines: [] }]), []);
});

test('scenario counts for the example, both ways', () => {
  // Only awards that could end: the Dean's and the Access Grant, 4 x 4 x 17.
  const marked = countScenarios([quillon, brackenford]);
  assert.equal(marked.scenarios, 272);
  const every = countScenarios([quillon, brackenford], { every: true });
  assert.equal(every.scenarios, 4 ** 3 * RATES.length);
  assert.equal(every.scenarios, 1088);
  for (const c of [marked, every]) assert.equal(c.wins[0] + c.wins[1] + c.ties, c.scenarios);
  // With the Access Grant taken out of play: Quillon wins at 12, 7, 2 and 0 rates.
  const dean = { ...brackenford, lines: brackenford.lines.map((l) => ({ ...l, couldEnd: false })) };
  assert.deepEqual(countScenarios([quillon, dean]), { wins: [21, 47], ties: 0, scenarios: 68 });
});

// --- Independent brute force: its own loops, no helpers from core.js ---
const bruteYears = (offer) => offer.years ?? 4;
const bruteLasts = (offer, line) => Math.min(line.upTo ?? 4, bruteYears(offer));
const bruteAwards = (offer) => offer.lines.filter((l) => l.type === 'grant' && l.renews);
function bruteNet(offer, rate, kept) {
  let sum = 0;
  for (let year = 1; year <= bruteYears(offer); year++) {
    const price = (offer.tuition + offer.housing + offer.other) * (1 + rate) ** (year - 1);
    let grants = 0;
    for (const line of offer.lines) {
      if (line.type !== 'grant') continue;
      if (!line.renews && year === 1) grants += line.amount;
      if (line.renews && year <= Math.min(kept[line.id] ?? 9, bruteLasts(offer, line))) grants += line.amount;
    }
    sum += Math.max(0, price - grants);
  }
  return sum;
}
function bruteStates(offer, every = true) {
  let all = [{}];
  for (const line of bruteAwards(offer).filter((l) => every || l.couldEnd || l.condition)) {
    all = all.flatMap((s) => Array.from({ length: bruteLasts(offer, line) }, (_, i) => ({ ...s, [line.id]: i + 1 })));
  }
  return all;
}
function bruteCount(offers, every) {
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
      for (const s of bruteStates(offers[i], every)) walk(i + 1, [...nets, bruteNet(offers[i], step * 0.005, s)]);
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
  const awards = bruteAwards(offers[win]);
  return flipping
    .filter((s) => !flipping.some((o) => o !== s && awards.every((a) => o[a.id] >= s[a.id])
      && awards.some((a) => o[a.id] > s[a.id])))
    .map((s) => awards.filter((a) => s[a.id] < bruteLasts(offers[win], a)).map((a) => `${a.id}<${s[a.id] + 1}`).join())
    .sort();
}

// "large" makes grants and work-study big enough to pass the price.
function randomOffers(seed, { large = false, years = 4 } = {}) {
  let x = seed;
  const rnd = (n) => { x = (x * 48271) % 2147483647; return x % n; };
  const count = 2 + rnd(2);
  const unit = large ? 4000 : 1000;
  return Array.from({ length: count }, (_, o) => ({
    name: `o${o}`,
    years,
    // round figures, so exact ties happen too
    tuition: 1000 * (10 + rnd(6)),
    housing: 1000 * (8 + rnd(3)),
    other: 2000,
    lines: Array.from({ length: rnd(4) }, (_, i) => ({
      id: `o${o}-${i}`, type: rnd(5) === 0 ? 'work' : 'grant', amount: unit * (1 + rnd(9)),
      renews: rnd(4) !== 0, upTo: rnd(2) ? 4 : 5, couldEnd: rnd(2) === 0,
    })),
  }));
}

// Four-year, five-year and oversized offers.
const variety = (seed, n) => randomOffers(seed * n, { years: seed % 3 === 0 ? 5 : 4, large: seed % 4 === 0 });

test('counting matches brute force on 60 random sets of offers', () => {
  let tied = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const offers = variety(seed, 7919);
    for (const every of [false, true]) {
      const counted = countScenarios(offers, { every });
      assert.deepEqual(counted, bruteCount(offers, every), `seed ${seed}, every ${every}`);
      tied += counted.ties;
    }
  }
  assert.ok(tied > 0, 'no ties were compared');
});

test('smallest flips match brute force', () => {
  let checked = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const offers = variety(seed, 104729);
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

test('the largest offers still search quickly', () => {
  const big = (name, tuition) => ({ name, years: 5, tuition, housing: 12000, other: 3000,
    lines: Array.from({ length: MAX_AWARDS }, (_, i) => (
      { id: `${name}${i}`, type: 'grant', amount: 2000 + 100 * i, renews: true, upTo: 5 })) });
  const offers = [big('a', 30000), big('b', 31000), big('c', 32000), big('d', 33000)];
  assert.equal(renewableAwards(offers[0]).length, 5);
  const start = performance.now();
  smallestFlips(offers, 0.03);
  combinedFlip(offers, 0.03);
  countScenarios(offers, { every: true });
  const ms = performance.now() - start;
  assert.ok(ms < 4000, `${ms} ms`);
  assert.ok(Number.isSafeInteger(countScenarios(offers, { every: true }).scenarios));
});
