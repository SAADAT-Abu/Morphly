import { describe, it, expect } from "vitest";
import {
  replicateMeans,
  groupedFactors,
  parseNumber,
  createDataset,
  blankDataset,
  sampleDataset,
  applyDatasetOp,
  rowCount,
  columnNumbers,
  completeRows,
  parseTable,
  datasetFromRows,
  describeColumns,
  spreadColumns,
  suggestSpread,
  isExcluded,
  cellNumber,
  excludedCount,
  plottedGroups,
} from "./datasets";
import { analyseGroups } from "./analysis";

describe("parseNumber", () => {
  it("reads points, decimal commas, signs and exponents", () => {
    expect(parseNumber("2.25")).toBe(2.25);
    expect(parseNumber(" 1,5 ")).toBe(1.5);
    expect(parseNumber("-3e2")).toBe(-300);
    expect(parseNumber(".5")).toBe(0.5);
  });

  it("refuses what is not a number", () => {
    for (const bad of ["", "  ", "abc", "1,000,000", "12a", "1.2.3", null]) {
      expect(Number.isNaN(parseNumber(bad))).toBe(true);
    }
  });
});

describe("datasets", () => {
  it("pads columns to the same length", () => {
    const ds = createDataset({ columns: [{ name: "A", values: ["1", "2", "3"] }, { name: "B", values: ["4"] }] });
    expect(ds.columns[1].values).toEqual(["4", "", ""]);
    expect(rowCount(ds)).toBe(3);
  });

  it("reads a column's numbers, skipping blanks and text", () => {
    const ds = createDataset({ columns: [{ name: "A", values: ["1", "", "x", "2,5"] }] });
    expect(columnNumbers(ds, 0)).toEqual([1, 2.5]);
  });

  it("keeps only complete rows for paired data", () => {
    const ds = createDataset({
      columns: [
        { name: "A", values: ["1", "2", "3"] },
        { name: "B", values: ["4", "", "6"] },
      ],
    });
    expect(completeRows(ds, [0, 1])).toEqual([
      [1, 4],
      [3, 6],
    ]);
  });

  it("offers blank tables and sample data of both shapes", () => {
    expect(blankDataset("groups").columns.map((c) => c.name)).toEqual(["Group 1", "Group 2", "Group 3"]);
    expect(blankDataset("xy").columns[0].name).toBe("X");
    expect(sampleDataset("groups").columns).toHaveLength(4);
    expect(sampleDataset("xy").kind).toBe("xy");
  });
});

describe("applyDatasetOp", () => {
  const base = () => createDataset({ columns: [{ name: "A", values: ["1", "2"] }, { name: "B", values: ["3", "4"] }] });

  it("sets a cell, growing the table when typing below it", () => {
    const ds = base();
    const next = applyDatasetOp(ds, { op: "setCell", col: 1, row: 3, value: "9" });
    expect(next.columns[1].values).toEqual(["3", "4", "", "9"]);
    expect(next.columns[0].values).toEqual(["1", "2", "", ""]);
    expect(ds.columns[1].values).toEqual(["3", "4"]); // untouched
  });

  it("pastes a block, adding columns and rows as needed", () => {
    const next = applyDatasetOp(base(), {
      op: "pasteBlock",
      col: 1,
      row: 1,
      cells: [
        ["5", "6"],
        ["7", "8"],
      ],
    });
    expect(next.columns).toHaveLength(3);
    expect(next.columns[1].values).toEqual(["3", "5", "7"]);
    expect(next.columns[2].values).toEqual(["", "6", "8"]);
  });

  it("adds, renames and removes columns, but never the last one", () => {
    let ds = applyDatasetOp(base(), { op: "addColumn" });
    expect(ds.columns[2].name).toBe("Group 2");
    ds = applyDatasetOp(ds, { op: "renameColumn", col: 2, name: "Drug" });
    expect(ds.columns[2].name).toBe("Drug");
    ds = applyDatasetOp(ds, { op: "removeColumn", col: 0 });
    ds = applyDatasetOp(ds, { op: "removeColumn", col: 0 });
    const last = applyDatasetOp(ds, { op: "removeColumn", col: 0 });
    expect(last.columns).toHaveLength(1);
  });

  it("adds and removes rows", () => {
    let ds = applyDatasetOp(base(), { op: "addRows", count: 2 });
    expect(rowCount(ds)).toBe(4);
    ds = applyDatasetOp(ds, { op: "removeRow", row: 0 });
    expect(ds.columns[0].values).toEqual(["2", "", ""]);
  });

  it("ignores operations that do not apply", () => {
    const ds = base();
    expect(applyDatasetOp(ds, { op: "setCell", col: 5, row: 0, value: "1" })).toBe(ds);
    expect(applyDatasetOp(ds, { op: "nonsense" })).toBe(ds);
    expect(applyDatasetOp(ds, { op: "setKind", kind: "pie" })).toBe(ds);
  });
});

