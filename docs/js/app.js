import {
  breakEven, combinedFlip, countScenarios, couldEnd, renewableAwards, renewalFloor, smallestFlips, RATES,
} from './core.js';
import { exampleOffers, EXAMPLE_RATE } from './example.js';
import { buildPicture } from './picture.js';
import { buildEditor, newLine, newOffer } from './editor.js';
import { buildLoans } from './loans.js';
import { decodeShare, encodeShare } from './share.js';
import { questionList, questionsAsText } from './questions.js';
import {
  combinedSentence, flipSentence, headline, percent, priceSentence, unpriced, yearOneNote, verdict,
  money, offerSummary, lostAwards,
} from './words.js';
import { el } from './dom.js';

const $ = (id) => document.getElementById(id);
const state = { offers: exampleOffers(), rate: EXAMPLE_RATE, ends: {} };
let picture;
let flips = [];
let undo = null; // offers as they were before the last removal or reset

const NOTES = {
  example: 'This is an invented example. Both colleges and every dollar figure are made up.',
  yours: 'These are the figures you typed. They stay in this browser tab unless you ask GradBuddy.',
  link: 'These figures came from a shared link. Check them against the real offers.',
  badLink: 'That link is damaged, so the invented example is shown. Both colleges and every figure are made up.',
};
// While any offer still carries an example college's name, say it is invented.
const INVENTED = exampleOffers().map((o) => o.name);
function note(which) {
  let text = NOTES[which];
  if (which !== 'example' && which !== 'badLink' && state.offers.some((o) => INVENTED.includes(o.name))) {
    const warning = 'This page still includes invented example offers. Replace them with your own.';
    text = which === 'link' ? `${text} ${warning}` : warning;
  }
  $('invented').textContent = text;
}

// ---------- the picture and the answer ----------

function render() {
  const { offers, rate, ends } = state;
  picture.update(rate, ends);
  const words = headline(offers, rate, ends, flips);
  $('answer').textContent = words.main;
  $('dock').textContent = verdict(offers, rate, ends);
  $('answer-if').textContent = words.second;
  $('answer-year-one').textContent = yearOneNote(offers, rate, ends);
  $('reset').hidden = !lostAwards(offers, ends).length;
  loans.refresh();
}

function renderPicture() {
  state.ends = {};
  picture = buildPicture($('picture'), state.offers, {
    onEnds(award, years) {
      state.ends = { ...state.ends, [award]: years };
      render();
    },
    onNotice(text) {
      $('answer-year-one').textContent = text;
      $('dock').textContent = text; // the headline may be scrolled out of sight
    },
  });
}

// ---------- what would flip this ----------

// One line of the flip list, with a button that sets the picture to that scenario.
function flipItem(sentence, ends, rate) {
  const item = el('li', {}, el('p', {}, sentence));
  if (!ends) return item;
  const button = el('button', { type: 'button' }, 'Show it in the picture');
  button.addEventListener('click', () => {
    state.ends = { ...ends };
    if (rate !== undefined) {
      $('rate').value = rate * 100;
      setRate(rate);
      state.ends = { ...ends };
    }
    render();
    $('picture').scrollIntoView({ block: 'start' });
    $('picture').focus({ preventScroll: true });
  });
  item.append(button);
  return item;
}

// This comparison always starts from the original letters. It never edits them.
function renderRenewal(scenario) {
  $('renewal').hidden = !scenario;
  if (!scenario) return;
  const { winner, rival, grant, until, minimum, target, choices } = scenario;
  const period = until === 2 ? 'year two' : `years 2 through ${until}`;
  const name = winner.name || 'The lower-cost offer', other = rival.name || 'The other offer';
  $('renewal-rule').textContent = `Keep the full ${money(grant.amount)} from ${name}’s ${grant.name || 'grant'} in year one. `
    + `How much would it need to pay each year in ${period} for ${name} to stay cheaper? All other awards stay as written.`;
  const group = $('renewal-choices');
  const dollars = value => value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  function show(choice) {
    for (const node of group.children) node.setAttribute('aria-pressed', String(+node.dataset.amount === choice.amount));
    const call = choice.tie ? 'A tie within 50 cents.' :
      `${choice.gap > 0 ? name : other} costs ${dollars(Math.abs(choice.gap))} less.`;
    $('renewal-result').replaceChildren(el('strong', {}, call),
      ` Over the degree, ${name} costs ${dollars(choice.total)} and ${other} costs ${dollars(target)}. `
      + `The smallest whole-dollar renewal that keeps ${name} ahead is ${money(minimum)}.`);
  }
  group.replaceChildren(...choices.map(choice => {
    const button = el('button', { type: 'button', 'data-amount': choice.amount }, money(choice.amount));
    button.addEventListener('click', () => show(choice));
    return button;
  }));
  show(choices[1]);
}

