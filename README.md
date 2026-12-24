# Year Two

**A college aid offer shows you one year. Year Two shows you all four.**

[**Open the site**](https://aarav-nagar.github.io/year-two/) · [Watch the 2:36 demo](https://youtu.be/KtiVbVt3n4o) · [Full details](DETAILS.md)

![Two made-up colleges compared, with a column of money for each of four years](screenshot.png)

> This is a planning aid, not financial advice. Check every figure with the college's aid office.

## What it does

The cheaper college in year one may not be the cheaper degree. Some grants last one year, some end if your grades slip, and prices go up.

- **Compare 2 to 4 offers** over the whole degree.
- **Pull out a scholarship** from any later year and see what it does to the total.
- **"What would flip this?"** finds the smallest change that would make the other college cheaper.
- **Get questions to ask** each aid office, ready to copy or print.

## The example it opens with

Both colleges are made up.

| | Quillon | Brackenford |
|---|---|---|
| Year one, after grants | $22,000 | **$19,500** |
| Four years, after grants | **$98,650** | $104,142 |

Brackenford looks cheaper at first, but Quillon costs $5,492 less over four years. If Quillon's $5,000 scholarship ends before year three, that flips again. This assumes prices rise 3% a year. Above about 5.9% a year, Brackenford becomes cheaper.

## How it works

1. Raise each year's price by the yearly increase you choose.
2. Subtract that year's grants and scholarships. Loans and work-study do not make a college cheaper, so they are shown separately.
3. Add up the years, then test what happens as awards end or prices rise.

In testing, the answers matched a second, slower program that tries every combination.

## Your privacy

There are no accounts and no tracking. Your numbers leave the browser only if you press a button in the optional GradBuddy panel, which shows you exactly what it will send. Share links keep your numbers in the link itself, so anyone with the link can see them.

## Run it on your computer

You need Node 22.

```sh
npm ci
npm run serve    # open http://127.0.0.1:4173
npm test
```

## Good to know

- It knows only what you type. It does not read offer letters.
- It uses one price increase for every college and leaves out loan interest and taxes.
- No students or families have tested it yet.

## Credits

Made by Aarav Nagar for Cosmo Hacks. College estimates: [GradBuddy Plan API](https://uat.gradbuddy.io/developers). Fonts: Bricolage Grotesque and Public Sans, SIL OFL. **AI help:** Claude Code wrote the code, tests, text and video at Aarav's request. The demo voice is computer generated. Code: [MIT](LICENSE).
