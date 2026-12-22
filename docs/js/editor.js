// The form for typing in offers. It changes the offer objects directly, then calls
// changed() for typing, or restructure(undoLabel) when rows appear or disappear.
import { couldEnd, renewableAwards, MAX_AWARDS, MAX_OFFERS } from './core.js';
import { MAX_AMOUNT, MAX_LINES } from './share.js';
import { el } from './dom.js';

const TYPE_NAMES = {
  grant: 'Grant or scholarship', work: 'Work-study', federal: 'Federal loan', private: 'Private or parent loan',
};
const HOPE = 'https://www.gafutures.org/hope-state-aid-programs/hope-zell-miller-scholarships/';
// Renewal rules as gafutures.org gave them on December 22, 2026. No amounts: those vary.
export const GEORGIA = {
  hope: { name: 'HOPE Scholarship', gpa: '3.0', link: `${HOPE}hope-scholarship/academic-eligibility-in-college/` },
  zell: { name: 'Zell Miller Scholarship', gpa: '3.3', link: `${HOPE}zell-miller-scholarship/academic-eligibility-in-college/` },
};

let counter = 0;
export const newId = () => `n${Date.now().toString(36)}-${counter++}`;
export const newLine = (extra = {}) => ({
  id: newId(), name: 'New award', type: 'grant', amount: 0, renews: true, upTo: 4, condition: '', ...extra,
});
export const newOffer = (number, years) => ({
  name: `College ${number}`, years, tuition: 0, housing: 0, other: 0, lines: [newLine({ name: 'Scholarship' })],
});

const toAmount = (text) => Math.min(MAX_AMOUNT, Math.max(0, Math.round(Number(text) || 0)));

function field(label, control, extraClass = '') {
  return el('label', { class: `field ${extraClass}` }, el('span', {}, label), control);
}
function textInput(value, maxlength, onInput) {
  const input = el('input', { type: 'text', maxlength: String(maxlength), autocomplete: 'off' });
  input.value = value;
  input.addEventListener('input', () => onInput(input.value));
  return input;
}
function moneyInput(value, onInput) {
  const input = el('input', { type: 'number', min: '0', max: String(MAX_AMOUNT), step: '1', inputmode: 'numeric', autocomplete: 'off' });
  input.value = value || '';
  input.placeholder = '0';
  input.addEventListener('input', () => onInput(toAmount(input.value)));
  return input;
}
function checkbox(label, checked, onChange) {
  const input = el('input', { type: 'checkbox' });
  input.checked = checked;
  input.addEventListener('change', () => onChange(input.checked, input));
  return { input, node: el('label', { class: 'check' }, input, el('span', {}, label)) };
}
function button(label, onClick, extra = {}) {
  const node = el('button', { type: 'button', ...extra }, label);
  node.addEventListener('click', onClick);
  return node;
}

