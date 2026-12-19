# duty-math

Analyzes how RAs pick duty days in a draft: which pick spots come out ahead, and which pick-order formula is fairest.

## Setup

```
python -m pip install -r requirements.txt
```

## Use

```
python examples/make_sample.py
python -m duty_math examples/sample_duty.xlsx --format snake --out results.xlsx
```

This prints the gap for every format, the best spots, and the points by position for the chosen format. `--format` defaults to `snake`. Results are only saved if you pass `--out`, which replaces any file already at that path.

### Input workbook

| Sheet | Columns |
| --- | --- |
| People | `Name`, listed in pick order |
| Days | `Date` (Excel date or YYYY-MM-DD), optional `Points` |

Blank points count as 2 for Friday and Saturday, 1 otherwise.

### Output workbook

- **Assignments**: each date, its points, who has it, and the pick number
- **Totals**: days and points for each person

## Formats

| Format | Round directions (F = first to last, R = last to first) |
| --- | --- |
| `straight` | F F F F F F F F |
| `snake` | F R F R F R F R |
| `3rr` (third-round reversal) | F R R F R F R F |
| `balanced` (Thue-Morse) | F R R F R F F R |

**Gap** is the highest total minus the lowest total. Lower is fairer.

## Sample result

5 RAs, 40 days:

| Format | Gap | Best spots |
| --- | --- | --- |
| straight | 2 | 1, 2 |
| snake | 2 | 1, 2 |
| 3rr | 0 | all tied |
| balanced | 0 | all tied |

This is one calendar. The ranking can change with the number of people, days, and points.

## Limits

The pick model is a stand-in: everyone takes the highest-point open day, earliest date on ties, and more points is treated as better. Real RAs have their own preferences and rules, so don't treat these results as final until the real rules are in.

## Tests

```
python -m pytest
```

## Roadmap

1. Replace the stand-in pick model with the real rules
2. Written proof of which spots are efficient
3. Search for the formula with the smallest gap
4. Point system with some days worth more and a quota per person
5. Simple web upload page
