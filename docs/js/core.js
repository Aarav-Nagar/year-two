// The arithmetic behind Year Two. No page code, no network.
//
// An offer is { name, years, tuition, housing, other, lines }. "years" is 4 or 5.
// A line is { id, name, type: 'grant'|'work'|'federal'|'private', amount, renews,
// upTo, couldEnd, condition }. A renewing line is paid for "upTo" years (4 unless
// it says 5); a one-time line is paid in year one only.
// "ends" says how many years a renewing grant is received, by line id. A missing id
// means it is received for as long as it is paid.
// "rate" is the yearly price increase: 0.03 is 3%.

export const MAX_OFFERS = 4;
export const MAX_AWARDS = 5; // renewing grants per offer: at most 5^5 = 3,125 combinations
export const RATES = Array.from({ length: 17 }, (_, i) => (i * 5) / 1000); // 0% to 8% by 0.5
export const BREAK_EVEN_LIMIT = 0.15;
const SCAN_STEP = 0.0005;
const SAME = 0.5; // dollar totals closer than this are a tie

export const yearsOf = (offer) => offer.years ?? 4;
export const paysFor = (line, years) => (line.renews ? Math.min(line.upTo ?? 4, years) : 1);
export const renewableAwards = (offer) => offer.lines.filter((l) => l.type === 'grant' && l.renews);
// An award with a stated condition could end, unless the student says otherwise.
export const couldEnd = (line) => line.couldEnd ?? Boolean(line.condition);
export const firstYearPrice = (offer) => offer.tuition + offer.housing + offer.other;

export const prices = (offer, rate) => Array.from(
  { length: yearsOf(offer) }, (_, i) => firstYearPrice(offer) * (1 + rate) ** i,
);

// Money of one type received in each year, before any limit from the price.
function received(offer, type, ends = {}) {
  const years = yearsOf(offer);
  const sums = new Array(years).fill(0);
  for (const line of offer.lines) {
    if (line.type !== type) continue;
    const lasts = Math.min(paysFor(line, years), ends[line.id] ?? years);
    for (let i = 0; i < lasts; i++) sums[i] += line.amount;
  }
  return sums;
}

// Ask how much of a renewable grant must survive, keeping its entire first
// payment. Reduce only later payments, preserving the annual cost cap even
// when other grants already cover some years. Compare with the cheapest rival.
export function renewalFloor(offers, rate) {
  if (offers.length < 2) return null;
  const base = ranking(offers, rate);
  if (base.tie) return null;
  const winner = offers[base.best], rival = offers[base.second];
  const target = base.nets[base.second], costs = prices(winner, rate);
  const options = [];
  for (const grant of renewableAwards(winner).filter(couldEnd)) {
    const until = paysFor(grant, costs.length);
    if (until < 2 || !Number.isSafeInteger(grant.amount) || grant.amount <= 0) continue;
    const fixed = received(winner, 'grant', { [grant.id]: 1 });
    const net = amount => netFrom(costs, fixed.map((v, i) =>
      i > 0 && i < until ? v + amount : v));
    if (net(0) < target + SAME) continue; // even losing it cannot make this offer dearer
    // Net is non-increasing in the renewal. Use the same tie rule as ranking().
    let lo = 0, hi = grant.amount;
    while (hi - lo > 1) {
      const mid = lo + Math.floor((hi - lo) / 2);
      if (target - net(mid) >= SAME) hi = mid;
      else lo = mid;
    }
    const choices = [...new Set([hi - 1, hi, grant.amount])].map(amount => {
      const total = net(amount), gap = target - total;
      return { amount, total, gap, tie: Math.abs(gap) < SAME };
    });
    options.push({ winner, rival, grant, until, target, minimum: hi, choices });
  }
  // Show the award needing the smallest cut to change the decision.
  return options.sort((a, b) => (a.grant.amount - a.minimum) - (b.grant.amount - b.minimum))[0] ?? null;
}

// One row per year: price, free money, money earned by working, and what is left to
// pay or borrow. "net" is price minus free money, and it is what offers are ranked
// by. Work-study is pay for a job and loans are debt, so neither makes an offer
// cheaper. Awards do not rise with prices. Free money and work never count for more
// than the year's price; the excess is reported as "spare" and "idleWork".
export function yearly(offer, rate, ends = {}) {
  const grants = received(offer, 'grant', ends);
  const work = received(offer, 'work');
  return prices(offer, rate).map((price, i) => {
    const free = Math.min(grants[i], price);
    const net = price - free;
    const earned = Math.min(work[i], net);
    return {
      year: i + 1, price, free, net, earned, rest: net - earned,
      spare: grants[i] - free, idleWork: work[i] - earned,
    };
  });
}

export function totals(offer, rate, ends = {}) {
  const sum = { price: 0, free: 0, net: 0, earned: 0, rest: 0, spare: 0, idleWork: 0 };
  for (const row of yearly(offer, rate, ends)) {
    for (const key of Object.keys(sum)) sum[key] += row[key];
  }
  return sum;
}

