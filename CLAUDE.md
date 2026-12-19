# duty-math

Analyze and optimize how RAs pick duty days in a snake draft. Three goals: find which pick spots are efficient, find a fairer formula, and provide a tool that takes an Excel upload and returns everyone's optimal spots.

## Commands

- Install: `python -m pip install -r requirements.txt`
- Test: `python -m pytest`
- Sample: `python examples/make_sample.py` (5 RAs, 40 days from 2027-01-11; 2027-01-18 and 2027-02-14 are worth 3)
- Run: `python -m duty_math examples/sample_duty.xlsx --format snake --out results.xlsx`

## Layout

- `duty_math/draft.py`: formats and simulation. Keep these pure functions, with no file or console I/O.
- `duty_math/excel_io.py`: reads the People and Days sheets, writes Assignments and Totals (openpyxl).
- `duty_math/__main__.py`: CLI. Prints the gap for every format, best spots, and points by position.

## Definitions

- Formats: `straight`; `snake` (1..n, n..1, ...); `3rr` (rounds F R R F R F ...); `balanced` (Thue-Morse round pattern F R R F R F F R). To add one, add a round-to-direction function to `FORMATS`.
- `simulate(people, days, fmt)`: each turn takes the highest-point open day, earliest date on ties.
- Gap: max total minus min total. Lower is fairer.
- Best positions: 1-based spots tied for the most points. More points is treated as better.
- Blank Points: 2 for Friday and Saturday, 1 otherwise. An explicit 0 stays 0.

## Open: the real rules

The greedy pick model is a stand-in. Don't present its results as conclusions about the real draft. Still needed from the user:

- who picks first, and how that is decided
- how many days each person gets
- free choice or rules on what can be picked
- how weekends and holidays work

## Conventions

- `*.xlsx` is gitignored because spreadsheets can hold real names. Never commit one.

## Roadmap

1. Real pick rules in place of the greedy model
2. Written proof of which spots are efficient
3. Search for the most optimal formula (smallest gap)
4. Point system: some days worth more, plus a quota per person
5. Simple web upload page