// Measured from the offers as written, so it only changes with the offers or the
// price increase, not while an award is dragged.
function renderFlips() {
  const { offers, rate } = state;
  if (unpriced(offers)) {
    renderRenewal(null);
    flips = [];
    $('flip-basis').textContent = 'Type in each offer’s prices first.';
    $('flip-list').replaceChildren();
    $('flip-price').textContent = '';
    return;
  }
  const found = smallestFlips(offers, rate);
  renderRenewal(renewalFloor(offers, rate));
  flips = found.flips;
  $('flip-basis').textContent = `Starting from the offers as written, with prices rising ${percent(rate)} a year, `
    + (flips.length ? 'these are the smallest changes that make a different offer cheapest:'
      : found.base.tie ? 'the two cheapest offers are tied.' : 'no lost award alone makes a different offer cheapest.');

  const entries = flips.slice(0, 6).map((flip) => flipItem(flipSentence(offers, flip), flip.ends));
  if (flips.length > 6) entries.push(el('li', {}, el('p', {}, `And ${flips.length - 6} more that take away more money.`)));
  const combined = combinedFlip(offers, rate);
  if (combined) {
    // The slider moves in half points, so step just past the break-even.
    const step = (combined.above ? Math.ceil(combined.rate * 200) : Math.floor(combined.rate * 200)) / 200;
    const reachable = step >= 0 && step <= RATES.at(-1);
    entries.push(flipItem(combinedSentence(offers, rate, combined), reachable ? combined.ends : null, step));
  }
  $('flip-list').replaceChildren(...entries);
  $('flip-price').textContent = priceSentence(offers, breakEven(offers));
}

function renderShares() {
  const { offers } = state;
  const every = $('every').checked;
  if (unpriced(offers)) {
    $('shares').replaceChildren();
    $('share-note').textContent = '';
    return;
  }
  const { wins, ties, scenarios } = countScenarios(offers, { every });
  const count = (n) => n.toLocaleString('en-US');
  const rows = offers.map((o, i) => [`${o.name} cheapest`, wins[i]]);
  if (ties) rows.push(['Tied', ties]);
  $('shares').replaceChildren(...rows.map(([name, n]) => {
    const bar = el('span', { 'aria-hidden': 'true' });
    bar.style.width = `${(n / scenarios) * 100}%`;
    return el('div', { class: 'share' }, el('p', {}, `${name}: ${count(n)} of ${count(scenarios)}`), bar);
  }));
  const varied = offers.flatMap((o) => renewableAwards(o).filter((a) => every || couldEnd(a)).map((a) => a.name));
  $('share-note').textContent = `Checked ${count(scenarios)} ${scenarios === 1 ? 'scenario' : 'scenarios'}: `
    + `${varied.length ? `each of these kept or ending in a later year (${varied.join(', ')})` : 'no award is marked as one that could end'}, `
    + `at ${RATES.length} price increases from ${percent(RATES[0])} to ${percent(RATES.at(-1))}. `
    + 'This is a count of scenarios, not the chance of any of them happening. Nobody knows that.';
}

// ---------- questions ----------

function renderQuestions() {
  $('question-list').replaceChildren(...questionList(state.offers).map((group) => el('section', {},
    el('h3', {}, group.heading), el('ul', {}, ...group.questions.map((q) => el('li', {}, q))))));
  $('print-summary').replaceChildren(
    el('p', {}, `${verdict(state.offers, state.rate)} Prices assumed to rise ${percent(state.rate)} a year.`),
    el('ul', {}, ...state.offers.map((o) => {
      const s = offerSummary(o, state.rate, {});
      return el('li', {}, `${o.name}: ${s.net} after free money, every award kept. ${s.split}`);
    })),
  );
}

// ---------- changing the offers ----------

function rebuild() {
  renderPicture();
  renderFlips();
  renderShares();
  renderQuestions();
  render();
}