// The same "net" as totals(), from figures worked out once, for the searches below.
function netFrom(priceList, grants) {
  let net = 0;
  for (let i = 0; i < priceList.length; i++) net += Math.max(0, priceList[i] - grants[i]);
  return net;
}
const netAt = (offer, rate, ends) => netFrom(prices(offer, rate), received(offer, 'grant', ends));

// Which offer costs least after free money.
export function ranking(offers, rate, ends = {}) {
  const nets = offers.map((o) => netAt(o, rate, ends));
  const order = nets.map((_, i) => i).sort((a, b) => nets[a] - nets[b]);
  const [best, second] = order;
  const gap = nets[second] - nets[best];
  return { nets, order, best, second, gap, tie: gap < SAME };
}

// The number of years each renewing award is received when nothing ends early.
const full = (offer, awards) => Object.fromEntries(awards.map((a) => [a.id, paysFor(a, yearsOf(offer))]));

// Every way the chosen renewing awards of one offer can turn out: each is received
// for all its years, or ends before year two, three and so on.
export function states(offer, awards = renewableAwards(offer)) {
  if (awards.length > MAX_AWARDS) throw new RangeError(`More than ${MAX_AWARDS} renewing awards in one offer`);
  let all = [{}];
  for (const award of awards) {
    const lasts = paysFor(award, yearsOf(offer));
    all = all.flatMap((s) => Array.from({ length: lasts }, (_, i) => ({ ...s, [award.id]: i + 1 })));
  }
  return all;
}

// How many of the sorted numbers are above x.
function countAbove(sorted, x) {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] > x) hi = mid; else lo = mid + 1;
  }
  return sorted.length - lo;
}

// Over every combination of ended awards and every rate in RATES, how often is each
// offer the cheapest? Only awards that could end are varied, unless "every" is set.
// An offer's awards change only its own total, so instead of building every
// combination we count them: offer A, in one of its states, wins
// (number of B states that cost more) x (number of C states that cost more) times.
export function countScenarios(offers, { every = false } = {}) {
  const wins = offers.map(() => 0);
  let ties = 0;
  let scenarios = 0;
  const grants = offers.map((o) => states(o, renewableAwards(o).filter((a) => every || couldEnd(a)))
    .map((s) => received(o, 'grant', s)));
  for (const rate of RATES) {
    const nets = offers.map((o, i) => {
      const priceList = prices(o, rate);
      return grants[i].map((g) => netFrom(priceList, g)).sort((a, b) => a - b);
    });
    const all = nets.reduce((n, list) => n * list.length, 1);
    let won = 0;
    nets.forEach((list, i) => {
      for (const mine of list) {
        let ways = 1;
        for (let j = 0; j < nets.length && ways; j++) {
          // "costs more" means by at least SAME
          if (j !== i) ways *= countAbove(nets[j], mine + SAME - 1e-6);
        }
        wins[i] += ways;
        won += ways;
      }
    });
    ties += all - won;
    scenarios += all;
  }
  return { wins, ties, scenarios };
}

// Which awards a state ends early, and how much free money that takes away.
function describe(offer, awards, ends) {
  const years = yearsOf(offer);
  const lost = awards
    .filter((a) => ends[a.id] < paysFor(a, years))
    .map((a) => ({ id: a.id, name: a.name, beforeYear: ends[a.id] + 1 }));
  const whole = received(offer, 'grant');
  const now = received(offer, 'grant', ends);
  // the amounts on the offer, ignoring any limit from the price
  const dollars = whole.reduce((n, g, i) => n + g - now[i], 0);
  return { ends, lost, dollars };
}

const bySize = (a, b) => a.lost.length - b.lost.length || a.dollars - b.dollars;

// The smallest sets of ended awards that stop the cheapest offer being cheapest.
// "Smallest": giving back a single year of any one ended award would undo the flip.
// (Giving aid back never raises a cost, so checking those neighbours is enough.)
// Only the cheapest offer's awards matter: ending a rival's award just raises the rival.
export function smallestFlips(offers, rate) {
  const base = ranking(offers, rate);
  if (base.tie) return { base, flips: [] };
  const winner = offers[base.best];
  const awards = renewableAwards(winner);
  const whole = full(winner, awards);
  const target = base.nets[base.second];
  const priceList = prices(winner, rate);
  const flipsIt = (ends) => netFrom(priceList, received(winner, 'grant', ends)) - target >= SAME;
  const flips = states(winner)
    .filter((ends) => flipsIt(ends) && awards.every(
      (a) => ends[a.id] === whole[a.id] || !flipsIt({ ...ends, [a.id]: ends[a.id] + 1 }),
    ))
    .map((ends) => ({
      ...describe(winner, awards, ends),
      winner: base.second,
      // between rounded totals, so it matches the figures on screen
      gap: Math.round(netFrom(priceList, received(winner, 'grant', ends))) - Math.round(target),
    }))
    .sort(bySize);
  return { base, flips };
}