export function buildEditor(root, { getOffers, changed, restructure, say }) {
  const tooMany = (offer, line) => line.type === 'grant' && line.renews
    && renewableAwards(offer).filter((l) => l !== line).length >= MAX_AWARDS;

  function lineRow(offer, line) {
    const award = line.type === 'grant';
    const could = checkbox('Could end', couldEnd(line), (on) => { line.couldEnd = on; changed(); });
    const type = el('select', {}, ...Object.entries(TYPE_NAMES).map(([v, n]) => el('option', { value: v }, n)));
    type.value = line.type;
    type.addEventListener('change', () => {
      const before = line.type;
      line.type = type.value;
      if (tooMany(offer, line)) {
        line.type = before;
        say(`An offer can have ${MAX_AWARDS} renewing grants at most.`);
      }
      restructure();
    });
    const renews = checkbox('Every year', line.renews, (on, input) => {
      line.renews = on;
      if (tooMany(offer, line)) {
        line.renews = false;
        input.checked = false;
        say(`An offer can have ${MAX_AWARDS} renewing grants at most.`);
      }
      restructure();
    });
    const row = el('div', { class: 'line' },
      field('Name', textInput(line.name, 60, (v) => { line.name = v; changed(); }), 'wide'),
      field('Type', type),
      field(line.renews ? 'Dollars a year' : 'Dollars', moneyInput(line.amount, (v) => { line.amount = v; changed(); })),
      renews.node);
    if (award && line.renews) {
      row.append(field('Condition to keep it', textInput(line.condition ?? '', 100, (v) => {
        line.condition = v;
        could.input.checked = couldEnd(line);
        changed();
      }), 'wide'), could.node);
    }
    if (line.renews && offer.years === 5) {
      row.append(checkbox('Also paid in year five', line.upTo === 5, (on) => { line.upTo = on ? 5 : 4; changed(); }).node);
    }
    row.append(button('Remove', () => {
      offer.lines = offer.lines.filter((l) => l !== line);
      restructure(`Removed ${line.name || 'a line'}.`);
    }, { class: 'quiet', 'aria-label': `Remove ${line.name || 'line'} from ${offer.name}` }));
    return row;
  }

  function addLine(offer, extra) {
    if (offer.lines.length >= MAX_LINES) return say(`An offer can have ${MAX_LINES} lines at most.`);
    const line = newLine(extra);
    if (tooMany(offer, line)) line.renews = false;
    offer.lines.push(line);
    restructure();
  }

  function offerForm(offer, index) {
    const price = (key, label) => field(label, moneyInput(offer[key], (v) => {
      offer[key] = v;
      delete offer.estimated;
      changed();
    }));
    const legend = el('legend', {}, offer.name || `College ${index + 1}`);
    const form = el('fieldset', { class: 'offer-form' }, legend,
      field('College name', textInput(offer.name, 60, (v) => {
        offer.name = v || `College ${index + 1}`;
        legend.textContent = offer.name;
        changed();
      }), 'wide'),
      el('div', { class: 'prices' },
        price('tuition', 'Tuition and fees a year'),
        price('housing', 'Housing and food a year'),
        price('other', 'Other costs a year')),
      el('h3', {}, 'Lines on the offer'),
      ...offer.lines.map((line) => lineRow(offer, line)),
      el('div', { class: 'row-actions' },
        button('Add a line', () => addLine(offer)),
        button('Add HOPE (Georgia)', () => addLine(offer, georgiaLine(GEORGIA.hope))),
        button('Add Zell Miller (Georgia)', () => addLine(offer, georgiaLine(GEORGIA.zell)))));
    if (getOffers().length > 2) {
      form.append(button(`Remove ${offer.name}`, () => {
        getOffers().splice(index, 1);
        restructure(`Removed ${offer.name}.`);
      }, { class: 'quiet' }));
    }
    return form;
  }

  function render() {
    const offers = getOffers();
    const years = offers[0].years ?? 4;
    const length = el('fieldset', { class: 'length' }, el('legend', {}, 'Years to earn the degree'),
      ...[4, 5].map((n) => {
        const input = el('input', { type: 'radio', name: 'years', value: String(n) });
        input.checked = n === years;
        input.addEventListener('change', () => {
          for (const o of getOffers()) o.years = n;
          restructure();
        });
        return el('label', { class: 'check' }, input, el('span', {}, `${n} years`));
      }));
    const actions = el('div', { class: 'row-actions' });
    if (offers.length < MAX_OFFERS) {
      actions.append(button('Add another offer', () => {
        offers.push(newOffer(offers.length + 1, years));
        restructure();
      }));
    }
    root.replaceChildren(length, el('div', { class: 'offer-forms' }, ...offers.map(offerForm)), actions,
      el('p', { class: 'small' },
        'Georgia rules as read on December 22, 2026: ',
        el('a', { href: GEORGIA.hope.link }, 'HOPE needs a 3.0 GPA at each checkpoint'),
        ' and ',
        el('a', { href: GEORGIA.zell.link }, 'Zell Miller needs a 3.3'),
        '. The checkpoints are 30, 60 and 90 attempted semester hours and the end of spring. Type in your own amount. This page does not model regaining an award, moving from Zell Miller to HOPE, the three-term checkpoint, or the hours limit.'));
  }

  return { render };
}

function georgiaLine(rule) {
  return { name: rule.name, condition: `a ${rule.gpa} HOPE GPA at 30, 60 and 90 hours and each spring` };
}
