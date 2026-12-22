// The arithmetic behind Year Two. No page code, no network.
//
// An offer is { name, tuition, housing, other, lines }.
// A line is { id, name, type: 'grant'|'work'|'federal'|'private', amount, renews, condition }.
// "ends" says how many years a renewing grant lasts, by line id: 4 (or missing) means
// it is kept; 2 means it is gone from year three on.
// "rate" is the yearly price increase: 0.03 is 3%.

export const YEARS = 4;
export const MAX_RENEWABLE = 6; // per offer: 4^6 = 4,096 combinations
export const RATES = Array.from({ length: 17 }, (_, i) => (i * 5) / 1000); // 0% to 8% by 0.5
export const BREAK_EVEN_LIMIT = 0.15;
const SAME = 0.5; // dollar totals closer than this are a tie

export const renewableAwards = (offer) => offer.lines.filter((l) => l.type === 'grant' && l.renews);

export const firstYearPrice = (offer) => offer.tuition + offer.housing + offer.other;

// Four rows: price, free money, money earned by working, and what is left to pay or borrow.
// "net" is price minus free money, and it is what offers are ranked by. Work-study is pay
// for a job and loans are debt, so neither makes an offer cheaper.
export function yearly(offer, rate, ends = {}) {
  const first = firstYearPrice(offer);
  return Array.from({ length: YEARS }, (_, i) => {
    const price = first * (1 + rate) ** i;
    let grants = 0;
    let work = 0;
    for (const line of offer.lines) {
      const lasts = line.renews ? (ends[line.id] ?? YEARS) : 1;
      if (i >= lasts) continue;
      if (line.type === 'grant') grants += line.amount;
      if (line.type === 'work') work += line.amount;
    }
    // Awards do not rise with prices. Anything above the year-one price is not counted,
    // which also keeps free money from depending on the rate.
    const free = Math.min(grants, first);
    const net = price - free;
    const earned = Math.min(work, net);
    return { year: i + 1, price, free, net, earned, rest: net - earned };
  });
}

export function totals(offer, rate, ends = {}) {
  const sum = { price: 0, free: 0, net: 0, earned: 0, rest: 0 };
  for (const row of yearly(offer, rate, ends)) {
    for (const key of Object.keys(sum)) sum[key] += row[key];
  }
  return sum;
}

// Which offer costs least after free money.
export function ranking(offers, rate, ends = {}) {
  const nets = offers.map((o) => totals(o, rate, ends).net);
  const order = nets.map((_, i) => i).sort((a, b) => nets[a] - nets[b]);
  const [best, second] = order;
  const gap = nets[second] - nets[best];
  return { nets, order, best, second, gap, tie: gap < SAME };
}

