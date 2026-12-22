import { breakEven, combinedFlip, countScenarios, smallestFlips, RATES } from './core.js';
import { exampleOffers, EXAMPLE_RATE } from './example.js';
import { buildPicture } from './picture.js';
import {
  combinedSentence, flipSentence, headline, percent, priceSentence, yearOneNote, verdict,
} from './words.js';

const $ = (id) => document.getElementById(id);
const state = { offers: exampleOffers(), rate: EXAMPLE_RATE, ends: {} };

const picture = buildPicture($('picture'), state.offers, {
  onEnds(award, years) {
    state.ends = { ...state.ends, [award]: years };
    render();
  },
  onNotice(text) {
    $('answer-year-one').textContent = text;
    $('dock').textContent = text; // the headline may be scrolled out of sight
  },
});

// Everything below the picture is measured from the offers as written, so it only
// changes with the offers or the price increase, not while an award is dragged.
let flips = [];

function renderFlips() {
  const { offers, rate } = state;
  const found = smallestFlips(offers, rate);
  flips = found.flips;
  $('flip-basis').textContent = `Starting from the offers as written, with prices rising ${percent(rate)} a year, `
    + (flips.length ? 'these are the smallest changes that make a different offer cheapest:'
      : found.base.tie ? 'the two cheapest offers are tied.' : 'no lost award makes a different offer cheapest.');

  const entries = flips.map((flip) => flipItem(flipSentence(offers, flip), flip.ends));
  const combined = combinedFlip(offers, rate);
  if (combined) {
    // The slider moves in half points, so step just past the break-even.
    const step = (combined.above ? Math.ceil(combined.rate * 200) : Math.floor(combined.rate * 200)) / 200;
    const reachable = step <= RATES.at(-1);
    entries.push(flipItem(combinedSentence(offers, rate, combined), reachable ? combined.ends : null, step));
  }
  $('flip-list').replaceChildren(...entries);

  $('flip-price').textContent = priceSentence(offers, breakEven(offers));
}

// One line of the flip list, with a button that sets the picture to that scenario.
function flipItem(sentence, ends, rate) {
  const item = document.createElement('li');
  const text = document.createElement('p');
  text.textContent = sentence;
  item.append(text);
  if (!ends) return item;
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Show it in the picture';
  button.addEventListener('click', () => {
    state.ends = { ...ends };
    if (rate !== undefined) {
      $('rate').value = rate * 100;
      setRate(rate);
    } else render();
    $('picture').scrollIntoView({ block: 'start' });
    $('picture').focus({ preventScroll: true });
  });
  item.append(button);
  return item;
}

function setRate(rate) {
  state.rate = rate;
  $('rate-out').textContent = percent(rate);
  renderFlips();
  render();
}

function renderShares() {
  const { offers } = state;
  const { wins, ties, scenarios } = countScenarios(offers);
  const rows = offers.map((o, i) => [o.name, wins[i]]);
  if (ties) rows.push(['Tied', ties]);
  $('shares').replaceChildren(...rows.map(([name, count]) => {
    const row = document.createElement('div');
    row.className = 'share';
    const label = document.createElement('p');
    label.textContent = `${name}${name === 'Tied' ? '' : ' cheapest'}: ${count.toLocaleString('en-US')} of ${scenarios.toLocaleString('en-US')}`;
    const bar = document.createElement('span');
    bar.style.width = `${(count / scenarios) * 100}%`;
    bar.setAttribute('aria-hidden', 'true');
    row.append(label, bar);
    return row;
  }));
  $('share-note').textContent = `Checked ${scenarios.toLocaleString('en-US')} scenarios: every renewing award kept, `
    + `or ending before year two, three or four, at ${RATES.length} price increases from ${percent(RATES[0])} to ${percent(RATES.at(-1))}. `
    + 'These are counts, not probabilities. Nobody knows how likely each scenario is.';
}

function render() {
  const { offers, rate, ends } = state;
  picture.update(rate, ends);
  const words = headline(offers, rate, ends, flips);
  $('answer').textContent = words.main;
  $('dock').textContent = verdict(offers, rate, ends);
  $('answer-if').textContent = words.second;
  $('answer-year-one').textContent = yearOneNote(offers, rate, ends);
  $('reset').hidden = !Object.values(ends).some((years) => years < 4);
}

$('rate').addEventListener('input', (event) => setRate(Number(event.target.value) / 100));

$('reset').addEventListener('click', () => {
  state.ends = {};
  render();
  $('picture').focus({ preventScroll: true });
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

// Start from the slider's value: some browsers restore it after a reload.
state.rate = Number($('rate').value) / 100;
$('rate-out').textContent = percent(state.rate);
renderFlips();
renderShares();
render();
document.documentElement.dataset.ready = 'true';
