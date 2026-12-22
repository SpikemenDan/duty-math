import { FORMATS, bestPositions, simulate, spread } from "./engine.js";
import { readWorkbook, weekday, writeResults, writeTemplate } from "./sheets.js";

const $ = (id) => document.getElementById(id);
const LABELS = { snake: "Snake", straight: "Straight", "3rr": "3rd-round flip", balanced: "Balanced" };
const SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKEND = [4, 5, 6]; // Thursday to Saturday, the nights usually drafted
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

const pretty = (date, opts = { weekday: "short", month: "short", day: "numeric" }) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });
const addDays = (date, k) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + k * 864e5).toISOString().slice(0, 10);
const num = (x) => String(Math.round(x * 100) / 100);
const count = (x, word) => `${num(x)} ${word}${x === 1 ? "" : "s"}`;
const list = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);

// Text only ever goes in as text, because names come from other people's files.
function el(tag, props = {}, ...children) {
  const { style, ...rest } = props;
  const node = Object.assign(document.createElement(tag), rest);
  for (const [k, v] of Object.entries(style ?? {})) node.style.setProperty(k, v);
  node.append(...children);
  return node;
}

// ---------- state ----------

const state = {
  schedules: [],
  schedule: null,
  people: [],
  fileName: "", // empty while showing the sample
  drafted: new Set(), // weekdays in the draft
  weekdayPoints: [1, 1, 1, 1, 1, 2, 2],
  points: new Map(), // dates with their own points
  ranges: [], // spans of dates with their own points
  taken: new Set(), // dates assigned ahead of time
};
let current = null; // latest simulation
let shown = 0; // picks currently lit
let focusSpot = null; // spot chosen in the list
let hoverSpot = null; // spot under the pointer
let timer = null;

function sampleSchedule() {
  const days = [];
  for (let d = "2026-08-20"; d <= "2026-12-12"; d = addDays(d, 1)) {
    if (!WEEKEND.includes(weekday(d))) continue;
    const note = d >= "2026-11-24" && d <= "2026-11-28" ? "Thanksgiving Break"
      : d === "2026-10-09" || d === "2026-10-10" ? "October Break" : "";
    days.push({ date: d, points: null, taken: [], note });
  }
  const people = Array.from({ length: 12 }, (_, i) => `RA ${i + 1}`);
  return { kind: "calendar", title: "Sample", people, days };
}

function load(schedule) {
  const { days, kind } = schedule;
  state.schedule = schedule;
  state.points = new Map(days.filter((d) => d.points !== null).map((d) => [d.date, d.points]));
  state.taken = new Set(days.filter((d) => d.note).map((d) => d.date));
  state.ranges = [];
  focusSpot = null;

  const present = new Set(days.map((d) => weekday(d.date)));
  const weekend = WEEKEND.filter((w) => present.has(w));
  state.drafted = kind === "calendar" && weekend.length ? new Set(weekend) : present;

  // People who never stand a drafted night (say, on leave) don't count toward n.
  const standing = new Set(pool().flatMap((d) => d.taken));
  state.people = schedule.people.filter((p) => !standing.size || standing.has(p)).slice(0, 60);
  if (!state.people.length) resize(10);

  if (kind === "calendar") {
    for (const d of days) {
      if (d.date.endsWith("-10-31")) state.ranges.push({ from: d.date, to: d.date, points: 4 });
    }
  }
  $("unit").value = "each";
  $("prefer").value = "easy";
  $("need").value = Math.max(1, Math.ceil(pool().length / state.people.length));
  $("from").min = $("to").min = days[0].date;
  $("from").max = $("to").max = days.at(-1).date;
  $("from").value = $("to").value = "";
  update();
  play();
}

const pointsOf = (date) =>
  state.points.get(date)
  ?? state.ranges.findLast((r) => r.from <= date && date <= r.to)?.points
  ?? state.weekdayPoints[weekday(date)];

const pool = () =>
  state.schedule.days.filter((d) => state.drafted.has(weekday(d.date)) && !state.taken.has(d.date));

// ---------- simulate ----------

const format = () => $("fmt").value;

function rules() {
  const need = Number($("need").value) || 1;
  const byDays = $("unit").value === "each";
  return {
    each: byDays ? Math.max(1, Math.round(need)) : null,
    quota: byDays ? null : Math.max(0.01, need),
    prefer: $("prefer").value,
  };
}

