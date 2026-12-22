// A share link keeps the offers after the "#", which browsers never send to a server.
// Anything read back from a link is checked field by field: it is untrusted input.
import { MAX_AWARDS, MAX_OFFERS } from './core.js';

export const MAX_LINES = 12;
export const MAX_AMOUNT = 1_000_000;
export const TYPES = ['grant', 'work', 'federal', 'private'];
const MAX_LINK = 20_000;

const toBase64Url = (text) => btoa(String.fromCharCode(...new TextEncoder().encode(text)))
  .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const fromBase64Url = (code) => new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(
  atob(code.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0),
));

export function encodeShare({ offers, rate }) {
  const data = {
    v: 1,
    r: rate,
    y: offers[0].years ?? 4,
    o: offers.map((o) => [o.name, o.tuition, o.housing, o.other, o.lines.map((l) => [
      l.name, TYPES.indexOf(l.type), l.amount, l.renews ? 1 : 0, l.upTo === 5 ? 5 : 4,
      l.couldEnd === undefined ? null : Number(l.couldEnd), l.condition ?? '',
    ]), o.estimated ? 1 : 0]),
  };
  return `#o=${toBase64Url(JSON.stringify(data))}`;
}

function need(ok) {
  if (!ok) throw new Error('bad link');
}
const amount = (n) => { need(Number.isInteger(n) && n >= 0 && n <= MAX_AMOUNT); return n; };
const string = (s, most) => { need(typeof s === 'string' && s.length <= most); return s; };

// Returns { offers, rate }, or null if the link is not one of ours or is damaged.
export function decodeShare(hash) {
  if (!hash.startsWith('#o=') || hash.length > MAX_LINK) return null;
  try {
    const data = JSON.parse(fromBase64Url(hash.slice(3)));
    need(data.v === 1 && (data.y === 4 || data.y === 5));
    need(typeof data.r === 'number' && data.r >= 0 && data.r <= 0.08);
    need(Array.isArray(data.o) && data.o.length >= 2 && data.o.length <= MAX_OFFERS);
    const offers = data.o.map(([name, tuition, housing, other, lines, estimated], o) => {
      need(Array.isArray(lines) && lines.length <= MAX_LINES);
      const offer = {
        name: string(name, 60),
        years: data.y,
        tuition: amount(tuition),
        housing: amount(housing),
        other: amount(other),
        lines: lines.map(([label, type, value, renews, upTo, ends, condition], i) => {
          need(TYPES[type] !== undefined);
          const line = {
            id: `s${o}-${i}`, name: string(label, 60), type: TYPES[type], amount: amount(value),
            renews: renews === 1, upTo: upTo === 5 ? 5 : 4, condition: string(condition, 100),
          };
          if (ends !== null) line.couldEnd = ends === 1;
          return line;
        }),
      };
      if (estimated === 1) offer.estimated = true;
      need(offer.lines.filter((l) => l.type === 'grant' && l.renews).length <= MAX_AWARDS);
      return offer;
    });
    return { offers, rate: data.r };
  } catch {
    return null;
  }
}
