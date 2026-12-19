"""Read the input workbook and write the results workbook."""

import math
from datetime import date, datetime

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font

from .draft import Day, totals

FRIDAY, SATURDAY = 4, 5


def default_points(day):
    return 2 if day.weekday() in (FRIDAY, SATURDAY) else 1


def _rows(workbook, sheet, required, optional=()):
    """Yield (row number, {column: value}) for each row that isn't blank."""
    if sheet not in workbook.sheetnames:
        raise ValueError(f'workbook has no "{sheet}" sheet')
    rows = workbook[sheet].iter_rows(values_only=True)
    header = [str(cell or "").strip().lower() for cell in next(rows, ())]
    if required.lower() not in header:
        raise ValueError(f'"{sheet}" sheet has no "{required}" column')
    columns = {
        name: header.index(name.lower())
        for name in (required, *optional)
        if name.lower() in header
    }
    for number, row in enumerate(rows, start=2):
        values = {name: row[i] for name, i in columns.items()}
        values = {
            k: None if isinstance(v, str) and not v.strip() else v
            for k, v in values.items()
        }
        if all(v is None for v in values.values()):
            continue
        if values[required] is None:
            raise ValueError(f"{sheet} row {number}: {required} is blank")
        yield number, values


def _to_date(value, row):
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    if isinstance(value, str):
        try:
            return date.fromisoformat(value.strip())
        except ValueError:
            pass
    raise ValueError(
        f"Days row {row}: {value!r} is not a date (use an Excel date or YYYY-MM-DD)"
    )


def _to_points(value, day, row):
    if value is None:
        return default_points(day)
    try:
        points = float(value)
    except (TypeError, ValueError):
        points = math.nan
    if not math.isfinite(points):
        raise ValueError(f"Days row {row}: {value!r} is not a number of points")
    return int(points) if points.is_integer() else points


def read_input(path):
    """Return (people in pick order, days)."""
    workbook = load_workbook(path, data_only=True)

    people = [str(v["Name"]).strip() for _, v in _rows(workbook, "People", "Name")]
    if not people:
        raise ValueError("People sheet lists nobody")
    repeated = sorted({p for p in people if people.count(p) > 1})
    if repeated:
        raise ValueError(f"People sheet repeats: {', '.join(repeated)}")

    days, seen = [], set()
    for row, values in _rows(workbook, "Days", "Date", optional=("Points",)):
        day = _to_date(values["Date"], row)
        if day in seen:
            raise ValueError(f"Days row {row}: {day} is listed twice")
        seen.add(day)
        days.append(Day(day, _to_points(values.get("Points"), day, row)))
    if not days:
        raise ValueError("Days sheet lists no dates")
    return people, days


def write_results(path, people, picks):
    """Write the Assignments (by date) and Totals (by pick position) sheets."""
    workbook = Workbook()

    sheet = workbook.active
    sheet.title = "Assignments"
    sheet.append(["Date", "Weekday", "Points", "Name", "Pick"])
    for pick in sorted(picks, key=lambda p: p.day.date):
        day = pick.day
        sheet.append(
            [day.date, f"{day.date:%a}", day.points, pick.person, pick.number]
        )

    sheet = workbook.create_sheet("Totals")
    sheet.append(["Position", "Name", "Days", "Points"])
    counts = {person: 0 for person in people}
    for pick in picks:
        counts[pick.person] += 1
    for position, (person, points) in enumerate(totals(people, picks).items(), 1):
        sheet.append([position, person, counts[person], points])

    for sheet in workbook:
        sheet.freeze_panes = "A2"
        for cell in sheet[1]:
            cell.font = Font(bold=True)
        for column in "ABCDE":
            sheet.column_dimensions[column].width = 14
    workbook.save(path)