/** What the uploaded calendar really did: the first name on each drafted night. */
function reality(days) {
  const nights = Array(state.people.length).fill(0), points = [...nights];
  for (const day of days) {
    const p = state.people.indexOf(day.taken[0]);
    if (p < 0) continue;
    nights[p]++;
    points[p] += pointsOf(day.date);
  }
  return nights.some(Boolean) ? { count: nights, points } : null;
}

function update() {
  stop();
  const raw = pool();
  const days = raw.map((d) => ({ date: d.date, points: pointsOf(d.date) }));
  const r = rules(), n = state.people.length;
  const results = Object.fromEntries(Object.keys(FORMATS).map((f) => [f, simulate(n, days, f, r)]));
  current = { ...results[format()], results, days, rules: r, real: reality(raw) };
  current.best = bestPositions(current, r.quota);
  if (focusSpot >= n) focusSpot = null;
  shown = current.picks.length;
  $("n").value = n;
  $("names").value = state.people.join("\n");
  hoverSpot = null;
  drawResult();
  drawRoster();
  drawFormats();
}

// ---------- the roster ----------

function drawRoster() {
  const roster = $("roster");
  const visible = state.schedule.days.filter((d) => state.drafted.has(weekday(d.date)));
  $("scrub").max = current.picks.length;
  if (!visible.length) {
    roster.replaceChildren();
    return light();
  }

  const sunday = addDays(visible[0].date, -weekday(visible[0].date));
  const weekOf = (d) => Math.floor((Date.parse(d) - Date.parse(sunday)) / (7 * 864e5));
  const cols = weekOf(visible.at(-1).date) + 1;
  const floors = [...state.drafted].sort();
  const at = (row, col) => ({ "grid-row": row, "grid-column": col });

  const cells = floors.map((w, f) => el("span", { textContent: SHORT[w], style: at(f + 2, 1) }));
  let last = "";
  for (let c = 0; c < cols; c++) {
    const month = pretty(addDays(sunday, c * 7 + 6), { month: "short" });
    if (month !== last) cells.push(el("span", { textContent: month, style: at(1, c + 2) }));
    last = month;
  }
  for (const d of visible) {
    const night = el("button", {
      type: "button",
      className: "night",
      style: at(floors.indexOf(weekday(d.date)) + 2, weekOf(d.date) + 2),
    });
    night.dataset.date = d.date;
    cells.push(night);
  }
  roster.style.setProperty("--cols", cols);
  roster.replaceChildren(...cells);
  light();
}

const picksByDate = () => new Map(current.picks.map((p, i) => [p.day.date, { ...p, i }]));

/** Spots to highlight: the one pointed at, the one chosen, or the best few. */
function marked() {
  const one = hoverSpot ?? focusSpot;
  if (one !== null) return [one];
  return current.best.length <= 3 ? current.best : [];
}

/** Show the first `shown` picks. */
function light() {
  const picks = picksByDate(), total = current.picks.length;
  const usual = Math.max(...state.weekdayPoints), low = Math.min(...state.weekdayPoints);
  const marks = marked();
  for (const night of document.querySelectorAll(".night")) {
    const { date } = night.dataset, p = picks.get(date), points = pointsOf(date);
    const off = state.taken.has(date);
    const done = p && p.i < shown;
    const nobody = !off && !p && shown === total;
    const latest = p && p.i === shown - 1 && shown < total;
    night.className = [
      "night",
      off ? "off" : nobody ? "none" : points > usual ? "hard" : points > low && "mid",
      latest && "next",
      (latest || (done && shown === total && marks.includes(p.position))) && "mark",
    ].filter(Boolean).join(" ");
    night.textContent = done ? p.position + 1 : nobody ? "?" : "";
    const who = off ? "assigned ahead of time" : done ? `spot ${p.position + 1}, ${state.people[p.position]}`
      : nobody ? "nobody" : "still open";
    night.title = `${pretty(date)}, ${count(points, "point")}, ${who}`;
    night.setAttribute("aria-label", night.title);
  }
  for (const row of $("rows").querySelectorAll(".row")) {
    const spot = Number(row.dataset.spot);
    row.classList.toggle("on", spot === hoverSpot || spot === focusSpot);
    row.setAttribute("aria-pressed", spot === focusSpot);
  }
  $("scrub").value = shown;

  const pick = current.picks[shown - 1], one = hoverSpot ?? focusSpot;
  $("now").textContent = shown < total
    ? (pick ? `Pick ${shown}: ${state.people[pick.position]} takes ${pretty(pick.day.date)}` : "Ready to draft")
    : !total ? "No nights in the draft. Turn some on under Set hard nights."
      : one !== null
        ? `${state.people[one]}, spot ${one + 1}: ${count(current.count[one], "night")}, ${count(current.points[one], "point")}`
        : marks.length ? `Highlighted: ${list(marks.map((i) => state.people[i]))}, the best deal`
          : `${count(total, "night")}, numbered by draft spot`;
}

