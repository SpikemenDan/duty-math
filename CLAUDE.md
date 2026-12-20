# duty-math

Analyze and optimize how RAs pick duty days in a snake draft. Three goals: find which pick spots are efficient, find a fairer formula, and provide a tool that takes an Excel upload and returns everyone's optimal spots.

## Commands

- Install: `python -m pip install -r requirements.txt`
- Test: `python -m pytest` and `node --test tests/web/*.test.mjs`
- Sample: `python examples/make_sample.py` (5 RAs, 40 days from 2027-01-11; 2027-01-18 and 2027-02-14 are worth 3)
- Run: `python -m duty_math examples/sample_duty.xlsx --format snake --out results.xlsx`

## Layout

- `duty_math/draft.py`: formats and simulation. Keep these pure functions, with no file or console I/O.
- `duty_math/excel_io.py`: reads the People and Days sheets, writes Assignments and Totals (openpyxl).
- `docs/`: the GitHub Pages site (no build step). `engine.js` mirrors `draft.py` and `tests/test_parity.py` enforces it; `sheets.js` reads list and calendar workbooks; `app.js` is the UI. Preview: `python -m http.server --directory docs`.
- `duty_math/__main__.py`: CLI. Prints the gap for every format, best spots, and points by position.

## Definitions

- Formats: `straight`; `snake` (1..n, n..1, ...); `3rr` (rounds F R R F R F ...); `balanced` (Thue-Morse round pattern F R R F R F F R). To add one, add a round-to-direction function to `FORMATS`.
- `simulate(people, days, fmt)`: points mean how hard a day is. Each turn takes the easiest open day (`prefer="points"`: the highest), earliest date on ties. `each` caps days per person; `quota` stops at a points target.
- Gap: max total minus min total. Lower is fairer.
- Best positions: 1-based spots with the fewest points. With a quota: fewest days among those who reached it.
- Blank Points: 2 for Friday and Saturday, 1 otherwise. An explicit 0 stays 0.

## The real draft

From the user and their past sheets:

- n (RAs) and days per RA are variables. Any open day can be picked; people avoid days like Halloween and Grand Prix week.
- Each night has a primary, secondary, 3rd and 4th. Sunday to Wednesday goes to a fixed crew that rotates roles; Thursday to Saturday is drafted. Breaks are assigned to pairs ahead of time.
- No points today. Idea: hard days earn more, with a target of about 20 points each instead of about 3 primaries.
- Unknown: the actual pick order, so the model is not validated against a real draft. The model drafts one slot per night.

## Conventions

- `*.xlsx` is gitignored because spreadsheets can hold real names. Never commit one.

## Roadmap

1. Check the model against a real pick order
2. Written proof of which spots are efficient
3. Search for the most optimal formula (smallest gap)
