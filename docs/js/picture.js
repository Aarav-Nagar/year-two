// The four- or five-year picture: one plate per offer, one column per year, and one
// slider under the columns for each renewing award.
//
// The nodes are built once and then only updated, so a drag keeps its pointer
// capture and the keyboard keeps its focus.
import {
  bands, couldEnd, firstYearPrice, paysFor, renewableAwards, yearsOf, RATES,
} from './core.js';
import { money, short, yearWord, offerSummary } from './words.js';
import { el } from './dom.js';

const PULL_START = 12; // px upward before a press counts as pulling
const PULL_OUT = 36; // px upward before a block comes out

export const keptText = (years, most) => (years >= most
  ? `kept all ${yearWord(most)} years`
  : `kept for ${yearWord(years)} ${years === 1 ? 'year' : 'years'}, gone from year ${yearWord(years + 1)}`);

export function buildPicture(root, offers, { onEnds, onNotice }) {
  root.replaceChildren();
  const years = yearsOf(offers[0]);
  const parts = offers.map((offer, index) => buildPlate(offer, index));
  root.append(...parts.map((p) => p.plate));
  root.style.setProperty('--years', years);

  // One dollar scale for every column, sized for the largest price increase, so
  // columns visibly grow when the increase goes up.
  const scaleTop = 1.07 * Math.max(1, ...offers.map((o) => firstYearPrice(o) * (1 + RATES.at(-1)) ** (years - 1)));
  const pct = (n) => `${(n / scaleTop) * 100}%`;

  function buildPlate(offer, index) {
    // Awards that could end come first under the columns.
    const awards = renewableAwards(offer).sort((a, b) => couldEnd(b) - couldEnd(a));
    const titleId = `offer-${index}`;
    const net = el('strong', { class: 'net' });
    const split = el('span');
    const yearOne = el('span');
    const limits = el('div', { class: 'limits' });
    const chart = el('div', { class: 'chart', 'aria-hidden': 'true' });
    const columns = [];
    for (let i = 0; i < years; i++) {
      const stack = el('div', { class: 'stack' });
      const price = el('span', { class: 'price' });
      stack.append(price);
      chart.append(el('div', { class: 'column' }, stack, el('span', { class: 'year-name' }, `Year ${i + 1}`)));
      columns.push({ stack, price, slabs: new Map() });
    }

    const rails = awards.map((award) => {
      const id = `${titleId}-${award.id}`;
      const name = el('p', { class: 'award-name', id }, el('b', {}, award.name), ` ${money(award.amount)} a year`);
      if (couldEnd(award)) {
        name.append(el('span', { class: 'condition' }, award.condition ? `Needs ${award.condition}` : 'Could end'));
      }
      const most = paysFor(award, years);
      const segments = Array.from({ length: years }, (_, i) => el('span', { class: 'segment', 'data-year': i + 1 }));
      const handle = el('span', { class: 'handle', 'aria-hidden': 'true' });
      const rail = el('div', {
        class: 'rail', role: 'slider', tabindex: '0', 'aria-labelledby': id,
        'aria-valuemin': '1', 'aria-valuemax': String(most), 'aria-describedby': 'how', 'data-award': award.id,
      }, ...segments, handle);
      return { award, most, rail, segments, row: el('div', { class: 'award' }, name, rail) };
    });

    const notes = el('div', { class: 'plate-notes' });
    for (const g of offer.lines.filter((l) => l.type === 'grant' && !l.renews)) {
      notes.append(el('p', {}, `${g.name}: ${money(g.amount)}, year one only.`));
    }
    const loanTotal = offer.lines.filter((l) => l.type === 'federal' || l.type === 'private')
      .reduce((n, l) => n + l.amount * paysFor(l, years), 0);
    if (loanTotal) {
      notes.append(el('p', {}, `The offer lists ${money(loanTotal)} in loans over ${yearWord(years)} years. A loan is not a discount: you repay it with interest.`));
    }
    if (offer.estimated) notes.append(el('p', {}, 'Prices are GradBuddy estimates, not a college’s offer.'));

    const table = el('table');
    const plate = el('section', { class: 'plate', 'aria-labelledby': titleId },
      el('div', { class: 'plate-head' },
        el('h2', { id: titleId }, offer.name),
        el('p', { class: 'total' }, net, ` after free money, ${yearWord(years)} years`),
        el('p', { class: 'split' }, split, ' ', yearOne)),
      chart, ...rails.map((r) => r.row), limits, notes,
      // A table ignores a 1px width, so the wrapper is what hides it.
      el('div', { class: 'visually-hidden' }, table));

    wire(plate, chart, rails);
    return { plate, offer, columns, rails, net, split, yearOne, limits, table };
  }

  let ends = {};
  let most = {};
  const kept = (id) => ends[id] ?? most[id];

  function set(award, value) {
    const next = Math.min(most[award], Math.max(1, value));
    if (next !== kept(award)) onEnds(award, next);
  }

  // Tapping a year pulls the award from that year on; tapping a pulled year
  // brings it back through that year. Year one is what the offer promises.
  function tap(award, year) {
    if (year > most[award]) onNotice(`This award is paid for ${yearWord(most[award])} years at most.`);
    else if (kept(award) >= year) {
      if (year === 1) onNotice('Year one comes with the offer. Pick a later year.');
      else set(award, year - 1);
    } else set(award, year);
  }

  // Light up every block of one award, and its slider.
  function highlight(plate, award) {
    for (const node of plate.querySelectorAll('[data-award]')) {
      node.classList.toggle('hot', node.dataset.award === award);
    }
  }

  function wire(plate, chart, rails) {
    let drag = null;
    const columnAt = (x, box) => Math.min(years, Math.max(1, Math.floor(((x - box.left) / box.width) * years) + 1));

    const finish = (event, commitTap) => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      // Pressing the handle and letting go changes nothing.
      if (commitTap && !drag.mode && !drag.handle) tap(drag.award, drag.year);
      drag.slab?.style.removeProperty('transform');
      drag.slab?.classList.remove('lifting');
      drag = null;
    };

    plate.addEventListener('pointerover', (event) => {
      highlight(plate, event.target.closest('[data-award]')?.dataset.award);
    });
    plate.addEventListener('pointerleave', () => highlight(plate));

    plate.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      const slab = event.target.closest('.slab[data-award]');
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
        // Upward with a mouse or pen lifts the block out. Touch keeps vertical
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
        const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: -9, End: 9 }[event.key];
        if (!step) return;
        event.preventDefault();
        set(award.id, kept(award.id) + step);
      });
    }
  }

  for (const part of parts) for (const r of part.rails) most[r.award.id] = r.most;

  function slabFor(column, block, year) {
    let slab = column.slabs.get(block.key);
    if (slab) return slab;
    slab = el('div', { class: 'slab' }, el('span'));
    if (block.amount !== undefined) Object.assign(slab.dataset, { award: block.key, year });
    column.slabs.set(block.key, slab);
    column.stack.append(slab);
    return slab;
  }

  function update(rate, nextEnds) {
    ends = nextEnds;
    for (const part of parts) {
      const { offer, columns, rails } = part;
      const rows = bands(offer, rate, ends);
      const summary = offerSummary(offer, rate, ends);
      part.net.textContent = summary.net;
      part.split.textContent = summary.split;
      part.yearOne.textContent = `Year one alone: ${summary.yearOne}.`;
      part.limits.replaceChildren(...summary.notes.map((n) => el('p', {}, n)));

      rows.forEach((row, i) => {
        let bottom = 0;
        for (const block of row.blocks) {
          const slab = slabFor(columns[i], block, i + 1);
          const award = block.amount !== undefined;
          slab.className = `slab ${block.kind}${award ? ' pullable' : ''}${slab.classList.contains('hot') ? ' hot' : ''}${slab.classList.contains('lifting') ? ' lifting' : ''}`;
          slab.style.bottom = pct(bottom);
          slab.style.height = pct(block.value);
          slab.hidden = block.value < 0.5;
          // The dark block's label is everything you pay that year, pulled bands included.
          slab.firstChild.textContent = block.kind === 'gone' ? `−${short(block.value)}`
            : short(block.kind === 'rest' ? row.rest : block.value);
          slab.dataset.size = block.value / scaleTop > 0.055 ? 'room' : 'thin';
          bottom += block.value;
        }
        columns[i].price.textContent = short(row.price);
        columns[i].price.style.bottom = pct(bottom);
      });

      for (const { award, most: limit, rail, segments } of rails) {
        const value = kept(award.id);
        rail.setAttribute('aria-valuenow', value);
        rail.setAttribute('aria-valuetext', keptText(value, limit));
        rail.style.setProperty('--kept', value);
        segments.forEach((s, i) => {
          s.classList.toggle('lost', i >= value);
          s.textContent = i < value ? `Y${i + 1}` : i < limit ? 'gone' : 'ends';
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