function stop() {
  clearInterval(timer);
  timer = null;
  $("play").classList.remove("on");
  $("play").lastElementChild.textContent = "Replay";
}

function play() {
  stop();
  const total = current.picks.length;
  if (calm || !total) return;
  shown = 0;
  light();
  $("play").classList.add("on");
  $("play").lastElementChild.textContent = "Skip";
  timer = setInterval(() => {
    shown++;
    if (shown >= total) stop();
    light();
  }, Math.max(45, Math.min(160, 5000 / total)));
}

function showAll() {
  stop();
  shown = current.picks.length;
  light();
}

function point(spot) {
  if (timer || spot === hoverSpot) return;
  hoverSpot = spot;
  light();
}

// ---------- results ----------

function drawResult() {
  const { count: nights, points, best, rules: r, open, days } = current;
  const byNights = r.quota !== null;
  const values = byNights ? nights : points;
  const unit = byNights ? "night" : "point";
  const n = values.length, most = Math.max(...values), top = Math.max(most, 1);
  const people = (spots) => (spots.length > 4 ? `${spots.length} people` : list(spots.map((i) => state.people[i])));
  const heavy = values.flatMap((v, i) => (v === most ? [i] : []));

  let title, body;
  if (!days.length) {
    title = "No nights to draft";
    body = "";
  } else if (best.length === n) {
    title = "Every spot is equally good";
    body = `Everyone carries ${count(values[0], unit)}.`;
  } else {
    title = best.length <= 4 ? `${people(best)} ${best.length > 1 ? "get" : "gets"} the best deal`
      : `${best.length} of ${n} RAs tie for the best deal`;
    body = values[best[0]] === most
      ? `Everyone takes ${count(most, unit)}, but the best spots reach their points with the least extra.`
      : `That's ${count(values[best[0]], unit)}. The most is ${count(most, unit)}, for ${people(heavy)}.`;
  }
  $("bestTitle").textContent = title;
  $("bestText").textContent = body;

  const notes = [];
  if (open.length) notes.push(`${count(open.length, "night")} would have nobody on duty. Raise what each RA needs, or add RAs.`);
  const short = byNights ? points.filter((p) => p < r.quota).length : 0;
  if (short) {
    const supply = days.reduce((s, d) => s + d.points, 0);
    notes.push(`${count(short, "RA")} can't reach ${count(r.quota, "point")}. This schedule has ${count(supply, "point")} in total, or ${num(supply / n)} each.`);
  }
  $("warn").hidden = !notes.length;
  $("warn").textContent = notes.join(" ");

  $("rows").replaceChildren(...state.people.map((name, i) => {
    const mine = current.picks.filter((p) => p.position === i).map((p) => p.day.date).sort();
    const row = el("button", {
      type: "button",
      className: best.includes(i) && best.length < n ? "row best" : "row",
      onclick: () => { focusSpot = focusSpot === i ? null : i; showAll(); },
      onmouseenter: () => point(i),
      onmouseleave: () => point(null),
    },
    el("b", { textContent: `${i + 1}. ${name}` }),
    el("i", { style: { width: `${(values[i] / top) * 100}%` } }),
    el("span", { textContent: `${count(points[i], "point")}, ${count(nights[i], "night")}` }),
    el("small", { textContent: mine.map((d) => pretty(d, { month: "short", day: "numeric" })).join(", ") }));
    row.dataset.spot = i;
    return el("li", {}, row);
  }));
}