describe("parseTable", () => {
  it("reads comma separated values", () => {
    const t = parseTable("Control,Drug\n1.5,2\n3,4\n");
    expect(t.delimiter).toBe(",");
    expect(t.decimal).toBe(".");
    expect(t.rows).toEqual([
      ["Control", "Drug"],
      ["1.5", "2"],
      ["3", "4"],
    ]);
  });

  it("reads European CSV: semicolons and decimal commas", () => {
    const t = parseTable("﻿Control;Drug\r\n1,5;2,25\r\n3;4\r\n");
    expect(t.delimiter).toBe(";");
    expect(t.decimal).toBe(",");
    expect(t.rows[1]).toEqual(["1.5", "2.25"]);
  });

  it("reads cells copied from a spreadsheet (tabs)", () => {
    const t = parseTable("A\tB\n1\t2\n\t3\n");
    expect(t.delimiter).toBe("\t");
    expect(t.rows[2]).toEqual(["", "3"]);
  });

  it("drops empty trailing columns", () => {
    expect(parseTable("a,b,\n1,2,\n").rows[0]).toEqual(["a", "b"]);
  });
});

describe("datasetFromRows", () => {
  it("takes a text first row as column names", () => {
    const ds = datasetFromRows([
      ["WT", "KO"],
      ["1", "2"],
    ]);
    expect(ds.columns.map((c) => c.name)).toEqual(["WT", "KO"]);
    expect(ds.columns[0].values).toEqual(["1"]);
  });

  it("names columns itself when the table has no header", () => {
    const ds = datasetFromRows([["1", "2"]], { kind: "xy" });
    expect(ds.columns.map((c) => c.name)).toEqual(["X", "Y1"]);
  });

  it("spreads long format (label, value) into one column per group", () => {
    const ds = datasetFromRows([
      ["group", "value"],
      ["ctrl", "1"],
      ["drug", "5"],
      ["ctrl", "2"],
    ]);
    expect(ds.columns.map((c) => c.name)).toEqual(["ctrl", "drug"]);
    expect(ds.columns[0].values).toEqual(["1", "2"]);
    expect(ds.columns[1].values).toEqual(["5", ""]);
  });

  it("says how each column was read", () => {
    const ds = createDataset({ columns: [{ name: "A", values: ["1", "x", ""] }] });
    expect(describeColumns(ds)).toEqual([{ name: "A", numbers: 1, other: 1 }]);
  });

  it("returns null for an empty table", () => {
    expect(datasetFromRows([["", ""]])).toBeNull();
  });
});

