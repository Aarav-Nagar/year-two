# Year Two: the full details

This is the long version, with the method, test results, sources and limits. The short version is in [README.md](README.md).

**A college aid offer looks like one number, but it covers one year.** Year Two shows what each offer costs over the whole degree, what happens if a scholarship ends, and what would have to change for the cheaper offer to become the more expensive one.

**Try it: https://aarav-nagar.github.io/year-two/** · [Watch the 2:36 demo](https://youtu.be/KtiVbVt3n4o)

![The worked example: two invented colleges, one column of money for each of four years](screenshot.png)

Made for Cosmo Hacks, theme "Tech for Student & Community Life", Middle/High School division. Solo entry by Aarav Nagar.

> Year Two is a planning aid, not financial advice. Check every figure with the college's aid office.

## What it does

- Opens on a worked example with two **invented** colleges. Brackenford State looks $2,500 cheaper in year one. Over four years Quillon University is $5,492 cheaper, unless its $5,000 Dean's Scholarship ends before year three.
- Takes 2 to 4 offers: prices, and each line of the offer (grant or scholarship, work-study, federal loan, private or parent loan), with whether it renews and what keeps it.
- Draws every year of every offer to one dollar scale. You pull a scholarship out of any later year, by tap, drag, mouse or arrow keys, and everything after it changes.
- **What would flip this?** Finds the smallest losses of aid, the price increase, and the combinations of the two that change which college is cheaper.
- Writes questions for each aid office, with copy and a one-page print view.
- Keeps offers in the link after the `#` when you choose to share. No accounts, no analytics, no storage.
- Optionally asks the [GradBuddy Plan API](https://uat.gradbuddy.io/developers) for a college's estimated prices or a loan plan.

## Run it

It is a static site with no build step. It needs Node 22 for the server and tests.

```
npm ci
npm run serve                       # http://127.0.0.1:4173
npm test                            # arithmetic, share link, GradBuddy requests
npx playwright install chromium     # once
npm run test:browser                # or set BROWSER_CHANNEL=msedge to use Edge
```

## How the arithmetic works

All of it is in [`docs/js/core.js`](docs/js/core.js), which has no page or network code.

**One year.** `price = (tuition + housing + other) x (1 + increase)^(year - 1)`. Free money is the grants for that year, never more than the price. Work-study counts after that, never more than what is left. The rest is what you pay or borrow. Offers are ranked by **price minus free money**: work-study is pay for a job and a loan is debt, so neither makes a college cheaper. Awards stay the same size while prices rise. A one-time award counts in year one only.

**The example by hand** (3% a year, so four years cost 1 + 1.03 + 1.0609 + 1.092727 = 4.183627 times year one):

| | Quillon | Brackenford |
|---|---|---|
| Four-year price | 58,000 x 4.183627 = 242,650 | 28,000 x 4.183627 = 117,142 |
| Four-year grants | 4 x 36,000 = 144,000 | 4 x 1,500 + 7,000 = 13,000 |
| After grants | **98,650** | **104,142** |

**Smallest losses.** Each renewing award is either kept or ends before some later year. A set of losses is listed only if giving back one year of any one of those awards would undo the flip. Since giving aid back never raises a cost, checking those neighbours is enough. Only the cheapest offer's awards matter, because a rival losing aid only makes the rival dearer.

**Price break-even.** Year Two looks every 0.05 of a percentage point from 0% to 15% for a change in which offer is cheapest, then halves that step until it is exact. Two changes closer together than 0.05 of a point would be missed. In the example it is 5.88% a year: the point where (difference in grants) / (difference in year-one price) = 131,000 / 30,000.

**Scenario counts.** Every chosen award is kept or ends before year two, three, and so on, at 17 price increases from 0% to 8%. By default only awards marked "could end" are varied (any award with a condition is marked); a switch varies every renewing award. An offer's awards change only its own total, so wins are counted by multiplying, not by building every combination. These are counts, **not probabilities**.

**Testing.** The counts, smallest losses, combined changes and break-even points are each compared with separate brute-force code on random offers, including five-year programs and aid larger than the price.

## GradBuddy

Choosing a state or college asks GradBuddy for its lists of colleges and majors. Your figures are sent only when you press a button, and the page shows the exact request first.

- **Sent:** the chosen college and major, your home state, the offer's three prices, the free money in the scenario, the yearly work-study, what your family pays, program length and price increase, whether you have a subsidized loan, and `partner: "year-two"`. No names of you, your offers or your awards. The loans listed on the offer are not sent; GradBuddy picks its own mix.
- **An award that ends partway cannot be expressed.** GradBuddy takes a scholarship as every year, or once and spread evenly over the years in college. So when free money differs by year, Year Two sends the total as one one-time amount and labels the answer "averaged": the total is right, but borrowing by year, loan mix and interest can differ. `tests/fixtures/no-plan-one-time.*` and `no-plan-recurring.*` are recorded answers showing the two forms are treated the same.
- **Rates and loan terms** are left to GradBuddy's defaults and shown as its assumptions. Payments are planned at up to 20% of salary (`limit_payments_practical: false`).
- **Family income** is 0, a placeholder, unless you type one to get its grant estimate. It is never put in a link or stored.
- A real college is required, so an invented offer takes the name of whichever college you pick.
- Repeat requests are cached for the visit. If GradBuddy is unreachable, everything else still works.
- `year-two` is not registered with GradBuddy for co-branded links, so links open as plain GradBuddy.

## Sources

Read on December 22, 2026.

- Georgia HOPE renewal rules: https://www.gafutures.org/hope-state-aid-programs/hope-zell-miller-scholarships/hope-scholarship/academic-eligibility-in-college/
  > "HOPE Scholarship requires a minimum 3.0 calculated HOPE GPA at each Checkpoint to maintain eligibility." The attempted-hours checkpoints are 30, 60 and 90 semester hours, and there is an "End of Spring Checkpoint".
- Georgia Zell Miller renewal rules: https://www.gafutures.org/hope-state-aid-programs/hope-zell-miller-scholarships/zell-miller-scholarship/academic-eligibility-in-college/
  > "Zell Miller Scholarship requires a minimum 3.3 calculated HOPE GPA at each Checkpoint to maintain eligibility."
- GradBuddy Plan API documentation: https://uat.gradbuddy.io/developers and https://plan.gradbuddy.io/openapi.yaml

The app contains no federal loan limits or interest rates of its own.

Fonts: [Bricolage Grotesque](docs/fonts/OFL-bricolage.txt) and [Public Sans](docs/fonts/OFL-public-sans.txt), both under the SIL Open Font Licence, served from this site.

## Limits

- It knows only what you type. It does not read offer letters or check them.
- Awards are fixed dollar amounts. A real award may rise with tuition.
- An ended award does not come back. The Georgia presets leave out regaining eligibility, moving from Zell Miller to HOPE, the three-term checkpoint and the hours limit.
- Year one is taken as written; awards can end from year two.
- One price increase for all costs and all colleges. Full-time, four or five years.
- No interest, loan fees or taxes in the comparison. Interest appears only in GradBuddy's answer.
- Up to 4 offers, 12 lines and 5 renewing grants per offer.
- It has not been tested with students or families, on a physical phone, or with a screen reader by a person who uses one.

## AI disclosure

Claude Code wrote the code, tests, text and video at Aarav Nagar's request. The video's narration is a computer-generated voice.

## Explain it yourself

**What problem does this solve?**
An aid offer shows one year. Some grants are one-time, some can end, and prices rise, so the cheaper offer in year one can be the dearer degree.

**What is "net" price here?**
The price minus grants and scholarships. Loans and work-study are not subtracted.

**Why isn't work-study a discount?**
It is pay for a job you have to get and work. The picture shows it as money you earn.

**How does a price increase enter?**
Each year's price is the year before times (1 + increase). Awards stay the same, so you cover the whole rise.

**What does "smallest change" mean?**
A loss of aid where, if any one year of it were given back, the ranking would not flip.

**What is the break-even price increase?**
The yearly increase at which two offers cost the same. Above it one wins, below it the other.

**Is 159 of 272 a probability?**
No. It counts scenarios. It says nothing about how likely each is.

**How are the counts done without trying every combination?**
Your awards at college A never change college B's total. So for each way A can turn out, count the ways each other college costs more, and multiply.

**How do you know the search is right?**
Tests compare it with slow code that tries everything, written separately.

**What leaves my browser?**
Nothing, unless you use the GradBuddy panel. Choosing a state or college there asks for its lists, and your figures go only when you press a button. A share link keeps figures after the `#`, which browsers do not send to servers.

**What would you not trust it for?**
The exact bill. It is for comparing offers and finding the questions to ask.

## Licence

[MIT](LICENSE)
