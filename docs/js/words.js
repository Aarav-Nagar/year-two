// Turns core.js results into plain sentences. No page code.
import { firstYearPrice, paysFor, ranking, renewableAwards, totals, yearly, yearsOf } from './core.js';

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
export const money = (n) => dollars.format(Math.round(n));
// "$16.5k" for tight spaces
export const short = (n) => (n < 1000 ? money(n) : `$${Math.round(n / 100) / 10}k`);
export const percent = (rate, digits = 1) => `${Number((rate * 100).toFixed(digits))}%`;
export const yearWord = (n) => ['one', 'two', 'three', 'four', 'five'][n - 1];

export const theAward = (name) => (/^the\s/i.test(name) ? name : `the ${name}`);
const sentenceCase = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const span = (offers) => `${yearWord(yearsOf(offers[0]))} years`;

export function list(items) {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

export const unpriced = (offers) => offers.some((o) => firstYearPrice(o) <= 0);

// Differences are taken between rounded totals, so they match the figures on screen.
const roundedGap = (r) => Math.round(r.nets[r.second]) - Math.round(r.nets[r.best]);

export function verdict(offers, rate, ends = {}) {
  if (unpriced(offers)) return 'Type in each offer’s prices to compare them.';
  const r = ranking(offers, rate, ends);
  if (r.tie) return `${offers[r.best].name} and ${offers[r.second].name} come to the same amount over ${span(offers)}.`;
  const next = offers.length > 2 ? ` than the next best, ${offers[r.second].name},` : '';
  return `${offers[r.best].name} is ${money(roundedGap(r))} cheaper${next} over ${span(offers)}.`;
}

export function lostAwards(offers, ends) {
  return offers.flatMap((o) => renewableAwards(o)
    .filter((a) => (ends[a.id] ?? Infinity) < paysFor(a, yearsOf(o)))
    .map((a) => ({ name: a.name, beforeYear: ends[a.id] + 1 })));
}

const goneClause = (lost) => list(lost.map((l) => `${theAward(l.name)} gone from year ${yearWord(l.beforeYear)}`));

export function headline(offers, rate, ends, flips) {
  if (unpriced(offers)) return { main: verdict(offers, rate), second: '' };
  const lost = lostAwards(offers, ends);
  if (lost.length) {
    return {
      main: `With ${goneClause(lost)}, ${verdict(offers, rate, ends)}`,
      second: `With every award kept, ${verdict(offers, rate)}`,
    };
  }
  let second = '';
  if (flips.length) {
    const flip = flips[0];
    const what = list(flip.lost.map((l) => `${theAward(l.name)} before year ${yearWord(l.beforeYear)}`));
    second = `If you lose ${what}, ${offers[flip.winner].name} is cheaper.`;
  } else if (!ranking(offers, rate).tie) {
    second = 'Losing a renewing award does not change which is cheaper.';
  }
  return { main: verdict(offers, rate), second };
}

export function yearOneNote(offers, rate, ends = {}) {
  if (unpriced(offers)) return '';
  const first = offers.map((o) => yearly(o, rate, ends)[0].net);
  const cheapest = first.indexOf(Math.min(...first));
  const overall = ranking(offers, rate, ends);
  if (overall.tie || cheapest === overall.best) return '';
  const next = Math.min(...first.filter((_, i) => i !== cheapest));
  if (next - first[cheapest] < 1) return '';
  return `Year one alone points the other way: ${offers[cheapest].name} looks ${money(next - first[cheapest])} cheaper.`;
}

export function flipSentence(offers, flip) {
  const what = list(flip.lost.map((l) => `${theAward(l.name)} ends before year ${yearWord(l.beforeYear)}`));
  return `${sentenceCase(what)} (${money(flip.dollars)} less free money). `
    + `${offers[flip.winner].name} is then ${money(flip.gap)} cheaper.`;
}

export function combinedSentence(offers, rate, combined) {
  const what = list(combined.lost.map((l) => `${theAward(l.name)} ends before year ${yearWord(l.beforeYear)}`));
  return `A smaller loss is enough if prices also rise ${combined.above ? 'faster' : 'more slowly'}: `
    + `${what} (${money(combined.dollars)} less free money) and prices rise `
    + `${combined.above ? 'more' : 'less'} than ${percent(combined.rate, 2)} a year, not ${percent(rate)}. `
    + `${offers[combined.winner].name} is then cheaper.`;
}

export function priceSentence(offers, points) {
  if (!points.length) {
    return 'Price increases alone do not flip it: with every award kept, the cheapest offer stays the same from 0% to 15% a year.';
  }
  return points.map((p) => `If prices rise more than ${percent(p.rate, 2)} a year with every award kept, `
    + `${offers[p.above].name} becomes cheaper than ${offers[p.below].name}.`).join(' ');
}

export function offerSummary(offer, rate, ends) {
  const t = totals(offer, rate, ends);
  const rows = yearly(offer, rate, ends);
  const earned = Math.round(t.earned);
  const notes = [];
  if (t.spare >= 1) notes.push(`${money(t.spare)} of the free money is more than the price in that year, so it is not counted.`);
  if (t.idleWork >= 1) notes.push(`${money(t.idleWork)} of the work-study is more than what is left to pay, so it is not counted.`);
  return {
    net: money(t.net),
    split: earned
      ? `You would earn ${money(earned)} of it by working and pay or borrow ${money(Math.round(t.net) - earned)}.`
      : 'You pay or borrow all of it.',
    yearOne: money(rows[0].net),
    notes,
  };
}
