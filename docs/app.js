import { FORMATS, bestPositions, simulate, spread } from "./engine.js";
import { readWorkbook, weekday, writeResults, writeTemplate } from "./sheets.js";

const $ = (id) => document.getElementById(id);
const LABELS = { snake: "Snake", straight: "Straight", "3rr": "3rd-round flip", balanced: "Balanced" };
const SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKEND = [4, 5, 6]; // Thursday to Saturday, the nights usually drafted
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

const color = (i) => `hsl(${(i * 137.5 + 14) % 360} 82% ${i % 2 ? 76 : 67}%)`;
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
let focusSpot = null; // spot highlighted in the building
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

const format = () => document.querySelector("[name=fmt]:checked").value;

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
  drawBuilding();
  drawSpots();
  drawFormats();
  drawRows();
}

// ---------- the building ----------

function drawBuilding() {
  const building = $("building");
  const visible = state.schedule.days.filter((d) => state.drafted.has(weekday(d.date)));
  $("scrub").max = current.picks.length;
  if (!visible.length) {
    building.replaceChildren(el("p", { textContent: "No nights in the draft. Turn some on under Nights and points." }));
    return light();
  }

  const sunday = addDays(visible[0].date, -weekday(visible[0].date));
  const weekOf = (d) => Math.floor((Date.parse(d) - Date.parse(sunday)) / (7 * 864e5));
  const cols = weekOf(visible.at(-1).date) + 1;
  const floors = [...state.drafted].sort();

  const wall = el("div", { className: "wall" });
  floors.forEach((w, f) =>
    wall.append(el("b", { textContent: SHORT[w], style: { "grid-row": f + 1, "grid-column": 1 } })));
  for (const d of visible) {
    const win = el("button", {
      type: "button",
      className: "win",
      style: { "grid-row": floors.indexOf(weekday(d.date)) + 1, "grid-column": weekOf(d.date) + 2 },
    });
    win.dataset.date = d.date;
    wall.append(win);
  }

  const months = el("div", { className: "months" });
  let last = "";
  for (let c = 0; c < cols; c++) {
    const month = pretty(addDays(sunday, c * 7 + 6), { month: "short" });
    if (month !== last) months.append(el("span", { textContent: month, style: { "grid-column": c + 2 } }));
    last = month;
  }
  building.style.setProperty("--cols", cols);
  building.style.setProperty("--floors", floors.length);
  building.replaceChildren(el("div", { className: "roof" }), wall, months);
  light();
}

const picksByDate = () => new Map(current.picks.map((p, i) => [p.day.date, { ...p, i }]));

/** Light the windows for the first `shown` picks. */
function light() {
  const picks = picksByDate(), total = current.picks.length;
  const usual = Math.max(...state.weekdayPoints);
  for (const win of document.querySelectorAll(".win")) {
    const { date } = win.dataset, p = picks.get(date), points = pointsOf(date);
    const off = state.taken.has(date);
    const lit = p && p.i < shown;
    const nobody = !off && !p && shown === total;
    win.className = [
      "win", off && "off", lit && "lit", nobody && "none", !off && points > usual && "hard",
      p && p.i === shown - 1 && shown < total && "next",
      focusSpot !== null && lit && p.position !== focusSpot && "dim",
    ].filter(Boolean).join(" ");
    win.style.setProperty("--c", p ? color(p.position) : "");
    win.textContent = off ? "set" : lit ? p.position + 1 : nobody ? "?" : "";
    const who = off ? "assigned ahead of time" : lit ? `spot ${p.position + 1}, ${state.people[p.position]}`
      : nobody ? "nobody" : "still open";
    win.title = `${pretty(date)}, ${count(points, "point")}, ${who}`;
    win.setAttribute("aria-label", win.title);
  }
  $("scrub").value = shown;

  const pick = current.picks[shown - 1];
  $("now").textContent = shown < total
    ? (pick ? `Pick ${shown}: ${state.people[pick.position]} takes ${pretty(pick.day.date)}` : "The draft is about to start")
    : focusSpot !== null
      ? `${state.people[focusSpot]} in spot ${focusSpot + 1}: ${count(current.count[focusSpot], "night")}, ${count(current.points[focusSpot], "point")}`
      : `${count(state.people.length, "RA")}, ${count(total, "night")} drafted`;
}

function stop() {
  clearInterval(timer);
  timer = null;
  $("play").textContent = "Replay draft";
}

function play() {
  stop();
  const total = current.picks.length;
  if (calm || !total) return;
  shown = 0;
  light();
  $("play").textContent = "Skip to end";
  timer = setInterval(() => {
    shown++;
    if (shown >= total) stop();
    light();
  }, Math.max(45, Math.min(160, 6000 / total)));
}

function showAll() {
  stop();
  shown = current.picks.length;
  light();
}

// ---------- results ----------

