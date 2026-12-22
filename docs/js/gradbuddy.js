// Everything Year Two says to and hears from the GradBuddy Plan API.
// Docs: https://uat.gradbuddy.io/developers
//
// Nothing here runs until the student presses a button. No names are sent: not the
// student's, not the offer's, not an award's. Rates and loan terms are left to
// GradBuddy, so Year Two has none of its own.
import { yearly, yearsOf } from './core.js';

export const API = 'https://plan.gradbuddy.io/v1';
const PARTNER = 'year-two';
const ANY_MAJOR = '24.01'; // Liberal arts: college prices do not depend on the major

const same = (list) => list.every((n) => Math.abs(n - list[0]) < 0.5);
const sum = (list) => list.reduce((n, x) => n + x, 0);

// GradBuddy can take a scholarship as "every year" or "once, spread evenly over the
// years in college". It has no way to say "ends after year two". So when the free
// money is not the same every year, we send its total as one one-time amount: the
// total is right, the timing is averaged, and the page says so.
export function planRequest({ offer, rate, ends = {}, college, major, state, subsidized = false, parent = 0 }) {
  const rows = yearly(offer, rate, ends);
  const free = rows.map((r) => r.free);
  const work = rows.map((r) => r.earned);
  const flat = same(free);
  const total = Math.round(flat ? free[0] : sum(free));
  return {
    averagedGrants: !flat,
    averagedWork: !same(work),
    body: {
      partner: PARTNER,
      // Plan at 20% of salary. Without this a low-paying major can be cut to almost nothing.
      limit_payments_practical: false,
      person: {
        college: Number(college),
        major,
        degree_type: 'bachelors',
        state,
        family_income: 0, // a placeholder: it only sizes a grant estimate, and we send the grants
        tuition: offer.tuition,
        room_and_board: offer.housing,
        other_expenses: offer.other,
        scholarships: total ? [{ name: 'Grants and scholarships', amount: total, is_recurring: flat }] : [],
        student_employment_contribution: Math.round(sum(work) / work.length),
        parent_contribution: parent,
        graduation_time: yearsOf(offer),
        tuition_increase_rate: rate,
        subsidized_loan_eligible: subsidized,
      },
    },
  };
}

// For a college's prices. With an income, GradBuddy also estimates a grant; without
// one we send 0 and an empty grant list, and use only the prices.
export function prefillRequest({ college, state, income = null }) {
  const person = {
    college: Number(college), major: ANY_MAJOR, degree_type: 'bachelors', state,
    family_income: income ?? 0,
  };
  if (income === null) person.scholarships = [];
  return { partner: PARTNER, person };
}

export function readPrefill(answer, withGrant) {
  const p = answer.person;
  return {
    college: answer.context.college_name,
    tuition: Math.round(p.tuition),
    housing: Math.round(p.room_and_board),
    other: Math.round(p.other_expenses),
    grant: withGrant ? Math.round(answer.defaults?.aid?.grants ?? 0) : 0,
  };
}

// Only a link to GradBuddy itself is ever shown.
export function safeLink(url) {
  try {
    const link = new URL(url);
    const ours = link.hostname === 'gradbuddy.io' || link.hostname.endsWith('.gradbuddy.io');
    return link.protocol === 'https:' && ours ? link.href : null;
  } catch {
    return null;
  }
}

export function readPlan(answer) {
  const borrowed = answer.outcome.kind === 'plan'
    ? answer.result?.total_borrowed
    : answer.outcome.borrowed_if_funded?.borrowed;
  return {
    kind: answer.explanation.kind, // 'plan', 'no-loans' or 'no-plan'
    title: answer.explanation.title,
    lead: answer.explanation.lead,
    borrowed: borrowed ?? null,
    monthly: answer.model?.view?.first_payment ?? null,
    link: safeLink(answer.link?.url),
    salary: answer.person.starting_income,
    federalRate: answer.person.federal_unsubsidized_rate,
    privateLoan: answer.person.loan_offers?.[0] ?? null,
    share: answer.person.max_dti,
  };
}

const cache = new Map();

// Fetches once per distinct request. Errors come back as plain sentences.
export async function call(path, body, fetcher = fetch) {
  const key = path + JSON.stringify(body ?? '');
  if (cache.has(key)) return cache.get(key);
  let response;
  try {
    response = await fetcher(`${API}${path}`, {
      signal: AbortSignal.timeout(25000),
      ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new Error('Could not reach GradBuddy. Check your connection and try again. Everything else on this page still works.');
  }
  let answer = null;
  try {
    answer = await response.json();
  } catch { /* handled below */ }
  if (response.status === 429) {
    const wait = response.headers.get('retry-after');
    throw new Error(`GradBuddy is getting too many requests. Try again ${wait ? `in ${wait} seconds` : 'in a minute'}.`);
  }
  if (response.status === 400 && answer?.error) throw new Error(`GradBuddy could not use that: ${answer.error}`);
  if (!response.ok || !answer) throw new Error('GradBuddy could not answer just now. Try again in a minute.');
  cache.set(key, answer);
  return answer;
}
