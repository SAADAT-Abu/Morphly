import { describe, it, expect } from "vitest";
import { derive, selectRows, DERIVE_TARGETS, COMPARISONS } from "./derive";
import { createDataset, applyDatasetOp, columnNumbers, DATASET_KINDS } from "./datasets";
import { analyseGroups, analyseGrouped } from "./analysis";

/** A tidy table, the way R or pandas writes one. */
const tidy = () =>
  createDataset({
    name: "Assay",
    kind: "table",
    columns: [
      { name: "genotype", values: ["WT", "WT", "WT", "WT", "KO", "KO", "KO", "KO"] },
      { name: "condition", values: ["vehicle", "vehicle", "LPS", "LPS", "vehicle", "vehicle", "LPS", "LPS"] },
      { name: "expression", values: ["5.0", "5.2", "7.4", "7.6", "3.1", "3.3", "5.5", "5.7"] },
      { name: "plate", values: ["1", "2", "1", "2", "1", "2", "1", "2"] },
    ],
  });

describe("selecting rows by rule", () => {
  it("keeps everything when there are no rules", () => {
    expect(selectRows(tidy())).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it("keeps a range of row numbers, counted from 1", () => {
    expect(selectRows(tidy(), [{ kind: "rows", from: 2, to: 4 }])).toEqual([1, 2, 3]);
    expect(selectRows(tidy(), [{ kind: "rows", from: 7 }])).toEqual([6, 7]);
    expect(selectRows(tidy(), [{ kind: "rows", to: 2 }])).toEqual([0, 1]);
  });

  it("compares a column against a value, by number or by name", () => {
    expect(selectRows(tidy(), [{ kind: "value", col: 0, op: "=", value: "KO" }])).toEqual([4, 5, 6, 7]);
    expect(selectRows(tidy(), [{ kind: "value", col: 0, op: "!=", value: "KO" }])).toEqual([0, 1, 2, 3]);
    // 7.4, 7.6 and 5.7. Row 7 holds exactly 5.5, which is not greater than it.
    expect(selectRows(tidy(), [{ kind: "value", col: 2, op: ">", value: "5.5" }])).toEqual([2, 3, 7]);
    expect(selectRows(tidy(), [{ kind: "value", col: 2, op: ">=", value: "5.5" }])).toEqual([2, 3, 6, 7]);
    expect(selectRows(tidy(), [{ kind: "value", col: 2, op: "<=", value: "3.3" }])).toEqual([4, 5]);
  });

  it("ignores case and padding when matching a name", () => {
    expect(selectRows(tidy(), [{ kind: "value", col: 0, op: "=", value: " ko " }])).toEqual([4, 5, 6, 7]);
  });

  it("compares one column against another", () => {
    const ds = createDataset({
      columns: [
        { name: "before", values: ["10", "20", "30"] },
        { name: "after", values: ["12", "18", "44"] },
      ],
    });
    expect(selectRows(ds, [{ kind: "columns", col: 1, op: ">", other: 0 }])).toEqual([0, 2]);
  });

  it("narrows when rules are combined, never widens", () => {
    const both = selectRows(tidy(), [
      { kind: "value", col: 0, op: "=", value: "WT" },
      { kind: "value", col: 1, op: "=", value: "LPS" },
    ]);
    expect(both).toEqual([2, 3]);
    for (const row of both) expect(selectRows(tidy(), [{ kind: "value", col: 0, op: "=", value: "WT" }])).toContain(row);
  });

  it("ignores a rule naming a column that is not there", () => {
    expect(selectRows(tidy(), [{ kind: "value", col: 9, op: "=", value: "WT" }])).toHaveLength(8);
    expect(selectRows(tidy(), [{ kind: "columns", col: 0, op: ">", other: 9 }])).toHaveLength(8);
  });
});

describe("building a groups table", () => {
  it("turns a tidy table into one column per group", () => {
    const { dataset } = derive(tidy(), { kind: "groups", roles: { value: 2, group: 0 } });
    expect(dataset.kind).toBe("groups");
    expect(dataset.columns.map((c) => c.name)).toEqual(["WT", "KO"]);
    expect(columnNumbers(dataset, 0)).toEqual([5.0, 5.2, 7.4, 7.6]);
    expect(columnNumbers(dataset, 1)).toEqual([3.1, 3.3, 5.5, 5.7]);
    // And it is a table the statistics will accept, which is the whole point.
    expect(analyseGroups(dataset).error).toBeFalsy();
  });

  it("obeys the rules while it does it", () => {
    const { dataset } = derive(tidy(), {
      kind: "groups",
      roles: { value: 2, group: 0 },
      rules: [{ kind: "value", col: 1, op: "=", value: "LPS" }],
    });
    expect(columnNumbers(dataset, 0)).toEqual([7.4, 7.6]);
    expect(columnNumbers(dataset, 1)).toEqual([5.5, 5.7]);
  });

  it("leaves out a value excluded in the source table", () => {
    const source = applyDatasetOp(tidy(), { op: "exclude", row: 0, col: 2 });
    const { dataset } = derive(source, { kind: "groups", roles: { value: 2, group: 0 } });
    expect(columnNumbers(dataset, 0)).toEqual([5.2, 7.4, 7.6]);
  });

  it("names the new table after the one it came from", () => {
    expect(derive(tidy(), { kind: "groups", roles: { value: 2, group: 0 } }).dataset.name).toBe("Assay rearranged");
    expect(derive(tidy(), { kind: "groups", roles: { value: 2, group: 0 }, name: "LPS only" }).dataset.name).toBe("LPS only");
  });
});

describe("building a grouped table", () => {
  it("puts groups down the side and conditions across the top", () => {
    const { dataset } = derive(tidy(), { kind: "grouped", roles: { value: 2, group: 0, condition: 1 } });
    expect(dataset.kind).toBe("grouped");
    expect(dataset.columns.map((c) => c.name)).toEqual(["genotype", "vehicle", "LPS"]);
    expect(dataset.columns[0].values).toEqual(["WT", "WT", "KO", "KO"]);
    expect(columnNumbers(dataset, 1)).toEqual([5.0, 5.2, 3.1, 3.3]);
    expect(columnNumbers(dataset, 2)).toEqual([7.4, 7.6, 5.5, 5.7]);
    expect(analyseGrouped(dataset).error).toBeFalsy();
  });

  it("gives a group as many rows as its busiest cell needs", () => {
    const uneven = createDataset({
      columns: [
        { name: "g", values: ["A", "A", "A", "B"] },
        { name: "c", values: ["x", "x", "y", "x"] },
        { name: "v", values: ["1", "2", "3", "4"] },
      ],
    });
    const { dataset } = derive(uneven, { kind: "grouped", roles: { value: 2, group: 0, condition: 1 } });
    expect(dataset.columns[0].values).toEqual(["A", "A", "B"]);
    expect(dataset.columns[1].values).toEqual(["1", "2", "4"]);
    // A's second replicate has no y measurement, so that cell stays empty.
    expect(dataset.columns[2].values).toEqual(["3", "", ""]);
  });
});

describe("building an X and Y table", () => {
  const curve = () =>
    createDataset({
      name: "Growth",
      columns: [
        { name: "hour", values: ["0", "2", "4", "0", "2", "4"] },
        { name: "od", values: ["0.05", "0.20", "0.60", "0.05", "0.11", "0.25"] },
        { name: "strain", values: ["WT", "WT", "WT", "mut", "mut", "mut"] },
      ],
    });

  it("makes one X column with a Y column per series", () => {
    const { dataset } = derive(curve(), { kind: "xy", roles: { x: 0, y: 1, series: 2 } });
    expect(dataset.columns.map((c) => c.name)).toEqual(["hour", "WT", "mut"]);
    expect(dataset.columns[0].values).toEqual(["0", "2", "4"]);
    expect(columnNumbers(dataset, 1)).toEqual([0.05, 0.2, 0.6]);
    expect(columnNumbers(dataset, 2)).toEqual([0.05, 0.11, 0.25]);
  });

  it("sorts X, whatever order the rows were in", () => {
    const shuffled = createDataset({
      columns: [
        { name: "dose", values: ["100", "1", "10"] },
        { name: "response", values: ["9", "1", "5"] },
      ],
    });
    const { dataset } = derive(shuffled, { kind: "xy", roles: { x: 0, y: 1 } });
    expect(dataset.columns[0].values).toEqual(["1", "10", "100"]);
    expect(columnNumbers(dataset, 1)).toEqual([1, 5, 9]);
  });

  it("leaves a cell blank where a series was not measured", () => {
    const gappy = createDataset({
      columns: [
        { name: "t", values: ["0", "1", "0"] },
        { name: "y", values: ["1", "2", "3"] },
        { name: "s", values: ["A", "A", "B"] },
      ],
    });
    const { dataset } = derive(gappy, { kind: "xy", roles: { x: 0, y: 1, series: 2 } });
    expect(dataset.columns[0].values).toEqual(["0", "1"]);
    expect(dataset.columns[2].values).toEqual(["3", ""]);
  });

  it("works without a series column", () => {
    const { dataset } = derive(curve(), { kind: "xy", roles: { x: 0, y: 1 } });
    expect(dataset.columns).toHaveLength(2);
    expect(dataset.columns[1].name).toBe("od");
  });
});

describe("saying no clearly", () => {
  it("asks for a role it has not been given", () => {
    expect(derive(tidy(), { kind: "groups", roles: { value: 2 } }).error).toMatch(/group/i);
    expect(derive(tidy(), { kind: "grouped", roles: { value: 2, group: 0 } }).error).toMatch(/condition/i);
    expect(derive(tidy(), { kind: "xy", roles: { x: 0 } }).error).toMatch(/y/i);
  });

  it("refuses a shape it cannot build this way", () => {
    expect(derive(tidy(), { kind: "survival", roles: {} }).error).toBeTruthy();
    expect(derive(tidy(), { kind: "sets", roles: {} }).error).toBeTruthy();
  });

  it("says so when the rules leave nothing", () => {
    const out = derive(tidy(), {
      kind: "groups",
      roles: { value: 2, group: 0 },
      rules: [{ kind: "value", col: 0, op: "=", value: "nothing called this" }],
    });
    expect(out.error).toMatch(/no rows/i);
    expect(out.dataset).toBeUndefined();
  });

  it("says so when the value column holds no numbers", () => {
    expect(derive(tidy(), { kind: "groups", roles: { value: 0, group: 1 } }).error).toBeTruthy();
    expect(derive(tidy(), { kind: "xy", roles: { x: 0, y: 1 } }).error).toMatch(/number/i);
  });
});

describe("what the targets declare", () => {
  it("only offers shapes Morphly has", () => {
    for (const kind of Object.keys(DERIVE_TARGETS)) expect(DATASET_KINDS[kind]).toBeTruthy();
  });

  it("gives every role a label, and every comparison a plain reading", () => {
    for (const target of Object.values(DERIVE_TARGETS)) {
      expect(target.label).toBeTruthy();
      for (const role of target.roles) expect(role.label.length).toBeGreaterThan(4);
    }
    for (const [op, reading] of COMPARISONS) expect(op && reading).toBeTruthy();
  });
});
