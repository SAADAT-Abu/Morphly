import { describe, it, expect } from "vitest";
import { analyseResults, analyseTable } from "./tableAnalysis";
import { createDataset } from "./datasets";

const table = (columns) => createDataset({ kind: "table", columns });

describe("adjusting p values in a results table", () => {
  it("leaves rows without a p value out of the correction, as p.adjust does", () => {
    const dataset = table([
      { name: "gene", values: ["a", "b", "c", "d"] },
      { name: "log2FoldChange", values: ["2", "2", "2", "2"] },
      { name: "pvalue", values: ["0.01", "", "0.02", "0.5"] },
    ]);
    const { points } = analyseResults(dataset, { kind: "volcano", adjust: "bh" });
    // R: p.adjust(c(0.01, 0.02, 0.5), "BH") is 0.03, 0.03, 0.5, not the
    // 0.04, 0.04, 0.667 that counting the blank as a fourth test would give.
    expect(points[0].adjusted).toBeCloseTo(0.03, 10);
    expect(points[2].adjusted).toBeCloseTo(0.03, 10);
    expect(points[3].adjusted).toBeCloseTo(0.5, 10);
    expect(points[1].adjusted).toBeNaN();
    expect(points[1].significant).toBe(false);
  });

  it("Bonferroni counts only the tests that were run", () => {
    const dataset = table([
      { name: "gene", values: ["a", "b", "c"] },
      { name: "log2FoldChange", values: ["2", "2", "2"] },
      { name: "pvalue", values: ["0.01", "", "0.02"] },
    ]);
    const { points } = analyseResults(dataset, { kind: "volcano", adjust: "bonferroni" });
    expect(points[0].adjusted).toBeCloseTo(0.02, 10);
    expect(points[2].adjusted).toBeCloseTo(0.04, 10);
  });
});

describe("a large heatmap", () => {
  it("does not overflow the stack finding the colour range", () => {
    const rows = 150000;
    const col = (shift) => Array.from({ length: rows }, (_, i) => String(((i * 7 + shift) % 13) - 6));
    const dataset = table([
      { name: "gene", values: Array.from({ length: rows }, (_, i) => `g${i}`) },
      { name: "s1", values: col(0) },
      { name: "s2", values: col(3) },
    ]);
    const result = analyseTable(dataset, { kind: "heatmap", scaleRows: "none", clusterRows: false });
    expect(result.error).toBeUndefined();
    expect(result.range).toEqual([-6, 6]);
  });
});

describe("clustering a very large heatmap", () => {
  it("draws in table order with a warning instead of building a huge matrix", () => {
    const rows = 4500;
    const dataset = table([
      { name: "gene", values: Array.from({ length: rows }, (_, i) => `g${i}`) },
      { name: "s1", values: Array.from({ length: rows }, (_, i) => String(i % 17)) },
      { name: "s2", values: Array.from({ length: rows }, (_, i) => String((i * 3) % 11)) },
    ]);
    const result = analyseTable(dataset, { kind: "heatmap", clusterColumns: false });
    expect(result.rowOrder.slice(0, 5)).toEqual([0, 1, 2, 3, 4]);
    expect(result.warnings.join(" ")).toMatch(/too much/);
  });
});
