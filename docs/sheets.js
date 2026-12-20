// Turns an uploaded workbook into {people, days}. Pure apart from the XLSX library passed in.
//
// Two layouts are understood:
//   list      a column of dates, with optional points, plus a column of names
//   calendar  month grids headed Sunday..Saturday, with names under each date

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august",
  "september", "october", "november", "december"];
const NOT_A_NAME = /duty|break|holiday|finals|summer|week|labor day|mlk|until|semester|total/i;

const iso = (y, m, d) =>
  `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
export const weekday = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();
const text = (v) => (typeof v === "string" ? v.replace(/\u00a0/g, " ").trim() : "");
const exists = (y, m, d) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};

/** An Excel serial number or a written date, as YYYY-MM-DD, or null. */
export function toDate(value, XLSX) {
  if (typeof value === "number" && value > 20000 && value < 80000) {
    const p = XLSX.SSF.parse_date_code(value);
    return iso(p.y, p.m, p.d);
  }
  const t = text(value);
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  let parts = m && [+m[1], +m[2], +m[3]];
  if (!parts && (m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})$/))) {
    parts = [m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[1], +m[2]]; // US order
  }
  return parts && exists(...parts) ? iso(...parts) : null;
}

const grid = (sheet, XLSX) => XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: null });

function readCalendar(rows, title, XLSX) {
  const isHeader = (row) =>
    WEEKDAYS.every((d) => row.some((v) => text(v).toLowerCase() === d));
  if (!rows.some(isHeader)) return null;

  // Names come from the "RA" or "Name" column of a tally table, when there is one.
  const roster = [];
  rows.forEach((row, r) => row.forEach((v, c) => {
    if (roster.length || !/^(ra|ras|name|names)$/i.test(text(v))) return;
    for (let q = r + 1; q < rows.length; q++) {
      const name = text(rows[q][c]);
      if (!name || /^total/i.test(name)) break;
      if (!roster.includes(name)) roster.push(name);
    }
  }));

  // Find each month and its weekday columns. Titles may carry the wrong year.
  const titleYear = +(title.match(/\b20\d\d\b/) || [])[0] || null;
  let month = null, headerYear = null, columns = null;
  const weeks = [];
  rows.forEach((row, r) => {
    for (const v of row.slice(0, 3)) {
      const date = toDate(v, XLSX);
      const named = MONTHS.indexOf(text(v).toLowerCase().split(/\s+/)[0]);
      if (date) { month = +date.slice(5, 7); headerYear = +date.slice(0, 4); }
      else if (named >= 0) {
        month = named + 1;
        headerYear = +(text(v).match(/20\d\d/) || [])[0] || headerYear;
      }
    }
    if (isHeader(row)) {
      columns = WEEKDAYS.map((d) => row.findIndex((v) => text(v).toLowerCase() === d));
      weeks.push({ r, cells: [] }); // ends the block above
      return;
    }
    if (!columns || !month) return;
    const cells = columns.flatMap((c, d) => {
      const v = row[c];
      const num = v === null || text(v) === "" && typeof v !== "number" ? NaN : Number(v);
      return Number.isInteger(num) && num >= 1 && num <= 31 ? [{ c, d, num }] : [];
    });
    if (cells.length) weeks.push({ r, month, headerYear, cells });
  });

  const years = [...new Set([titleYear, headerYear, headerYear && headerYear + 1].filter(Boolean))];
  if (!years.length) return null;
  const fits = (y, w, { num, d }) => exists(y, w.month, num) && weekday(iso(y, w.month, num)) === d;
  const score = (y) => weeks.reduce((s, w) => s + w.cells.filter((c) => fits(y, w, c)).length, 0);
  const year = years.reduce((a, b) => (score(b) > score(a) ? b : a));

  // A day may span extra columns (two names side by side), up to the next weekday.
  const width = columns[1] - columns[0];
  const days = new Map();
  weeks.forEach((w, i) => {
    const end = weeks[i + 1]?.r ?? rows.length;
    for (const cell of w.cells) {
      if (!fits(year, w, cell)) continue; // a stray number, not a date
      const names = [], notes = [];
      for (let r = w.r + 1; r < end; r++) {
        for (let c = cell.c; c < cell.c + width; c++) {
          const t = text(rows[r][c]);
          if (!t) continue;
          if (roster.includes(t)) names.push(t);
          else if (NOT_A_NAME.test(t)) notes.push(t);
          else if (!/^\d+$/.test(t) && !roster.length) names.push(t);
        }
      }
      const note = notes.filter((t) => !/^returner duty$/i.test(t)).join(" ");
      days.set(iso(year, w.month, cell.num), { names, note });
    }
  });

  const used = [...days].filter(([, d]) => d.names.length || d.note);
  if (!used.length) return null;
  const people = roster.length ? roster : [...new Set(used.flatMap(([, d]) => d.names))];
  return {
    kind: "calendar",
    title,
    people,
    days: used
      .map(([date, d]) => ({ date, points: null, taken: d.names, note: d.note }))
      .sort((a, b) => (a.date < b.date ? -1 : 1)),
  };
}

function findColumn(rows, pattern) {
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const c = rows[r].findIndex((v) => pattern.test(text(v)));
    if (c >= 0) return { r, c };
  }
  return null;
}

function readDates(rows, title, XLSX) {
  const at = findColumn(rows, /^(date|dates|day|days|duty date|night)$/i);
  if (!at) return null;
  const p = rows[at.r].findIndex((v) => /^(points?|pts|weight|value)$/i.test(text(v)));
  const days = [], seen = new Set();
  for (let r = at.r + 1; r < rows.length; r++) {
    const value = rows[r][at.c];
    if (value === null || (typeof value === "string" && !text(value))) continue;
    const date = toDate(value, XLSX);
    if (!date) throw new Error(`"${title}" row ${r + 1}: "${value}" isn't a date. Use an Excel date, 2027-01-31 or 1/31/2027.`);
    if (seen.has(date)) throw new Error(`"${title}" lists ${date} twice.`);
    seen.add(date);
    const raw = p < 0 ? null : rows[r][p];
    const blank = raw === null || (typeof raw === "string" && !text(raw));
    const points = blank ? null : Number(raw);
    if (points !== null && !(Number.isFinite(points) && points >= 0)) {
      throw new Error(`"${title}" row ${r + 1}: "${raw}" isn't a number of points.`);
    }
    days.push({ date, points, taken: [], note: "" });
  }
  return days.length ? days.sort((a, b) => (a.date < b.date ? -1 : 1)) : null;
}

