"""Draft formats and the simulation. Pure functions only: no file or console I/O.

The greedy pick model in `simulate` is a stand-in until the real rules are known.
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
    person: str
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


def pick_order(n, picks, fmt):
    """Return the 0-based position that makes each of `picks` picks."""
    if n < 1:
        raise ValueError("need at least one person")
    if fmt not in FORMATS:
        raise ValueError(f"unknown format {fmt!r}; choose from {', '.join(FORMATS)}")
    order = []
    for i in range(picks):
        rnd, slot = divmod(i, n)
        order.append(n - 1 - slot if FORMATS[fmt](rnd) else slot)
    return order


def simulate(people, days, fmt):
    """Draft every day. Each turn takes the highest-point open day, earliest on ties."""
    if len(set(people)) != len(people):
        raise ValueError("names must be unique")
    # Everyone values days the same way, so greedy picking just walks this list.
    ranked = sorted(days, key=lambda d: (-d.points, d.date))
    order = pick_order(len(people), len(ranked), fmt)
    return [
        Pick(i, people[pos], day)
        for i, (pos, day) in enumerate(zip(order, ranked), start=1)
    ]


def totals(people, picks):
    """Return {person: points}, in pick order, including anyone with no days."""
    result = {person: 0 for person in people}
    for pick in picks:
        result[pick.person] += pick.day.points
    return result


def gap(person_totals):
    """Max total minus min total. Lower is fairer."""
    return max(person_totals.values()) - min(person_totals.values())


def position_table(n, days, fmt):
    """Return {1-based pick position: points}."""
    positions = list(range(1, n + 1))
    return totals(positions, simulate(positions, days, fmt))


def best_positions(n, days, fmt):
    """Return every 1-based position tied for the most points."""
    table = position_table(n, days, fmt)
    top = max(table.values())
    return [pos for pos, points in table.items() if points == top]
