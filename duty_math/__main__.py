"""Command line: python -m duty_math file.xlsx --format snake --out results.xlsx"""

import argparse
import sys
from pathlib import Path
from zipfile import BadZipFile

from openpyxl.utils.exceptions import InvalidFileException

from .draft import FORMATS, best_positions, gap, position_table, simulate
from .excel_io import read_input, write_results


def report(people, days, fmt):
    n = len(people)
    lines = [f"{n} people, {len(days)} days", "", "Gap by format (lower = fairer):"]
    for name in FORMATS:
        lines.append(f"  {name:<10}{gap(position_table(n, days, name)):g}")

    best = best_positions(n, days, fmt)
    lines += ["", f"Best spots ({fmt}): {', '.join(map(str, best))}"]

    lines += ["", f"Points by position ({fmt}):"]
    for position, points in position_table(n, days, fmt).items():
        mark = "  *" if position in best else ""
        lines.append(f"  {position:>3}  {people[position - 1]:<20}{points:g}{mark}")
    return "\n".join(lines)


def main(argv=None):
    parser = argparse.ArgumentParser(prog="python -m duty_math")
    parser.add_argument("file", type=Path, help="workbook with People and Days sheets")
    parser.add_argument("--format", choices=FORMATS, default="snake")
    parser.add_argument("--out", type=Path, help="write assignments and totals here")
    args = parser.parse_args(argv)

    if args.out and args.out.resolve() == args.file.resolve():
        parser.error("--out would overwrite the input file")
    try:
        people, days = read_input(args.file)
        print(report(people, days, args.format))
        if args.out:
            write_results(args.out, people, simulate(people, days, args.format))
            print(f"\nWrote {args.out}")
    except (ValueError, OSError, BadZipFile, InvalidFileException) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