function readNames(rows) {
  const at = findColumn(rows, /^(names?|ras?|people|person|staff)$/i);
  if (!at) return [];
  const names = rows.slice(at.r + 1).map((row) => {
    const v = row[at.c];
    return typeof v === "number" ? String(v) : text(v);
  });
  return [...new Set(names.filter(Boolean))];
}

/** Every schedule found in the workbook: [{kind, title, people, days}]. */
export function readWorkbook(data, XLSX) {
  const book = XLSX.read(data, { type: "array" });
  const sheets = book.SheetNames.map((title) => ({ title, rows: grid(book.Sheets[title], XLSX) }));

  const found = sheets.map((s) => readCalendar(s.rows, s.title, XLSX)).filter(Boolean);
  if (found.length) return found;

  const names = sheets.map((s) => readNames(s.rows));
  const anyNames = names.find((n) => n.length) ?? [];
  sheets.forEach((s, i) => {
    const days = readDates(s.rows, s.title, XLSX);
    if (days) found.push({ kind: "list", title: s.title, people: names[i].length ? names[i] : anyNames, days });
  });
  if (!found.length) {
    throw new Error("No duty days found. The sheet needs a Date column or a Sunday to Saturday calendar. The template shows the simplest layout.");
  }
  return found;
}

const save = (sheets, XLSX) => {
  const book = XLSX.utils.book_new();
  for (const [name, rows] of sheets) {
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    sheet["!cols"] = rows[0].map(() => ({ wch: 16 }));
    XLSX.utils.book_append_sheet(book, sheet, name);
  }
  return XLSX.write(book, { type: "array", bookType: "xlsx" });
};

export const writeTemplate = (people, days, XLSX) => save([
  ["People", [["Name"], ...people.map((p) => [p])]],
  ["Days", [["Date", "Points"], ...days.map((d) => [d.date, d.points])]],
], XLSX);

export const writeResults = (people, result, gaps, XLSX) => save([
  ["Assignments", [["Date", "Weekday", "Points", "Name", "Pick"],
    ...result.picks
      .map((p, i) => [p.day.date, WEEKDAYS[weekday(p.day.date)].slice(0, 3), p.day.points, people[p.position], i + 1])
      .concat(result.open.map((d) => [d.date, WEEKDAYS[weekday(d.date)].slice(0, 3), d.points, "Nobody", null]))
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))]],
  ["Totals", [["Position", "Name", "Days", "Points"],
    ...people.map((p, i) => [i + 1, p, result.count[i], result.points[i]])]],
  ["Formats", [["Format", "Points gap", "Days gap"], ...gaps]],
], XLSX);
