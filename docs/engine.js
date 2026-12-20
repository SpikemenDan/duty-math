// The draft model. Pure functions: no DOM, no files.
// This mirrors duty_math/draft.py; tests/test_parity.py checks that they agree.

const bits = (x) => x.toString(2).split("1").length - 1;

// Each format says whether a 0-based round runs in reverse.
export const FORMATS = {
  straight: () => false,
  snake: (r) => r % 2 === 1,
  "3rr": (r) => r === 1 || (r >= 2 && r % 2 === 0),
  balanced: (r) => bits(r) % 2 === 1,
};

export function positionAt(n, turn, fmt) {
  const slot = turn % n;
  return FORMATS[fmt](Math.floor(turn / n)) ? n - 1 - slot : slot;
}

/**
 * Draft `days` ({date: "YYYY-MM-DD", points}) between n positions.
 * Returns picks [{position, day}] and the days nobody took.
 */
export function simulate(n, days, fmt, { each = null, quota = null, prefer = "easy" } = {}) {
  const sign = prefer === "easy" ? 1 : -1;
  const ranked = [...days].sort(
    (a, b) => sign * (a.points - b.points) || (a.date < b.date ? -1 : a.date > b.date ? 1 : 0),
  );
  const count = Array(n).fill(0);
  const points = Array(n).fill(0);
  const done = (p) =>
    (each !== null && count[p] >= each) || (quota !== null && points[p] >= quota);

  const picks = [];
  for (let turn = 0; picks.length < ranked.length && !count.every((_, p) => done(p)); turn++) {
    const position = positionAt(n, turn, fmt);
    if (done(position)) continue;
    const day = ranked[picks.length];
    count[position]++;
    points[position] += day.points;
    picks.push({ position, day });
  }
  return { picks, open: ranked.slice(picks.length), count, points };
}

export const spread = (values) => Math.max(...values) - Math.min(...values);

/** 0-based positions tied for the lightest load. See best_positions in draft.py. */
export function bestPositions({ count, points }, quota = null) {
  const load = points.map((p, i) => (quota === null ? [p] : [p < quota ? 1 : 0, count[i], p]));
  const compare = (a, b) => a.reduce((r, v, i) => r || v - b[i], 0);
  const low = load.reduce((a, b) => (compare(b, a) < 0 ? b : a));
  return load.flatMap((l, i) => (compare(l, low) === 0 ? [i] : []));
}
