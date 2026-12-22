// The four-year picture: one plate per offer, four columns per plate, and one
// slider under the columns for each renewing award.
//
// The nodes are built once and then only updated, so a drag keeps its pointer
// capture and the keyboard keeps its focus.
import { firstYearPrice, renewableAwards, yearly, RATES, YEARS } from './core.js';
import { money, short, yearWord, offerSummary } from './words.js';

const PULL_START = 12; // px upward before a press counts as pulling
const PULL_OUT = 36; // px upward before a slab comes out

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'class') node.className = value;
    else node.setAttribute(key, value);
  }
  node.append(...children);
  return node;
}

export const keptText = (years) => (years >= YEARS
  ? 'kept all four years'
  : `kept for ${years} ${years === 1 ? 'year' : 'years'}, gone from year ${yearWord(years + 1)}`);

export function buildPicture(root, offers, { onEnds, onNotice }) {
  root.replaceChildren();
  const parts = offers.map((offer, index) => buildPlate(offer, index));
  root.append(...parts.map((p) => p.plate));

  // One dollar scale for every column, sized for the largest price increase, so
  // columns visibly grow when the increase goes up.
  const scaleTop = 1.07 * Math.max(...offers.map((o) => firstYearPrice(o) * (1 + RATES.at(-1)) ** (YEARS - 1)));
  const pct = (n) => `${(n / scaleTop) * 100}%`;

  function buildPlate(offer, index) {
    const awards = renewableAwards(offer);
    const titleId = `offer-${index}`;
    const net = el('strong', { class: 'net' });
    const split = el('p', { class: 'split' });
    const yearOne = el('p', { class: 'year-one' });
    const columns = [];
    const chart = el('div', { class: 'chart', 'aria-hidden': 'true' });

    for (let i = 0; i < YEARS; i++) {
      const stack = el('div', { class: 'stack' });
      const slabs = new Map();
      const add = (key, kind, data = {}) => {
        const slab = el('div', { class: `slab ${kind}` }, el('span'));
        Object.assign(slab.dataset, data);
        slabs.set(key, slab);
        stack.append(slab);
      };
      // Bottom to top: earned money, renewing awards in a fixed order (so each forms
      // a level band across the years), other free money, then what you pay. A pulled
      // band then sits against the dark block it has become part of.
      add('earned', 'earned');
      awards.forEach((a) => add(a.id, 'free renewing', { award: a.id, year: i + 1 }));
      add('once', 'free once');
      add('rest', 'rest');
      const price = el('span', { class: 'price' });
      stack.append(price);
      chart.append(el('div', { class: 'column' }, stack, el('span', { class: 'year-name' }, `Year ${i + 1}`)));
      columns.push({ slabs, price });
    }

    const rails = awards.map((award) => {
      const id = `${titleId}-${award.id}`;
      const name = el('p', { class: 'award-name', id },
        el('b', {}, award.name), ` ${money(award.amount)} a year`);
      if (award.condition) name.append(el('span', { class: 'condition' }, `Needs ${award.condition}`));
      const segments = Array.from({ length: YEARS }, (_, i) => el('span', { class: 'segment', 'data-year': i + 1 }));
      const handle = el('span', { class: 'handle', 'aria-hidden': 'true' });
      const rail = el('div', {
        class: 'rail', role: 'slider', tabindex: '0', 'aria-labelledby': id,
        'aria-valuemin': '1', 'aria-valuemax': String(YEARS), 'aria-describedby': 'how', 'data-award': award.id,
      }, ...segments, handle);
      return { award, rail, segments, row: el('div', { class: 'award' }, name, rail) };
    });

    const loans = offer.lines.filter((l) => l.type === 'federal' || l.type === 'private');
    const loanTotal = loans.reduce((n, l) => n + l.amount * (l.renews ? YEARS : 1), 0);
    const others = offer.lines.filter((l) => l.type === 'grant' && !l.renews);
    const notes = el('div', { class: 'plate-notes' });
    for (const g of others) notes.append(el('p', {}, `${g.name}: ${money(g.amount)}, year one only.`));
    if (loanTotal) {
      notes.append(el('p', {}, `The offer lists ${money(loanTotal)} in loans over four years. A loan is not a discount: you repay it with interest.`));
    }
    if (offer.lines.filter((l) => l.type === 'grant').reduce((n, l) => n + l.amount, 0) > firstYearPrice(offer)) {
      notes.append(el('p', { class: 'warning' }, 'This offer’s free money is more than its year-one price. Check the figures. Free money is counted only up to that price.'));
    }

    // A table ignores a 1px width, so the wrapper is what hides it.
    const table = el('table');
    const plate = el('section', { class: 'plate', 'aria-labelledby': titleId },
      el('div', { class: 'plate-head' },
        el('h2', { id: titleId }, offer.name),
        el('p', { class: 'total' }, net, ' after free money, four years'),
        split, yearOne),
      chart, ...rails.map((r) => r.row), notes,
      el('div', { class: 'visually-hidden' }, table));

    wire(plate, chart, rails);
    return { plate, offer, awards, columns, rails, net, split, yearOne, table };
  }

  let ends = {};
  const kept = (id) => ends[id] ?? YEARS;

  function set(award, years) {
    const value = Math.min(YEARS, Math.max(1, years));
    if (value !== kept(award)) onEnds(award, value);
  }

  // Tapping a year pulls the award from that year on; tapping a pulled year
  // brings it back through that year. Year one is what the offer promises.
  function tap(award, year) {
    if (kept(award) >= year) {
      if (year === 1) onNotice('Year one comes with the offer. Pick year two, three or four.');
      else set(award, year - 1);
    } else set(award, year);
  }

  function wire(plate, chart, rails) {
    let drag = null;
    const columnAt = (x, box) => Math.min(YEARS, Math.max(1, Math.floor(((x - box.left) / box.width) * YEARS) + 1));

    const finish = (event, commitTap) => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      // Pressing the handle and letting go changes nothing.
      if (commitTap && !drag.mode && !drag.handle) tap(drag.award, drag.year);
      drag.slab?.style.removeProperty('transform');
      drag.slab?.classList.remove('lifting');
      drag = null;
    };

    plate.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      const slab = event.target.closest('.slab.renewing');
      const rail = event.target.closest('.rail');
      if (!slab && !rail) return;
      const box = (rail ?? chart).getBoundingClientRect();
      drag = {
        pointerId: event.pointerId,
        award: (slab ?? rail).dataset.award,
        year: slab ? Number(slab.dataset.year) : columnAt(event.clientX, box),
        slab, box, x: event.clientX, y: event.clientY, mode: null,
        handle: Boolean(event.target.closest('.handle')),
      };
      plate.setPointerCapture(event.pointerId);
      rails.find((r) => r.award.id === drag.award).rail.focus({ preventScroll: true, focusVisible: false });
      event.preventDefault();
    });

    plate.addEventListener('pointermove', (event) => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!drag.mode) {
        // Upward with a mouse or pen lifts the slab out. Touch keeps vertical
        // movement for scrolling. A sweep starts only on reaching another column,
        // so a shaky tap is still a tap.
        if (drag.slab && event.pointerType !== 'touch' && -dy >= PULL_START && -dy > Math.abs(dx)) drag.mode = 'pull';
        else if (columnAt(event.clientX, drag.box) !== columnAt(drag.x, drag.box)) drag.mode = 'sweep';
        else return;
      }
      if (drag.mode === 'sweep') set(drag.award, columnAt(event.clientX, drag.box));
      else {
        drag.slab.classList.add('lifting');
        drag.slab.style.transform = `translateY(${Math.max(-90, Math.min(0, dy))}px)`;
      }
    });

    plate.addEventListener('pointerup', (event) => {
      if (drag?.mode === 'pull' && drag.y - event.clientY >= PULL_OUT) tap(drag.award, drag.year);
      finish(event, true);
    });
    plate.addEventListener('pointercancel', (event) => finish(event, false));

    for (const { award, rail } of rails) {
      rail.addEventListener('keydown', (event) => {
        const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: -YEARS, End: YEARS }[event.key];
        if (!step) return;
        event.preventDefault();
        set(award.id, kept(award.id) + step);
      });
    }
  }

  function update(rate, nextEnds) {
    ends = nextEnds;
    for (const part of parts) {
      const { offer, awards, columns, rails } = part;
      const rows = yearly(offer, rate, ends);
      const summary = offerSummary(offer, rate, ends);
      part.net.textContent = summary.net;
      part.split.textContent = summary.split;
      part.yearOne.textContent = `Year one alone: ${summary.yearOne}`;

      rows.forEach((row, i) => {
        const { slabs, price } = columns[i];
        let bottom = 0;
        let free = row.free; // awards fill the free money in order
        const place = (key, value, label) => {
          const slab = slabs.get(key);
          slab.style.bottom = pct(bottom);
          slab.style.height = pct(value);
          slab.hidden = value <= 0;
          slab.firstChild.textContent = label ?? short(value);
          slab.dataset.size = value / scaleTop > 0.05 ? 'room' : 'thin';
          bottom += value;
        };
        let lost = 0;
        place('earned', row.earned);
        for (const award of awards) {
          const here = i < kept(award.id);
          const value = here ? Math.min(award.amount, free) : award.amount;
          if (here) free -= value; else lost += value;
          slabs.get(award.id).classList.toggle('lost', !here);
          place(award.id, value, here ? undefined : `−${short(award.amount)}`);
        }
        place('once', free);
        // A pulled band is money you now pay, so it is not drawn twice.
        place('rest', Math.max(0, row.rest - lost), short(row.rest));
        price.textContent = short(row.price);
        price.style.bottom = pct(bottom);
      });

      for (const { award, rail, segments } of rails) {
        const years = kept(award.id);
        rail.setAttribute('aria-valuenow', years);
        rail.setAttribute('aria-valuetext', keptText(years));
        rail.style.setProperty('--kept', years);
        segments.forEach((s, i) => {
          s.classList.toggle('lost', i >= years);
          s.textContent = i < years ? `Y${i + 1}` : 'gone';
        });
      }

      part.table.replaceChildren(
        el('caption', {}, `${offer.name}, year by year`),
        el('thead', {}, el('tr', {}, ...['Year', 'Price', 'Free money', 'Earned by working', 'To pay or borrow']
          .map((h) => el('th', { scope: 'col' }, h)))),
        el('tbody', {}, ...rows.map((r) => el('tr', {}, el('th', { scope: 'row' }, String(r.year)),
          ...[r.price, r.free, r.earned, r.rest].map((n) => el('td', {}, money(n)))))),
      );
    }
  }

  return { update };
}