// Every way an offer's renewing grants can turn out: each is kept, or ends
// before year two, three or four.
export function states(offer) {
  const awards = renewableAwards(offer);
  if (awards.length > MAX_RENEWABLE) throw new RangeError(`More than ${MAX_RENEWABLE} renewing awards in one offer`);
  let all = [{}];
  for (const award of awards) {
    all = all.flatMap((s) => [1, 2, 3, 4].map((years) => ({ ...s, [award.id]: years })));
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
// offer the cheapest? An offer's awards change only its own total, so instead of
// building every combination we count them: offer A, in one of its states, wins
// (number of B states that cost more) x (number of C states that cost more) times.
export function countScenarios(offers, rates = RATES) {
  const wins = offers.map(() => 0);
  let ties = 0;
  let scenarios = 0;
  const perOffer = offers.map(states);
  for (const rate of rates) {
    const nets = offers.map((o, i) => perOffer[i].map((s) => totals(o, rate, s).net).sort((a, b) => a - b));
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

// The smallest sets of ended awards that stop the cheapest offer being cheapest.
// "Smallest": no other flipping set ends fewer awards, or the same ones later.
// Only the cheapest offer's awards matter: ending a rival's award just raises the rival.
export function smallestFlips(offers, rate) {
  const base = ranking(offers, rate);
  if (base.tie) return { base, flips: [] };
  const winner = offers[base.best];
  const awards = renewableAwards(winner);
  const target = base.nets[base.second];
  const flipping = states(winner)
    .map((ends) => ({ ends, net: totals(winner, rate, ends).net }))
    .filter((s) => s.net - target >= SAME);
  const covers = (a, b) => awards.every((w) => a[w.id] >= b[w.id]) && awards.some((w) => a[w.id] > b[w.id]);
  const flips = flipping
    .filter((s) => !flipping.some((other) => covers(other.ends, s.ends)))
    .map((s) => {
      const lost = awards
        .filter((w) => s.ends[w.id] < YEARS)
        .map((w) => ({
          id: w.id, name: w.name, beforeYear: s.ends[w.id] + 1,
          dollars: w.amount * (YEARS - s.ends[w.id]),
        }));
      return {
        ends: s.ends,
        lost,
        dollars: lost.reduce((n, l) => n + l.dollars, 0),
        winner: base.second,
        // between rounded totals, so it matches the figures on screen
        gap: Math.round(s.net) - Math.round(target),
      };
    })
    .sort((a, b) => a.lost.length - b.lost.length || a.dollars - b.dollars);
  return { base, flips };
}

const multiplier = (rate) => 1 + (1 + rate) + (1 + rate) ** 2 + (1 + rate) ** 3;

// The rate whose four-year price multiplier is s, if it lies between 0% and 15%.
export function rateForMultiplier(s) {
  if (!(s > multiplier(0) && s < multiplier(BREAK_EVEN_LIMIT))) return null;
  let lo = 0;
  let hi = BREAK_EVEN_LIMIT;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (multiplier(mid) < s) lo = mid; else hi = mid;
  }
  return lo;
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
  const losses = states(winner)
    .map((ends) => {
      const lost = awards.filter((w) => ends[w.id] < YEARS).map((w) => ({
        id: w.id, name: w.name, beforeYear: ends[w.id] + 1, dollars: w.amount * (YEARS - ends[w.id]),
      }));
      return { ends, lost, dollars: lost.reduce((n, l) => n + l.dollars, 0) };
    })
    .filter((s) => s.lost.length && ranking(offers, rate, s.ends).nets[base.best]
      - ranking(offers, rate, s.ends).nets[base.second] < SAME)
    .filter((s) => !flips.length || s.lost.length < flips[0].lost.length
      || (s.lost.length === flips[0].lost.length && s.dollars < flips[0].dollars))
    .sort((a, b) => a.lost.length - b.lost.length || a.dollars - b.dollars);

  let found = null;
  for (const loss of losses) {
    if (found && (loss.lost.length > found.lost.length || loss.dollars > found.dollars)) break;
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

// Price increases at which the cheapest offer changes.
// An offer's total is (year-one price x multiplier) - free money, so two offers tie
// exactly when multiplier = (difference in free money) / (difference in price).
export function breakEven(offers, ends = {}) {
  const parts = offers.map((o) => ({ price: firstYearPrice(o), free: totals(o, 0, ends).free }));
  const candidates = [];
  for (let a = 0; a < parts.length; a++) {
    for (let b = a + 1; b < parts.length; b++) {
      const priceGap = parts[a].price - parts[b].price;
      if (priceGap === 0) continue;
      const rate = rateForMultiplier((parts[a].free - parts[b].free) / priceGap);
      if (rate !== null) candidates.push(rate);
    }
  }
  // A crossing between two offers matters only if it changes which one is cheapest.
  return candidates
    .sort((a, b) => a - b)
    .map((rate) => {
      const below = ranking(offers, Math.max(0, rate - 1e-5), ends);
      const above = ranking(offers, rate + 1e-5, ends);
      const cheapestAt = (r) => r.nets.indexOf(Math.min(...r.nets));
      return { rate, below: cheapestAt(below), above: cheapestAt(above) };
    })
    .filter((p) => p.below !== p.above);
}
