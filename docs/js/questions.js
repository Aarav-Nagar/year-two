// Questions for each college's aid office, written from what was typed in.
import { renewableAwards, yearsOf } from './core.js';
import { list, money, theAward, yearWord } from './words.js';

function offerQuestions(offer) {
  const years = yearWord(yearsOf(offer));
  const questions = [];
  for (const a of renewableAwards(offer)) {
    if (a.condition) {
      questions.push(`What exactly keeps ${theAward(a.name)} (${a.condition})? When is it checked, and can it be won back?`);
    } else {
      questions.push(`Is ${theAward(a.name)} (${money(a.amount)} a year) guaranteed for all ${years} years? What could end it?`);
    }
    if (yearsOf(offer) === 5 && a.upTo !== 5) questions.push(`Is ${theAward(a.name)} paid in a fifth year?`);
  }
  const once = offer.lines.filter((l) => l.type === 'grant' && !l.renews);
  if (once.length) {
    const names = list(once.map((l) => theAward(l.name)));
    questions.push(`${names.charAt(0).toUpperCase()}${names.slice(1)} ${once.length === 1 ? 'is' : 'are'} listed for year one only. Is that right, and is there anything like it in later years?`);
  }
  if (offer.lines.some((l) => l.type === 'work')) {
    questions.push('Is a work-study job guaranteed? Does the pay go toward the bill or to me as a paycheck?');
  }
  if (offer.lines.some((l) => l.type === 'federal')) {
    questions.push('Are the federal loans subsidized or unsubsidized, and can I accept less than the amount listed?');
  }
  if (offer.lines.some((l) => l.type === 'private')) {
    questions.push('For each private or parent loan: what are the rate and fees, who has to repay it, and is it required?');
  }
  return questions;
}

export function questionList(offers) {
  return [
    ...offers.map((o) => ({ heading: o.name, questions: offerQuestions(o) })),
    {
      heading: 'Every college',
      questions: [
        'How much have tuition and housing gone up in each of the last few years?',
        'Does any award change if I change major, drop below full time, or live off campus?',
        'Does outside scholarship money reduce any grant you give?',
      ],
    },
  ];
}

export const questionsAsText = (groups) => groups
  .map((g) => `${g.heading}\n${g.questions.map((q) => `- ${q}`).join('\n')}`)
  .join('\n\n');
