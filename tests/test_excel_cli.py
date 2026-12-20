from datetime import date, datetime

import pytest
from openpyxl import Workbook, load_workbook

from duty_math.__main__ import main
from duty_math.draft import Day, simulate
from duty_math.excel_io import read_input, write_results
from examples.make_sample import make_sample


def workbook_at(path, people, days, days_header=("Date", "Points")):
    workbook = Workbook()
    workbook.active.title = "People"
    for row in [["Name"], *([p] for p in people)]:
        workbook["People"].append(row)
    sheet = workbook.create_sheet("Days")
    for row in [days_header, *days]:
        sheet.append(row)
    workbook.save(path)
    return path


@pytest.fixture
def sample(tmp_path):
    path = tmp_path / "sample.xlsx"
    make_sample(path)
    return path


def test_sample(sample):
    people, days = read_input(sample)
    points = {d.date: d.points for d in days}
    assert len(people) == 5 and len(days) == 40
    assert min(points) == date(2027, 1, 11) and max(points) == date(2027, 2, 19)
    assert {d for d, p in points.items() if p == 3} == {
        date(2027, 1, 18), date(2027, 2, 14),
    }


def test_default_points_and_explicit_zero(tmp_path):
    # Thu, Fri, Sat, Sun, then a Friday explicitly worth 0.
    rows = [[datetime(2027, 1, d), None] for d in (14, 15, 16, 17)]
    rows.append(["2027-01-22", 0])
    _, days = read_input(workbook_at(tmp_path / "in.xlsx", ["A"], rows))
    assert [d.points for d in days] == [1, 2, 2, 1, 0]


def test_points_column_is_optional(tmp_path):
    path = workbook_at(tmp_path / "in.xlsx", ["A"], [[date(2027, 1, 15)]], ["Date"])
    assert read_input(path) == (["A"], [Day(date(2027, 1, 15), 2)])


@pytest.mark.parametrize(
    "people, rows, message",
    [
        (["A", "A"], [["2027-01-11", 1]], "repeats: A"),
        ([], [["2027-01-11", 1]], "lists nobody"),
        (["A"], [], "no dates"),
        (["A"], [["2027-01-11", 1], ["2027-01-11", 2]], "listed twice"),
        (["A"], [["someday", 1]], "not a date"),
        (["A"], [["2027-01-11", "lots"]], "not a number"),
        (["A"], [[None, 2]], "Date is blank"),
    ],
)
def test_bad_input(tmp_path, people, rows, message):
    path = workbook_at(tmp_path / "in.xlsx", people, rows)
    with pytest.raises(ValueError, match=message):
        read_input(path)


def test_results_workbook(tmp_path):
    people = ["A", "B"]
    days = [Day(date(2027, 1, 11), 1), Day(date(2027, 1, 15), 2)]
    out = tmp_path / "out.xlsx"
    write_results(out, people, simulate(people, days, "snake"))
    book = load_workbook(out)
    assert book.sheetnames == ["Assignments", "Totals"]
    assert list(book["Assignments"].values)[1:] == [
        (datetime(2027, 1, 11), "Mon", 1, "A", 1),
        (datetime(2027, 1, 15), "Fri", 2, "B", 2),
    ]
    assert list(book["Totals"].values)[1:] == [(1, "A", 1, 1), (2, "B", 1, 2)]


def test_cli(sample, tmp_path, capsys):
    out = tmp_path / "results.xlsx"
    assert main([str(sample), "--format", "balanced", "--out", str(out)]) == 0
    text = capsys.readouterr().out
    for expected in ("straight", "snake", "3rr", "balanced", "Best spots (balanced)"):
        assert expected in text
    assert out.exists()


def test_cli_errors(sample, tmp_path, capsys):
    assert main([str(tmp_path / "missing.xlsx")]) == 1
    assert "error:" in capsys.readouterr().err
    with pytest.raises(SystemExit):
        main([str(sample), "--out", str(sample)])