describe("grouped tables", () => {
  const ds = createDataset({
    kind: "grouped",
    columns: [
      { name: "Genotype", values: ["WT", "WT", "KO", "KO", "  ", "WT"] },
      { name: "Vehicle", values: ["1", "3", "5", "7", "9", "x"] },
      { name: "Drug", values: ["2", "4", "6", "8", "10", "12"] },
    ],
  });

  it("reads the two factors, in the order the groups first appear", () => {
    const f = groupedFactors(ds);
    expect(f.rowFactor).toBe("Genotype");
    expect(f.levels).toEqual(["WT", "KO"]);
    expect(f.conditions.map((c) => c.name)).toEqual(["Vehicle", "Drug"]);
    // The blank label is left out, and so is the cell that is not a number.
    expect(f.valuesAt("WT", "Vehicle")).toEqual([1, 3]);
    expect(f.valuesAt("WT", "Drug")).toEqual([2, 4, 12]);
    expect(f.valuesAt("KO", "Vehicle")).toEqual([5, 7]);
  });

  it("averages each replicate for a SuperPlot", () => {
    const means = replicateMeans(ds);
    expect(means.kind).toBe("groups");
    expect(means.columns.map((c) => c.name)).toEqual(["Vehicle", "Drug"]);
    expect(means.columns[0].values).toEqual(["2", "6"]);
    expect(means.columns[1].values).toEqual(["6", "7"]);
  });
});

describe("spreading a long table into groups", () => {
  /** Two columns typed by hand: a label column and a column of numbers. */
  const typed = (labels, values, name = "Cell", valueName = "Value") =>
    createDataset({
      kind: "groups",
      columns: [
        { name, values: labels },
        { name: valueName, values },
      ],
    });

  it("keeps labels in the order they first appear", () => {
    const cols = spreadColumns(["B", "A", "B", "A"], ["1", "2", "3", "4"]);
    expect(cols.map((c) => c.name)).toEqual(["B", "A"]);
    expect(cols[0].values).toEqual(["1", "3"]);
    expect(cols[1].values).toEqual(["2", "4"]);
  });

  it("leaves out a row whose label is blank, since it belongs to no group", () => {
    const cols = spreadColumns(["A", "", "A"], ["1", "2", "3"]);
    expect(cols).toHaveLength(1);
    expect(cols[0].values).toEqual(["1", "3"]);
  });

  it("offers the spread for a hand typed Cell and Value table", () => {
    const ds = typed(["A", "A", "A", "B", "B", "B"], ["5.1", "4.8", "5.4", "2.2", "2.6", "2.1"]);
    const s = suggestSpread(ds);
    expect(s).toEqual({ labelCol: 0, valueCol: 1, labels: ["A", "B"] });
  });

  it("offers it whichever way round the two columns are typed", () => {
    const ds = createDataset({
      kind: "groups",
      columns: [
        { name: "Value", values: ["5.1", "4.8", "2.2", "2.6"] },
        { name: "Cell", values: ["A", "A", "B", "B"] },
      ],
    });
    expect(suggestSpread(ds)).toEqual({ labelCol: 1, valueCol: 0, labels: ["A", "B"] });
  });

  it("does the spread, and the result is what importing the same table gives", () => {
    const ds = typed(["A", "A", "B", "B"], ["5.1", "4.8", "2.2", "2.6"]);
    const out = applyDatasetOp(ds, { op: "spread", ...suggestSpread(ds) });
    expect(out.columns.map((c) => c.name)).toEqual(["A", "B"]);
    expect(out.columns[0].values).toEqual(["5.1", "4.8"]);
    expect(out.columns[1].values).toEqual(["2.2", "2.6"]);
    expect(out.kind).toBe("groups");
    // The same table imported rather than typed must give the same columns.
    const imported = datasetFromRows(parseTable("Cell\tValue\nA\t5.1\nA\t4.8\nB\t2.2\nB\t2.6").rows, {
      kind: "groups",
    });
    expect(out.columns).toEqual(imported.columns);
  });

  it("keeps the dataset's id and name, so graphs using it do not come loose", () => {
    const ds = typed(["A", "A", "B", "B"], ["1", "2", "3", "4"]);
    const named = { ...ds, name: "Viability" };
    const out = applyDatasetOp(named, { op: "spread", labelCol: 0, valueCol: 1 });
    expect(out.id).toBe(ds.id);
    expect(out.name).toBe("Viability");
  });

  it("does not offer a spread for tables that are not long", () => {
    // Two columns of numbers: already two groups.
    expect(suggestSpread(typed(["1", "2", "3"], ["4", "5", "6"]))).toBe(null);
    // Labels that never repeat would give a column of one value each.
    expect(suggestSpread(typed(["A", "B", "C"], ["1", "2", "3"]))).toBe(null);
    // One label is not a comparison.
    expect(suggestSpread(typed(["A", "A", "A"], ["1", "2", "3"]))).toBe(null);
    // Three columns is a different shape, and spreading would drop one.
    const wide = createDataset({
      kind: "groups",
      columns: [
        { name: "Cell", values: ["A", "A", "B", "B"] },
        { name: "Value", values: ["1", "2", "3", "4"] },
        { name: "Other", values: ["5", "6", "7", "8"] },
      ],
    });
    expect(suggestSpread(wide)).toBe(null);
    // A shape where the first column is meant to hold names.
    expect(suggestSpread({ ...typed(["A", "A", "B", "B"], ["1", "2", "3", "4"]), kind: "grouped" })).toBe(null);
  });

  it("refuses an operation that would leave fewer than two groups", () => {
    const ds = typed(["A", "A", "A"], ["1", "2", "3"]);
    expect(applyDatasetOp(ds, { op: "spread", labelCol: 0, valueCol: 1 })).toBe(ds);
    expect(applyDatasetOp(ds, { op: "spread", labelCol: 0, valueCol: 0 })).toBe(ds);
    expect(applyDatasetOp(ds, { op: "spread", labelCol: 5, valueCol: 1 })).toBe(ds);
  });
});