function drawFormats() {
  const byNights = current.rules.quota !== null;
  const measure = (r) => spread(byNights ? r.count : r.points);
  const rows = Object.entries(current.results).map(([f, r]) => ({ f, name: LABELS[f], gap: measure(r) }));
  const low = Math.min(...rows.map((r) => r.gap));
  const winners = rows.filter((r) => r.gap === low).map((r) => r.name);
  if (current.real) rows.push({ name: "What really happened", gap: measure(current.real) });
  const top = Math.max(...rows.map((r) => r.gap), 1);

  $("fairTitle").textContent = winners.length === 4 ? "All four pick orders are equally fair"
    : winners.length === 1 ? `${winners[0]} is the fairest order` : `${list(winners)} tie for fairest`;
  $("fairText").textContent = `Shorter is fairer: this is the difference between the heaviest and lightest load. Select one to try it.${
    current.real ? " The last line scores the first name your sheet lists each night." : ""}`;
  $("fair").replaceChildren(...rows.map((r) => {
    const now = r.f === format();
    const node = el(r.f ? "button" : "div", { className: `fmt${r.f ? "" : " real"}${now ? " now" : ""}` },
      el("b", { textContent: r.name }),
      el("i", { style: { width: `${(r.gap / top) * 100}%` } }),
      el("span", { textContent: `${count(r.gap, byNights ? "night" : "point")} apart` }));
    if (r.f) {
      node.type = "button";
      node.setAttribute("aria-pressed", now);
      node.onclick = () => {
        $("fmt").value = r.f;
        update();
        $("fair").querySelector(".now").focus();
      };
    }
    return node;
  }));
}

/** Let a button say it worked, then go back to its label. */
function confirmOn(button, message) {
  const label = button.dataset.label ??= button.textContent;
  button.textContent = message;
  button.classList.add("done");
  clearTimeout(button.timer);
  button.timer = setTimeout(() => { button.textContent = label; button.classList.remove("done"); }, 1400);
}

// ---------- files ----------

function say(message, bad = false) {
  $("status").textContent = message;
  $("status").classList.toggle("bad", bad);
}

function describe() {
  if (!state.fileName) return;
  const left = state.schedule.days.length - pool().length;
  say(`${state.fileName}: ${count(pool().length, "night")} in the draft, ${left} left out.`);
}

async function openFile(file) {
  if (!file) return;
  say(`Reading ${file.name}…`);
  try {
    if (!window.XLSX) throw new Error("The spreadsheet reader didn't load. Refresh the page and try again.");
    const found = readWorkbook(new Uint8Array(await file.arrayBuffer()), window.XLSX);
    state.schedules = found;
    state.fileName = file.name;
    const last = found.length - 1; // the newest semester is usually last
    $("sheet").replaceChildren(...found.map((s, i) => el("option", { value: i, textContent: s.title })));
    $("sheet").value = last;
    $("sheetRow").hidden = found.length < 2;
    load(found[last]);
    describe();
  } catch (error) {
    say(error.message, true);
  }
  $("file").value = "";
}