// Typing rebuilds after a short pause, so a half-typed figure is not redrawn each key.
let pause;
function changed() {
  note('yours');
  $('share-out').value = '';
  $('share-out').hidden = true;
  clearTimeout(pause);
  pause = setTimeout(rebuild, 250);
}

let saved = JSON.stringify(state.offers);
const remember = () => { saved = JSON.stringify(state.offers); };

function offerUndo(label) {
  undo = label ? saved : null;
  $('undo').hidden = !undo;
  $('undo-text').textContent = label ?? '';
}

const editor = buildEditor($('editor'), {
  getOffers: () => state.offers,
  changed() {
    offerUndo();
    changed();
    remember();
  },
  restructure(label) {
    offerUndo(label);
    remember();
    editor.render();
    changed();
  },
  say(text) { $('editor-status').textContent = text; },
});

function load(offers, rate, source, label) {
  offerUndo(label); // uses the offers as they are now
  state.offers = offers;
  state.rate = rate;
  $('rate').value = rate * 100;
  $('rate-out').textContent = percent(rate);
  note(source);
  remember();
  editor.render();
  rebuild();
}

$('undo-button').addEventListener('click', () => {
  if (!undo) return;
  load(JSON.parse(undo), state.rate, 'yours');
});
$('blank').addEventListener('click', () => {
  load([newOffer(1, 4), newOffer(2, 4)], state.rate, 'yours', 'Cleared the offers.');
});
$('example').addEventListener('click', () => {
  history.replaceState(null, '', location.pathname);
  load(exampleOffers(), EXAMPLE_RATE, 'example', 'Loaded the example.');
});

// ---------- GradBuddy ----------

const loans = buildLoans({
  getState: () => state,
  onPrefill(index, found) {
    const offers = JSON.parse(saved);
    const offer = offers[index];
    const examples = exampleOffers();
    // An untouched invented offer must not lend its awards to a real college.
    if (examples.some((e) => e.name === offer.name)) offer.lines = [];
    Object.assign(offer, {
      name: found.college.slice(0, 60), tuition: found.tuition, housing: found.housing, other: found.other, estimated: true,
    });
    if (found.grant) offer.lines = [...offer.lines, newLine({ name: 'GradBuddy grant estimate', amount: found.grant })].slice(-12);
    load(offers, state.rate, 'yours', `Replaced offer ${index + 1} with GradBuddy’s estimates.`);
  },
});

// ---------- the rest of the controls ----------

function setRate(rate) {
  state.rate = rate;
  $('rate-out').textContent = percent(rate);
  renderFlips();
  renderQuestions();
  render();
}
$('rate').addEventListener('input', (event) => setRate(Number(event.target.value) / 100));
$('every').addEventListener('change', renderShares);
$('reset').addEventListener('click', () => {
  state.ends = {};
  render();
  $('picture').focus({ preventScroll: true });
});

async function copy(text, said) {
  try {
    await navigator.clipboard.writeText(text);
    said.textContent = 'Copied.';
  } catch {
    said.textContent = 'Your browser blocked copying. Select the text and copy it yourself.';
  }
}
$('copy-questions').addEventListener('click', () => copy(questionsAsText(questionList(state.offers)), $('questions-status')));
$('print').addEventListener('click', () => window.print());
$('share').addEventListener('click', () => {
  const link = location.href.split('#')[0] + encodeShare(state);
  $('share-out').value = link;
  $('share-out').hidden = false;
  $('share-out').select();
  copy(link, $('share-status'));
});

const seen = { answer: true, picture: false };
const watch = new IntersectionObserver((entries) => {
  for (const entry of entries) seen[entry.target.dataset.watch] = entry.isIntersecting;
  $('dock').hidden = seen.answer || !seen.picture;
});
for (const [name, node] of [['answer', $('answer')], ['picture', $('picture')]]) {
  node.dataset.watch = name;
  watch.observe(node);
}

function start() {
  const shared = decodeShare(location.hash);
  if (shared) load(shared.offers, shared.rate, 'link');
  else load(exampleOffers(), EXAMPLE_RATE, location.hash.startsWith('#o=') ? 'badLink' : 'example');
}
window.addEventListener('hashchange', () => { if (location.hash.startsWith('#o=')) start(); });
start();
document.documentElement.dataset.ready = 'true';