describe("the symptom the spread exists to fix", () => {
  it("turns a table that cannot be compared into one that can", () => {
    // Two columns typed by hand: "Cell" holding A or B, "Value" holding numbers.
    // The label column has no numbers, so it is not a group, and the graph has
    // one box with nothing to compare it against.
    const ds = createDataset({
      kind: "groups",
      columns: [
        { name: "Cell", values: ["A", "A", "A", "A", "B", "B", "B", "B"] },
        { name: "Value", values: ["98", "101", "95", "99", "64", "61", "68", "66"] },
      ],
    });
    expect(analyseGroups(ds).error).toBeTruthy();

    const out = applyDatasetOp(ds, { op: "spread", ...suggestSpread(ds) });
    expect(out.columns.map((c) => c.name)).toEqual(["A", "B"]);
    const after = analyseGroups(out);
    expect(after.error).toBeFalsy();
    expect(columnNumbers(out, 0)).toHaveLength(4);
    expect(columnNumbers(out, 1)).toHaveLength(4);
  });
});

describe("excluding a value", () => {
  const ds = () =>
    createDataset({
      kind: "groups",
      columns: [
        { name: "Control", values: ["98", "101", "95"] },
        { name: "Drug", values: ["64", "61", "68"] },
      ],
    });

  it("leaves the number in the table and out of the numbers", () => {
    const out = applyDatasetOp(ds(), { op: "exclude", row: 1, col: 0 });
    expect(out.columns[0].values[1]).toBe("101");
    expect(isExcluded(out, 0, 1)).toBe(true);
    expect(columnNumbers(out, 0)).toEqual([98, 95]);
    expect(Number.isNaN(cellNumber(out, 0, 1))).toBe(true);
    expect(excludedCount(out)).toBe(1);
  });

  it("puts it back", () => {
    let out = applyDatasetOp(ds(), { op: "exclude", row: 1, col: 0 });
    out = applyDatasetOp(out, { op: "exclude", row: 1, col: 0, on: false });
    expect(columnNumbers(out, 0)).toEqual([98, 101, 95]);
    expect(excludedCount(out)).toBe(0);
    // With nothing excluded the key is gone, so a figure that never used the
    // feature is written exactly as it was before.
    expect("excluded" in out.columns[0]).toBe(false);
  });

  it("does nothing when the value is already in that state", () => {
    const start = ds();
    expect(applyDatasetOp(start, { op: "exclude", row: 0, col: 0, on: false })).toBe(start);
    const once = applyDatasetOp(start, { op: "exclude", row: 0, col: 0 });
    expect(applyDatasetOp(once, { op: "exclude", row: 0, col: 0, on: true })).toBe(once);
  });

  it("keeps paired rows and column numbers agreeing", () => {
    // completeRows and columnNumbers must take the same view, or a paired test
    // would use a value the graph does not draw.
    const out = applyDatasetOp(ds(), { op: "exclude", row: 1, col: 1 });
    expect(columnNumbers(out, 1)).toEqual([64, 68]);
    expect(completeRows(out, [0, 1])).toEqual([
      [98, 64],
      [95, 68],
    ]);
  });

  it("follows its value up a row when a row above is deleted", () => {
    let out = applyDatasetOp(ds(), { op: "exclude", row: 2, col: 0 });
    out = applyDatasetOp(out, { op: "removeRow", row: 0 });
    expect(out.columns[0].values).toEqual(["101", "95"]);
    expect(isExcluded(out, 0, 1)).toBe(true);
    expect(columnNumbers(out, 0)).toEqual([101]);
  });

  it("survives the spread into groups", () => {
    const long = createDataset({
      kind: "groups",
      columns: [
        { name: "Cell", values: ["A", "A", "B", "B"] },
        { name: "Value", values: ["5.1", "4.8", "2.2", "2.6"], excluded: [false, true, false, false] },
      ],
    });
    const out = applyDatasetOp(long, { op: "spread", ...suggestSpread(long) });
    expect(out.columns[0].values).toEqual(["5.1", "4.8"]);
    expect(columnNumbers(out, 0)).toEqual([5.1]);
    expect(columnNumbers(out, 1)).toEqual([2.2, 2.6]);
  });

  it("leaves a group out of the statistics once every value in it is excluded", () => {
    let out = ds();
    for (const row of [0, 1, 2]) out = applyDatasetOp(out, { op: "exclude", row, col: 1 });
    expect(analyseGroups(out).error).toBeTruthy();
  });
});