function download(bytes, name) {
  const type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  el("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- controls ----------

function resize(n) {
  state.people = state.people.slice(0, n);
  for (let k = 1; state.people.length < n; k++) {
    if (!state.people.includes(`RA ${k}`)) state.people.push(`RA ${k}`);
  }
}

$("file").onchange = (e) => openFile(e.target.files[0]);
for (const type of ["dragover", "dragleave", "drop"]) {
  document.addEventListener(type, (e) => {
    e.preventDefault();
    document.body.classList.toggle("over", type === "dragover");
    if (type === "drop") openFile(e.dataTransfer.files[0]);
  });
}
$("sheet").onchange = (e) => { load(state.schedules[e.target.value]); describe(); };

$("n").onchange = (e) => { resize(Math.min(60, Math.max(1, Math.round(e.target.value) || 1))); update(); };
$("need").oninput = update;
$("prefer").onchange = update;
$("unit").onchange = () => {
  // Start from a target that just covers the schedule.
  const byDays = $("unit").value === "each", days = pool();
  const supply = byDays ? days.length : days.reduce((s, d) => s + pointsOf(d.date), 0);
  $("need").value = Math.max(1, Math.ceil(supply / state.people.length));
  $("prefer").value = byDays ? "easy" : "points";
  update();
};
$("fmt").onchange = () => { update(); play(); };

$("play").onclick = () => (timer ? showAll() : play());
$("scrub").oninput = (e) => { stop(); shown = Number(e.target.value); light(); };

$("save").onclick = () => {
  const gaps = Object.entries(current.results).map(([f, r]) => [LABELS[f], spread(r.points), spread(r.count)]);
  download(writeResults(state.people, current, gaps, window.XLSX), "duty-results.xlsx");
  confirmOn($("save"), "Saved");
};
$("template").onclick = () => {
  const days = Array.from({ length: 14 }, (_, i) => ({ date: addDays("2027-01-11", i), points: null }));
  download(writeTemplate(["RA 1", "RA 2", "RA 3"], days, window.XLSX), "duty-template.xlsx");
  confirmOn($("template"), "Saved");
};

// ---------- settings dialog ----------

$("more").onclick = () => {
  const present = new Set(state.schedule.days.map((d) => weekday(d.date)));
  $("weekdays").replaceChildren(...[...present].sort().map((w) => {
    const box = el("input", { type: "checkbox", id: `wd${w}`, checked: state.drafted.has(w) });
    box.onchange = () => state.drafted[box.checked ? "add" : "delete"](w);
    const pts = el("input", { type: "number", id: `wp${w}`, min: 0, max: 50, step: "any", value: state.weekdayPoints[w] });
    pts.setAttribute("aria-label", `Points for ${SHORT[w]}`);
    pts.oninput = () => { state.weekdayPoints[w] = Math.max(0, Number(pts.value) || 0); };
    return el("div", {}, el("label", {}, box, SHORT[w]), pts);
  }));
  drawRanges();
  $("settings").showModal();
};

function drawRanges() {
  $("ranges").replaceChildren(...state.ranges.map((r) => {
    const span = r.from === r.to ? pretty(r.from) : `${pretty(r.from)} to ${pretty(r.to)}`;
    const remove = el("button", {
      type: "button",
      textContent: "Remove",
      onclick: () => { state.ranges = state.ranges.filter((x) => x !== r); drawRanges(); },
    });
    remove.setAttribute("aria-label", `Remove ${span}`);
    return el("li", {}, `${span}: ${count(r.points, "point")}`, remove);
  }));
}

$("addRange").onclick = () => {
  const a = $("from").value || $("to").value, b = $("to").value || a;
  if (!a) return $("from").focus();
  const [from, to] = a <= b ? [a, b] : [b, a];
  for (const d of [...state.points.keys()]) if (from <= d && d <= to) state.points.delete(d);
  state.ranges.push({ from, to, points: Math.max(0, Number($("worth").value) || 0) });
  drawRanges();
};

$("settings").onclose = () => {
  update();
  describe();
};

// ---------- pick order ----------

/** One name per line, or one comma-separated line. Drops "1." style numbering. */
function readOrder(text) {
  const parts = text.trim().includes("\n") ? text.split("\n") : text.split(",");
  return [...new Set(parts.map((s) => s.replace(/^\s*\d+[.)]\s*/, "").trim()).filter(Boolean))].slice(0, 60);
}

$("useOrder").onclick = () => {
  const names = readOrder($("names").value);
  if (names.length) state.people = names;
  focusSpot = null;
  update();
  toggleOrder(false);
  $("bestTitle").scrollIntoView({ block: "center" });
};

function toggleOrder(show) {
  $("order").hidden = !show;
  $("editOrder").setAttribute("aria-expanded", show);
  $("editOrder").textContent = show ? "Close" : "Enter this year's order";
  if (show) $("names").focus();
}
$("editOrder").onclick = () => toggleOrder($("order").hidden);

// ---------- one night ----------

let editing = null;
$("roster").onmouseover = (e) => {
  const p = picksByDate().get(e.target.dataset?.date);
  point(p ? p.position : null);
};
$("roster").onmouseleave = () => point(null);
$("roster").onclick = (e) => {
  const night = e.target.closest(".night");
  if (!night) return;
  showAll();
  editing = night.dataset.date;
  const day = state.schedule.days.find((d) => d.date === editing), p = picksByDate().get(editing);
  $("nightTitle").textContent = pretty(editing, { weekday: "long", month: "long", day: "numeric" });
  $("nightText").textContent = [
    p && `${state.people[p.position]} (spot ${p.position + 1}) takes this with pick ${p.i + 1}.`,
    day.note && `${day.note}.`,
    day.taken.length && `Your sheet has ${list(day.taken)}.`,
  ].filter(Boolean).join(" ");
  $("nightPoints").value = pointsOf(editing);
  $("nightTaken").checked = state.taken.has(editing);
  $("night").showModal();
};
$("night").onclose = () => {
  const points = Math.max(0, Number($("nightPoints").value) || 0);
  if (points !== pointsOf(editing)) state.points.set(editing, points);
  state.taken[$("nightTaken").checked ? "add" : "delete"](editing);
  update();
  describe();
};

load(sampleSchedule());
