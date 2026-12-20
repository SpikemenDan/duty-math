"""Draft formats and the simulation. Pure functions only: no file or console I/O.

Points say how hard a day is. docs/engine.js is the website's copy of this model;
tests/test_parity.py checks that the two agree, so change them together.
"""

from dataclasses import dataclass
from datetime import date


@dataclass(frozen=True)
class Day:
    date: date
    points: float


@dataclass(frozen=True)
class Pick:
    number: int  # 1-based, in the order picks happen
    person: object
    day: Day


# Each format maps a 0-based round number to True when that round runs in reverse.


def _straight(rnd):
    return False


def _snake(rnd):
    return rnd % 2 == 1


def _third_round_reversal(rnd):
    # Forward, reverse, reverse, forward, reverse, forward, ...
    return rnd == 1 or (rnd >= 2 and rnd % 2 == 0)


def _balanced(rnd):
    # Thue-Morse: reversed when the round number has an odd count of 1 bits.
    return rnd.bit_count() % 2 == 1


FORMATS = {
    "straight": _straight,
    "snake": _snake,
    "3rr": _third_round_reversal,
    "balanced": _balanced,
}


def position_at(n, turn, fmt):
    """Return the 0-based position whose go it is on a 0-based turn."""
    if n < 1:
        raise ValueError("need at least one person")
    if fmt not in FORMATS:
        raise ValueError(f"unknown format {fmt!r}; choose from {', '.join(FORMATS)}")
    rnd, slot = divmod(turn, n)
    return n - 1 - slot if FORMATS[fmt](rnd) else slot


def pick_order(n, picks, fmt):
    """Return the 0-based position that makes each of `picks` picks."""
    return [position_at(n, i, fmt) for i in range(picks)]


def simulate(people, days, fmt, each=None, quota=None, prefer="easy"):
    """Run the draft and return the picks.

    Each turn takes one open day: the fewest points with prefer="easy", the most
    with prefer="points". Ties go to the earliest date. People stop once they have
    `each` days or `quota` points; with neither, every day is drafted.
    """
    if len(set(people)) != len(people):
        raise ValueError("names must be unique")
    if prefer not in ("easy", "points"):
        raise ValueError('prefer must be "easy" or "points"')
    sign = 1 if prefer == "easy" else -1
    ranked = sorted(days, key=lambda d: (sign * d.points, d.date))
    n = len(people)
    count, points = [0] * n, [0] * n

    def done(pos):
        return (each is not None and count[pos] >= each) or (
            quota is not None and points[pos] >= quota
        )

    picks, turn = [], 0
    while len(picks) < len(ranked) and not all(map(done, range(n))):
        pos = position_at(n, turn, fmt)
        turn += 1
        if done(pos):
            continue
        day = ranked[len(picks)]
        count[pos] += 1
        points[pos] += day.points
        picks.append(Pick(len(picks) + 1, people[pos], day))
    return picks


def totals(people, picks):
    """Return {person: points}, in pick order, including anyone with no days."""
    result = {person: 0 for person in people}
    for pick in picks:
        result[pick.person] += pick.day.points
    return result


def shift_counts(people, picks):
    """Return {person: number of days}, in pick order."""
    result = {person: 0 for person in people}
    for pick in picks:
        result[pick.person] += 1
    return result


def gap(person_totals):
    """Max total minus min total. Lower is fairer."""
    return max(person_totals.values()) - min(person_totals.values())


def position_table(n, days, fmt, **rules):
    """Return {1-based pick position: points}."""
    positions = list(range(1, n + 1))
    return totals(positions, simulate(positions, days, fmt, **rules))


def best_positions(n, days, fmt, **rules):
    """Return every 1-based position tied for the lightest load.

    Normally that is the fewest points. With a quota everyone needs the same points,
    so it is the fewest days among those who reached it, then the fewest points.
    """
    positions = list(range(1, n + 1))
    picks = simulate(positions, days, fmt, **rules)
    points = totals(positions, picks)
    quota = rules.get("quota")
    if quota is None:
        load = points
    else:
        counts = shift_counts(positions, picks)
        load = {
            p: (points[p] < quota, counts[p], points[p]) for p in positions
        }
    low = min(load.values())
    return [p for p in positions if load[p] == low]