describe("the groups a graph draws", () => {
  const three = createDataset({
    kind: "groups",
    columns: [
      { name: "Control", values: ["98", "101", "95"] },
      { name: "Drug", values: ["64", "61", "68"] },
      { name: "Vehicle", values: ["94", "97", "99"] },
    ],
  });

  it("draws every column with numbers by default", () => {
    expect(plottedGroups(three)).toEqual([0, 1, 2]);
    expect(plottedGroups(three, {})).toEqual([0, 1, 2]);
    expect(plottedGroups(three, { hiddenColumns: [] })).toEqual([0, 1, 2]);
  });

  it("leaves out the columns the graph names", () => {
    expect(plottedGroups(three, { hiddenColumns: [1] })).toEqual([0, 2]);
    expect(plottedGroups(three, { hiddenColumns: [0, 2] })).toEqual([1]);
  });

  it("still leaves out a column with no numbers in it", () => {
    const withText = applyDatasetOp(three, { op: "addColumn", name: "Note" });
    expect(plottedGroups(withText)).toEqual([0, 1, 2]);
  });

  it("names a column that was never there, harmlessly", () => {
    expect(plottedGroups(three, { hiddenColumns: [7] })).toEqual([0, 1, 2]);
  });

  it("runs the statistics on exactly the groups drawn", () => {
    const all = analyseGroups(three);
    const two = analyseGroups(three, { hidden: [2] });
    expect(all.comparisons).toHaveLength(3);
    expect(two.comparisons).toHaveLength(1);
    // Comparison keys are dataset column indices, so hiding a column does not
    // move the brackets a user has already chosen.
    expect(two.comparisons[0].key).toBe("0-1");
    expect(all.comparisons.map((c) => c.key)).toContain("0-1");
  });

  it("agrees with exclusion: a hidden group and an emptied group both go", () => {
    let emptied = three;
    for (const row of [0, 1, 2]) emptied = applyDatasetOp(emptied, { op: "exclude", row, col: 2 });
    expect(plottedGroups(emptied)).toEqual([0, 1]);
    expect(plottedGroups(three, { hiddenColumns: [2] })).toEqual([0, 1]);
  });
});
