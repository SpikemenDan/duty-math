<p align="center"><img src="docs/favicon.svg" width="88" alt=""></p>
<h1 align="center">Duty Math</h1>
<p align="center">Which duty draft spot is best, and which pick order is fairest?<br>
<b><a href="https://spikemendan.github.io/duty-math/">Open the website</a></b></p>

<a href="https://spikemendan.github.io/duty-math/"><img src="docs/screenshot.jpg" alt="Duty Math drafting a made-up semester: each lit window is a night, numbered by draft spot"></a>

Upload an Excel duty schedule and the site drafts it pick by pick, lighting up a residence hall one night at a time. It shows the best spots, compares four pick orders, and gives you the results as an Excel file. Your spreadsheet is read in your browser and is never uploaded.

## What you can change

- **n**, the number of RAs, and how many days each one needs
- **Points instead of days**: make hard nights worth more and give everyone a points target
- The points for any weekday, date, or range of dates
- Which nights are drafted and which are assigned ahead of time
- The pick order: type this year's names and it tells you who gets the best deal

## Spreadsheets it reads

- **Calendars**: Sunday to Saturday month grids with names under each date, one semester per sheet
- **Lists**: a `Date` column with optional `Points`, plus a `Name` column on any sheet

Blank points count as 2 for Friday and Saturday, 1 otherwise.

## Pick orders

| Order | Rounds (F = first to last, R = last to first) |
| --- | --- |
| Straight | F F F F F F F F |
| Snake | F R F R F R F R |
| Third-round flip (`3rr`) | F R R F R F R F |
| Balanced (Thue-Morse) | F R R F R F F R |

**Gap** is the heaviest load minus the lightest. Lower is fairer. No order wins every time: it depends on the number of RAs, nights, and points.

## Limits

The model assumes everyone agrees on which nights are hard and takes the easiest one left. Real people have their own preferences, so treat the results as a guide.

## Command line

Reads the list layout only.

```
python -m pip install -r requirements.txt
python examples/make_sample.py
python -m duty_math examples/sample_duty.xlsx --format snake --each 8 --out results.xlsx
```

Use `--quota 11 --prefer points` for a points target. Run the tests with `python -m pytest` and `node --test tests/web/*.test.mjs`.

## Roadmap

1. Check the model against a real pick order
2. Written proof of which spots are efficient
3. Search for the pick order with the smallest gap
