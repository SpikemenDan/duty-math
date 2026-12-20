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


def test_prefer_points_takes_highest_then_earliest():
    days = make_days(1, 2, 3, 2)
    picks = simulate(["A", "B"], list(reversed(days)), "snake", prefer="points")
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
    assert result == {"A": 4, "B": 6}
    assert gap(result) == 2


def test_person_without_days_counts_as_zero():
    assert position_table(3, make_days(2, 1), "snake") == {1: 1, 2: 2, 3: 0}


def test_best_positions_includes_ties():
    assert best_positions(2, make_days(4, 3, 2, 1), "straight") == [1]
    assert best_positions(2, make_days(4, 3, 2, 1), "snake") == [1, 2]


def test_duplicate_names_rejected():
    with pytest.raises(ValueError, match="unique"):
        simulate(["A", "A"], make_days(1, 1), "snake")


def test_easy_picks_take_fewest_points_then_earliest():
    days = make_days(2, 1, 3, 1)
    picks = simulate(["A", "B"], days, "snake")
    assert [(p.person, p.day) for p in picks] == [
        ("A", days[1]), ("B", days[3]), ("B", days[0]), ("A", days[2]),
    ]


def test_each_stops_and_leaves_the_hardest_days_open():
    picks = simulate(["A", "B"], make_days(1, 1, 5), "snake", each=1)
    assert [p.day.points for p in picks] == [1, 1]


def test_quota_lets_hard_days_mean_fewer_shifts():
    days = make_days(4, 2, 2, 1, 1)
    rules = {"quota": 4, "prefer": "points"}
    picks = simulate(["A", "B"], days, "snake", **rules)
    assert [p.person for p in picks] == ["A", "B", "B"]
    assert best_positions(2, days, "snake", **rules) == [1]


def test_best_spot_must_reach_the_quota():
    rules = {"quota": 4, "prefer": "points"}
    assert best_positions(2, make_days(4, 3), "straight", **rules) == [1]
