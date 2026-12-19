from datetime import date, timedelta

import pytest

from duty_math.draft import (
    FORMATS, Day, best_positions, gap, pick_order, position_table, simulate, totals,
)


def make_days(*points):
    return [Day(date(2027, 1, 11) + timedelta(days=i), p) for i, p in enumerate(points)]


@pytest.mark.parametrize(
    "fmt, directions",
    [
        ("straight", "FFFFFFFF"),
        ("snake", "FRFRFRFR"),
        ("3rr", "FRRFRFRF"),
        ("balanced", "FRRFRFFR"),
    ],
)
def test_round_directions(fmt, directions):
    expected = []
    for d in directions:
        expected += [0, 1, 2] if d == "F" else [2, 1, 0]
    assert pick_order(3, 24, fmt) == expected


def test_partial_last_round():
    assert pick_order(3, 5, "snake") == [0, 1, 2, 2, 1]


def test_pick_order_rejects_bad_input():
    with pytest.raises(ValueError, match="unknown format"):
        pick_order(3, 3, "nope")
    with pytest.raises(ValueError, match="at least one"):
        pick_order(0, 3, "snake")


def test_takes_highest_points_then_earliest_date():
    days = make_days(1, 2, 3, 2)
    picks = simulate(["A", "B"], list(reversed(days)), "snake")
    assert [(p.person, p.day) for p in picks] == [
        ("A", days[2]), ("B", days[1]), ("B", days[3]), ("A", days[0]),
    ]


@pytest.mark.parametrize("fmt", FORMATS)
def test_every_day_assigned_once(fmt):
    days = make_days(*[1, 2, 3, 1, 1, 2, 1])
    picks = simulate(["A", "B", "C"], days, fmt)
    assert sorted(p.day.date for p in picks) == [d.date for d in days]


def test_totals_and_gap():
    people = ["A", "B"]
    result = totals(people, simulate(people, make_days(4, 3, 2, 1), "straight"))
    assert result == {"A": 6, "B": 4}
    assert gap(result) == 2


def test_person_without_days_counts_as_zero():
    assert position_table(3, make_days(2, 1), "snake") == {1: 2, 2: 1, 3: 0}


def test_best_positions_includes_ties():
    assert best_positions(2, make_days(4, 3, 2, 1), "straight") == [1]
    assert best_positions(2, make_days(4, 3, 2, 1), "snake") == [1, 2]


def test_duplicate_names_rejected():
    with pytest.raises(ValueError, match="unique"):
        simulate(["A", "A"], make_days(1, 1), "snake")
