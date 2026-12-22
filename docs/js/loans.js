// The GradBuddy panel: pick a real college, then either fill in its estimated prices
// or ask for a loan plan for the scenario now in the picture.
import { call, planRequest, prefillRequest, readPlan, readPrefill } from './gradbuddy.js';
import { lostAwards, money, percent, theAward, yearWord } from './words.js';
import { yearsOf } from './core.js';

const STATES = 'AL AK AZ AR CA CO CT DC DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA PR RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');

export function buildLoans({ getState, onPrefill }) {
  const $ = (id) => document.getElementById(id);
  const offerSelect = $('gb-offer');
  const stateSelect = $('gb-state');
  const collegeSelect = $('gb-college');
  const majorSelect = $('gb-major');
  const status = $('gb-status');
  const result = $('gb-result');

  const option = (value, text) => {
    const node = document.createElement('option');
    node.value = value;
    node.textContent = text;
    return node;
  };
  const fill = (select, placeholder, items) => {
    select.replaceChildren(option('', placeholder), ...items.map(([v, t]) => option(v, t)));
    select.disabled = !items.length;
  };
  stateSelect.replaceChildren(option('', 'Choose a state'), ...STATES.map((s) => option(s, s)));

  const offer = () => getState().offers[Number(offerSelect.value)];
  const income = () => ($('gb-income').value === '' ? null : Math.max(0, Math.round(Number($('gb-income').value))));
  const request = () => planRequest({
    offer: offer(), rate: getState().rate, ends: getState().ends,
    college: collegeSelect.value, major: majorSelect.value, state: stateSelect.value,
    subsidized: $('gb-subsidized').checked,
    parent: Math.max(0, Math.round(Number($('gb-parent').value) || 0)),
  });

  // Shows exactly what a button would send, before it is pressed.
  function preview() {
    const ready = collegeSelect.value && stateSelect.value;
    $('gb-plan').disabled = !ready || !majorSelect.value;
    $('gb-prefill').disabled = !ready;
    if (!ready) {
      $('gb-sends').textContent = 'Pick a state and a college first.';
      return;
    }
    const plan = majorSelect.value ? JSON.stringify(request().body, null, 1) : '(pick a major to see the plan request)';
    const prices = JSON.stringify(prefillRequest({ college: collegeSelect.value, state: stateSelect.value, income: income() }), null, 1);
    $('gb-sends').textContent = `Loan plan:\n${plan}\n\nPrice estimate:\n${prices}`;
  }

  function clear() {
    result.replaceChildren();
    status.textContent = '';
    preview();
  }

  async function work(message, job) {
    result.replaceChildren();
    status.textContent = message;
    try {
      status.textContent = await job() ?? '';
    } catch (error) {
      status.textContent = error.message;
    }
  }

  // Lists are asked for only once the student opens the list above them.
  stateSelect.addEventListener('change', () => {
    fill(collegeSelect, 'Choose a college', []);
    fill(majorSelect, 'Choose a major', []);
    clear();
    const state = stateSelect.value;
    if (!state) return;
    work('Loading colleges from GradBuddy…', async () => {
      const colleges = await call(`/colleges?state=${state}`);
      if (stateSelect.value !== state) return;
      fill(collegeSelect, 'Choose a college', colleges.filter((c) => c.degrees.includes('bachelors'))
        .map((c) => [c.unit_id, c.name]).sort((a, b) => a[1].localeCompare(b[1])));
      preview();
    });
  });
  collegeSelect.addEventListener('change', () => {
    fill(majorSelect, 'Choose a major', []);
    clear();
    const college = collegeSelect.value;
    if (!college) return;
    work('Loading majors from GradBuddy…', async () => {
      const { majors } = await call(`/colleges/${encodeURIComponent(college)}/majors?degree_type=bachelors&view=families`);
      if (collegeSelect.value !== college) return;
      fill(majorSelect, 'Choose a major', majors.map((m) => [m.cip_code, m.name]));
      preview();
    });
  });
  for (const node of [majorSelect, offerSelect, $('gb-subsidized'), $('gb-parent'), $('gb-income')]) {
    node.addEventListener('input', clear);
  }

  $('gb-prefill').addEventListener('click', () => work('Asking GradBuddy for this college’s prices…', async () => {
    const withGrant = income() !== null;
    const target = offer();
    const answer = await call('/plan', prefillRequest({ college: collegeSelect.value, state: stateSelect.value, income: income() }));
    const found = readPrefill(answer, withGrant);
    onPrefill(Number(offerSelect.value), found);
    return `Filled in ${target.name} with GradBuddy’s estimated yearly prices for ${found.college}: tuition and fees ${money(found.tuition)}, `
      + `housing and food ${money(found.housing)}, other ${money(found.other)}`
      + (found.grant ? `, and an estimated grant of ${money(found.grant)}. GradBuddy grows that grant with prices; this page keeps it flat.` : '.');
  }));

  $('gb-plan').addEventListener('click', () => work('Asking GradBuddy for a loan plan…', async () => {
    const current = offer();
    const made = request();
    const answer = await call('/plan', made.body);
    if (JSON.stringify(request().body) !== JSON.stringify(made.body)) return 'The picture changed while GradBuddy was answering. Press the button again.';
    show(current, made, readPlan(answer));
  }));

  function show(current, made, plan) {
    const line = (text, className) => {
      const node = document.createElement('p');
      node.textContent = text;
      if (className) node.className = className;
      return node;
    };
    const lost = lostAwards([current], getState().ends);
    const heading = document.createElement('h3');
    heading.textContent = plan.title;
    const nodes = [
      line(`For ${current.name}${lost.length ? `, with ${lost.map((l) => `${theAward(l.name)} gone from year ${yearWord(l.beforeYear)}`).join(' and ')}` : ', with every award kept'}. The words below are GradBuddy’s.`, 'small'),
      heading, line(plan.lead),
    ];
    if (plan.borrowed !== null) nodes.push(line(`${plan.kind === 'no-plan' ? 'You would need to borrow' : 'Total borrowed'}: ${money(plan.borrowed)}.`, 'figure'));
    if (plan.monthly !== null) nodes.push(line(`Suggested first monthly payment: ${money(plan.monthly)}.`, 'figure'));
    if (made.averagedGrants) {
      nodes.push(line('Averaged: GradBuddy cannot take an award that changes partway, so it was given the same total of free money spread evenly over every year. The total is right; the borrowing in each year, the loan mix and the interest can differ.', 'caution'));
    }
    if (made.averagedWork) nodes.push(line('Work-study is also sent as a yearly average.', 'caution'));
    nodes.push(line(`GradBuddy’s assumptions: first-year salary ${money(plan.salary)}, federal rate ${percent(plan.federalRate, 2)}`
      + (plan.privateLoan ? `, a private loan at ${percent(plan.privateLoan.rate, 2)} over ${plan.privateLoan.term_years} years` : '')
      + `, payments up to ${percent(plan.share)} of salary. The loans listed on your offer are not sent; GradBuddy picks its own mix.`, 'small'));
    if (plan.link) {
      const link = document.createElement('a');
      link.href = plan.link;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'Open this plan on GradBuddy';
      const wrap = document.createElement('p');
      wrap.append(link);
      nodes.push(wrap, line('The link carries the college and major you picked and the figures sent. Anyone you give it to can see them.', 'small'));
    }
    result.replaceChildren(...nodes);
  }

  // Called when the offers or the picture change: an old answer no longer applies.
  function refresh() {
    const { offers } = getState();
    const chosen = Number(offerSelect.value) || 0;
    offerSelect.replaceChildren(...offers.map((o, i) => option(String(i), o.name)));
    offerSelect.value = String(Math.min(chosen, offers.length - 1));
    $('gb-years').textContent = `${yearWord(yearsOf(offers[0]))} years`;
    clear();
  }

  return { refresh };
}