// Ended awards and a different price increase together: the least free money the
// cheapest offer can lose so that some other rate (0% to 15%) flips the ranking, when
// the same loss does not flip it at the rate in use. Reports only losses smaller than
// the smallest one that flips on its own, or null.
export function combinedFlip(offers, rate) {
  const { base, flips } = smallestFlips(offers, rate);
  if (base.tie) return null;
  const winner = offers[base.best];
  const awards = renewableAwards(winner);
  const grid = Array.from({ length: Math.round(BREAK_EVEN_LIMIT / SCAN_STEP) + 1 }, (_, i) => i * SCAN_STEP);
  // Worked out once: the winner's prices and the best rival total at every rate.
  const winnerPrices = grid.map((r) => prices(winner, r));
  const rivals = grid.map((r) => Math.min(...offers.filter((o) => o !== winner).map((o) => netAt(o, r))));

  const losses = states(winner)
    .map((ends) => describe(winner, awards, ends))
    .filter((s) => s.lost.length && ranking(offers, rate, s.ends).nets[base.best] - base.nets[base.second] < SAME)
    .filter((s) => !flips.length || bySize(s, flips[0]) < 0)
    .sort(bySize);

  let found = null;
  for (const loss of losses) {
    if (found && bySize(loss, found) > 0) break;
    const grants = received(winner, 'grant', loss.ends);
    if (!grid.some((_, i) => netFrom(winnerPrices[i], grants) > rivals[i])) continue;
    for (const point of breakEven(offers, loss.ends)) {
      const above = point.rate > rate;
      const cheapest = above ? point.above : point.below;
      if (cheapest === base.best) continue;
      if (!found || Math.abs(point.rate - rate) < Math.abs(found.rate - rate)) {
        found = { ...loss, rate: point.rate, above, winner: cheapest };
      }
    }
  }
  return found;
}

// Price increases between 0% and 15% at which the cheapest offer changes: look every
// 0.05 of a point, then halve the step where it changed until it is exact.
// (Two changes closer together than 0.05 of a point would be missed.)
export function breakEven(offers, ends = {}) {
  const grants = offers.map((o) => received(o, 'grant', ends));
  // The single cheapest offer at this rate, or -1 for a tie.
  const cheapest = (rate) => {
    let low = Infinity;
    let next = Infinity;
    let at = -1;
    offers.forEach((o, i) => {
      const net = netFrom(prices(o, rate), grants[i]);
      if (net < low) [next, low, at] = [low, net, i];
      else if (net < next) next = net;
    });
    return next - low > 1e-7 ? at : -1;
  };

  const points = [];
  let last = -1;
  let lastRate = 0;
  for (let i = 0; i <= Math.round(BREAK_EVEN_LIMIT / SCAN_STEP); i++) {
    const rate = i * SCAN_STEP;
    const now = cheapest(rate);
    if (now === -1) continue;
    if (last !== -1 && now !== last) {
      let lo = lastRate;
      let hi = rate;
      for (let n = 0; n < 40; n++) {
        const mid = (lo + hi) / 2;
        if (cheapest(mid) === last) lo = mid; else hi = mid;
      }
      points.push({ rate: lo, below: last, above: now });
    }
    last = now;
    lastRate = rate;
  }
  return points;
}

// The blocks of each column in the picture, bottom to top. Together they always add
// up to the year's price. A "gone" block is free money that is no longer received,
// drawn only as far as it adds to what you pay.
export function bands(offer, rate, ends = {}) {
  const years = yearsOf(offer);
  const awards = renewableAwards(offer).sort((a, b) => couldEnd(a) - couldEnd(b));
  // what would be free if every renewing award were paid for the whole program
  const whole = received({ ...offer, lines: offer.lines.map((l) => ({ ...l, upTo: years })) }, 'grant');
  return yearly(offer, rate, ends).map((row, i) => {
    const blocks = [{ key: 'earned', kind: 'earned', value: row.earned }];
    let free = row.free;
    let gone = Math.min(whole[i], row.price) - row.free;
    let rest = row.rest;
    for (const award of awards) {
      const paid = i < Math.min(paysFor(award, years), ends[award.id] ?? years);
      let value;
      if (paid) {
        value = Math.min(award.amount, free);
        free -= value;
      } else {
        value = Math.min(award.amount, gone, rest);
        gone -= value;
        rest -= value;
      }
      blocks.push({ key: award.id, kind: paid ? 'free' : 'gone', value, amount: award.amount });
    }
    blocks.push({ key: 'once', kind: 'once', value: free });
    blocks.push({ key: 'rest', kind: 'rest', value: rest });
    return { ...row, blocks };
  });
}