function drawSpots() {
  const { count: nights, points, best, rules: r, open, days } = current;
  const byNights = r.quota !== null;
  const values = byNights ? nights : points;
  const unit = byNights ? "night" : "point";
  const n = values.length, most = Math.max(...values), top = Math.max(most, 1);
  const spots = best.map((p) => p + 1), name = LABELS[format()];
  const who = (i) => state.people[i - 1]; // i is a 1-based spot

  let title, body;
  if (!days.length) {
    title = "No nights to draft";
    body = "";
  } else if (spots.length === n) {
    title = "Every spot is equally good";
    body = `With ${name}, everyone carries ${count(values[0], unit)}.`;
  } else {
    title = spots.length === 1 ? `${who(spots[0])} gets the best deal`
      : spots.length <= 4 ? `${list(spots.map(who))} get the best deal`
        : `${spots.length} of ${n} RAs tie for the best deal`;
    const heavy = values.flatMap((v, i) => (v === most ? [i + 1] : []));
    body = values[best[0]] === most
      ? `With ${name}, everyone takes ${count(most, unit)}, but the best spots reach their points with the least extra.`
      : `With ${name}, the best deal is ${count(values[best[0]], unit)}: ${
        list(spots.map((i) => `${who(i)} (spot ${i})`))}. The heaviest load is ${count(most, unit)}: ${
        heavy.length > 5 ? `${heavy.length} people` : list(heavy.map((i) => `${who(i)} (spot ${i})`))}.`;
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

  $("spots").replaceChildren(...values.map((v, i) => {
    const bar = el("button", {
      type: "button",
      className: best.includes(i) ? "spot best" : "spot",
      style: { "--c": color(i) },
      title: `${state.people[i]}: ${count(nights[i], "night")}, ${count(points[i], "point")}`,
      onclick: () => {
        focusSpot = focusSpot === i ? null : i;
        showAll();
        drawSpots();
        drawRows();
        $("spots").children[i].focus();
      },
    },
    el("em", { textContent: num(v) }),
    el("i", { style: { height: `${(v / top) * 76}%` } }),
    el("span", { textContent: i + 1 }));
    bar.setAttribute("aria-label", `Spot ${i + 1}, ${bar.title}`);
    bar.setAttribute("aria-pressed", focusSpot === i);
    return bar;
  }));
}

function drawFormats() {
  const byNights = current.rules.quota !== null;
  const measure = (r) => spread(byNights ? r.count : r.points);
  const rows = Object.entries(current.results).map(([f, r]) => ({ name: LABELS[f], gap: measure(r) }));
  const low = Math.min(...rows.map((r) => r.gap));
  const winners = rows.filter((r) => r.gap === low).map((r) => r.name);
  if (current.real) rows.push({ name: "Your sheet", gap: measure(current.real), real: true });
  const top = Math.max(...rows.map((r) => r.gap), 1);

  $("fairTitle").textContent = winners.length === 4 ? "All four pick orders are equally fair here"
    : winners.length === 1 ? `${winners[0]} is the fairest pick order here`
      : `${list(winners)} tie for fairest here`;
  $("fairText").textContent = `The bars show the gap between the heaviest and lightest load. Shorter is fairer.${
    current.real ? " “Your sheet” scores the first name listed on each drafted night, usually the primary." : ""}`;
  $("fair").replaceChildren(...rows.map((r) =>
    el("div", { className: `fmt${r.real ? " real" : r.gap === low ? " fairest" : ""}` },
      el("b", { textContent: r.name }),
      el("div", {}, el("i", { style: { width: `${(r.gap / top) * 100}%` } })),
      el("span", { textContent: `${count(r.gap, byNights ? "night" : "point")} apart` }))));
}

function drawRows() {
  $("rows").replaceChildren(...state.people.map((name, i) => {
    const nights = current.picks.filter((p) => p.position === i).map((p) => p.day.date).sort();
    return el("tr", { className: i === focusSpot ? "on" : "" },
      el("td", {}, el("span", { className: "chip", textContent: i + 1, style: { "--c": color(i) } })),
      el("td", { textContent: name }),
      el("td", { textContent: current.count[i] }),
      el("td", { textContent: num(current.points[i]) }),
      el("td", { textContent: nights.map((d) => pretty(d)).join(" · ") || "None" }));
  }));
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
    $("drop").classList.toggle("over", type === "dragover");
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
for (const radio of document.querySelectorAll("[name=fmt]")) radio.onchange = () => { update(); play(); };

$("play").onclick = () => (timer ? showAll() : play());
$("scrub").oninput = (e) => { stop(); shown = Number(e.target.value); light(); };

$("save").onclick = () => {
  const gaps = Object.entries(current.results).map(([f, r]) => [LABELS[f], spread(r.points), spread(r.count)]);
  download(writeResults(state.people, current, gaps, window.XLSX), "duty-results.xlsx");
};
$("template").onclick = () => {
  const days = Array.from({ length: 14 }, (_, i) => ({ date: addDays("2027-01-11", i), points: null }));
  download(writeTemplate(["RA 1", "RA 2", "RA 3"], days, window.XLSX), "duty-template.xlsx");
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
};

// ---------- one night ----------

let editing = null;
$("building").onclick = (e) => {
  const win = e.target.closest(".win");
  if (!win) return;
  showAll();
  editing = win.dataset.date;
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
