import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { readWorkbook, toDate, writeResults, writeTemplate } from "../../docs/sheets.js";
import { simulate } from "../../docs/engine.js";

// The library is a browser script, so load it as CommonJS whatever package.json says.
import { readFileSync } from "node:fs";
const source = readFileSync(new URL("../../docs/vendor/xlsx.full.min.js", import.meta.url), "utf8");
const module = { exports: {} };
new Function("module", "exports", "require", source)(module, module.exports, createRequire(import.meta.url));
const XLSX = module.exports;

const book = (sheets) => {
  const b = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    XLSX.utils.book_append_sheet(b, XLSX.utils.aoa_to_sheet(rows), name);
  }
  return XLSX.write(b, { type: "array", bookType: "xlsx" });
};

test("reads a list with flexible headers and blank points", () => {
  const [s] = readWorkbook(book({
    Staff: [["RA"], ["Ana"], ["Bo"]],
    Nights: [["Duty schedule"], ["Date", "Pts"], ["10/31/2026", 4], ["2026-10-30", null]],
  }), XLSX);
  assert.deepEqual(s.people, ["Ana", "Bo"]);
  assert.deepEqual(s.days.map((d) => [d.date, d.points]), [["2026-10-30", null], ["2026-10-31", 4]]);
});

test("reads a calendar, its pre-assigned days, and ignores stray numbers", () => {
  const W = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const [s] = readWorkbook(book({
    // The title row carries the wrong year on purpose.
    "Spring 2026 Duty": [
      ["2025-02-01"], [null, ...W],
      [null, 1, 2, 3, 4, 5, 6, 7],
      [null, "Ana", null, null, null, "Bo", "Ana", "Holiday Duty"],
      [null, "Bo", null, null, null, "Ana", "Bo", "Cy"],
      [null, 8, null, 8, null, null, null, null],
      [null, "Cy"],
    ],
  }), XLSX);
  assert.deepEqual(s.days.map((d) => [d.date, d.taken, d.note]), [
    ["2026-02-01", ["Ana", "Bo"], ""],
    ["2026-02-05", ["Bo", "Ana"], ""],
    ["2026-02-06", ["Ana", "Bo"], ""],
    ["2026-02-07", ["Cy"], "Holiday Duty"],
    ["2026-02-08", ["Cy"], ""],
  ]);
});

test("explains bad sheets", () => {
  assert.throws(() => readWorkbook(book({ A: [["hello"]] }), XLSX), /No duty days found/);
  assert.throws(() => readWorkbook(book({ A: [["Date"], ["soon"]] }), XLSX), /isn't a date/);
  assert.throws(() => readWorkbook(book({ A: [["Date"], ["2026-01-01"], ["1/1/2026"]] }), XLSX), /twice/);
});

test("dates", () => {
  assert.equal(toDate(46326, XLSX), "2026-10-31");
  assert.equal(toDate("2026-02-30", XLSX), null);
});

test("template and results round-trip", () => {
  const days = [{ date: "2026-10-30", points: 2 }, { date: "2026-10-31", points: 4 }];
  const [s] = readWorkbook(writeTemplate(["Ana", "Bo"], days, XLSX), XLSX);
  assert.deepEqual(s.people, ["Ana", "Bo"]);
  assert.deepEqual(s.days.map(({ date, points }) => ({ date, points })), days);

  const out = XLSX.read(writeResults(["Ana", "Bo"], simulate(2, days, "snake", { each: 1 }), [["snake", 2, 0]], XLSX), { type: "array" });
  assert.deepEqual(out.SheetNames, ["Assignments", "Totals", "Formats"]);
  assert.equal(out.Sheets.Assignments.D3.v, "Bo");
});
