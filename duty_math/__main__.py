"""Command line: python -m duty_math file.xlsx --format snake --out results.xlsx"""

import argparse
import sys
from pathlib import Path
from zipfile import BadZipFile

from openpyxl.utils.exceptions import InvalidFileException

from .draft import FORMATS, best_positions, gap, position_table, simulate
from .excel_io import read_input, write_results


def report(people, days, fmt, rules):
    n = len(people)
    lines = [f"{n} people, {len(days)} days"]
    uncovered = len(days) - len(simulate(people, days, fmt, **rules))
    if uncovered:
        lines.append(f"Warning: {uncovered} days have nobody under these rules")
    lines += ["", "Points gap by format (lower = fairer):"]
    for name in FORMATS:
        lines.append(f"  {name:<10}{gap(position_table(n, days, name, **rules)):g}")

    best = best_positions(n, days, fmt, **rules)
    lines += ["", f"Best spots ({fmt}): {', '.join(map(str, best))}"]

    lines += ["", f"Points by position ({fmt}):"]
    for position, points in position_table(n, days, fmt, **rules).items():
        mark = "  *" if position in best else ""
        lines.append(f"  {position:>3}  {people[position - 1]:<20}{points:g}{mark}")
    return "\n".join(lines)


def main(argv=None):
    parser = argparse.ArgumentParser(prog="python -m duty_math")
    parser.add_argument("file", type=Path, help="workbook with People and Days sheets")
    parser.add_argument("--format", choices=FORMATS, default="snake")
    limit = parser.add_mutually_exclusive_group()
    limit.add_argument("--each", type=int, help="days each person needs")
    limit.add_argument("--quota", type=float, help="points each person needs")
    parser.add_argument(
        "--prefer",
        choices=("easy", "points"),
        default="easy",
        help="take the easiest open day (default) or the one worth the most points",
    )
    parser.add_argument("--out", type=Path, help="write assignments and totals here")
    args = parser.parse_args(argv)

    if args.out and args.out.resolve() == args.file.resolve():
        parser.error("--out would overwrite the input file")
    if any(v is not None and v <= 0 for v in (args.each, args.quota)):
        parser.error("--each and --quota must be more than 0")
    rules = {"each": args.each, "quota": args.quota, "prefer": args.prefer}
    try:
        people, days = read_input(args.file)
        print(report(people, days, args.format, rules))
        if args.out:
            picks = simulate(people, days, args.format, **rules)
            write_results(args.out, people, picks)
            print(f"\nWrote {args.out}")
    except (ValueError, OSError, BadZipFile, InvalidFileException) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
