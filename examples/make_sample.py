"""Generate sample_duty.xlsx next to this script: 5 RAs, 40 days from 2027-01-11."""

from datetime import date, timedelta
from pathlib import Path

from openpyxl import Workbook

PEOPLE = ["RA 1", "RA 2", "RA 3", "RA 4", "RA 5"]
START = date(2027, 1, 11)
DAYS = 40
SPECIAL = {date(2027, 1, 18): 3, date(2027, 2, 14): 3}


def make_sample(path):
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "People"
    sheet.append(["Name"])
    for name in PEOPLE:
        sheet.append([name])

    sheet = workbook.create_sheet("Days")
    sheet.append(["Date", "Points"])
    sheet.column_dimensions["A"].width = 12
    for i in range(DAYS):
        day = START + timedelta(days=i)
        sheet.append([day, SPECIAL.get(day)])  # blank = default points
    workbook.save(path)


if __name__ == "__main__":
    out = Path(__file__).with_name("sample_duty.xlsx")
    make_sample(out)
    print(f"Wrote {out}")
