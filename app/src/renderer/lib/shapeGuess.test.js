import { describe, it, expect } from "vitest";
import { guessShape, profileTable, defaultKindFor } from "./shapeGuess";
import { parseTable, datasetFromRows, DATASET_KINDS } from "./datasets";

/** A table written the way somebody would paste it, read the way Morphly reads it. */
const guess = (text) => guessShape(parseTable(text).rows);

/**
 * The eight examples printed in the Insert > Graph dialog, which are Morphly's
 * own statement of what each shape looks like. If the guess cannot place these,
 * it is wrong by the app's own documentation.
 */
const DIALOG_EXAMPLES = {
  groups: "Control\tDrug A\tDrug B\n98\t84\t64\n101\t78\t58",
  xy: "Time\tWild type\tMutant\n0\t0.05\t0.05\n4\t0.09\t0.07",
  grouped: "Genotype\tVehicle\tLPS\nWild type\t11.4\t48.2\nKnockout\t12.0\t24.1",
  contingency: "Treatment\tResponded\tDid not\nDrug\t9\t3\nPlacebo\t2\t10",
  survival: "Time\tEvent\tGroup\n12\t1\tDrug\n30\t0\tControl",
  table: "Patient\tCD44\tVIM\tGroup\nP01\t6.10\t7.19\tTumour\nP02\t6.31\t6.26\tTumour",
  results: "Gene\tlog2FC\tp value\nMYC\t3.29\t8e-14\nTP53\t-2.34\t4e-39",
  sets: "Drug A\tDrug B\tDrug C\nTP53\tMYC\tEGFR\nMYC\tEGFR\tPTEN",
};

describe("guessShape, against the dialog's own examples", () => {
  for (const [shape, text] of Object.entries(DIALOG_EXAMPLES)) {
    it(`reads the ${DATASET_KINDS[shape].label} example as ${shape}`, () => {
      const g = guess(text);
      expect(g.shape).toBe(shape);
      expect(g.confidence).not.toBe("unsure");
      expect(g.reason).toBeTruthy();
    });
  }

  it("offers a graph that shape can actually draw", () => {
    for (const [shape, text] of Object.entries(DIALOG_EXAMPLES)) {
      expect(guess(text).kind).toBe(defaultKindFor(shape));
    }
  });
});

describe("guessShape, on tables as they really arrive", () => {
  it("reads replicates per genotype and condition as grouped", () => {
    const g = guess(
      "Genotype\tVehicle\tLPS\nWT\t11.4\t48.2\nWT\t12.1\t51.0\nWT\t10.8\t46.4\nKO\t12.0\t24.1\nKO\t11.6\t22.8\nKO\t12.4\t25.9",
    );
    expect(g.shape).toBe("grouped");
    expect(g.confidence).toBe("sure");
    expect(g.reason).toContain("2 groups");
  });

  it("spreads a two column long table into groups", () => {
    const g = guess("Group\tValue\nControl\t98\nControl\t101\nDrug\t84\nDrug\t78");
    expect(g.shape).toBe("groups");
    expect(g.confidence).toBe("sure");
    // The claim in the reason has to be true of what the importer then builds.
    const ds = datasetFromRows(parseTable("Group\tValue\nControl\t98\nControl\t101\nDrug\t84\nDrug\t78").rows, {
      kind: g.shape,
    });
    expect(ds.columns.map((col) => col.name)).toEqual(["Control", "Drug"]);
  });

  it("refuses to guess a three column long table, and says why", () => {
    const g = guess(
      "genotype\tcondition\tvalue\nWT\tvehicle\t11.4\nWT\tLPS\t48.2\nKO\tvehicle\t12.0\nKO\tLPS\t24.1",
    );
    expect(g.shape).toBe(null);
    expect(g.kind).toBe(null);
    expect(g.reason).toContain("long table");
  });

  it("reads a DESeq2 results table as results", () => {
    const g = guess(
      "gene\tbaseMean\tlog2FoldChange\tpvalue\tpadj\nMYC\t4120.5\t3.29\t8e-14\t2e-11\nTP53\t980.2\t-2.34\t4e-39\t9e-36",
    );
    expect(g.shape).toBe("results");
    expect(g.kind).toBe("volcano");
  });

  it("reads limma's spelling of a p value too", () => {
    expect(guess("Gene\tlogFC\tAveExpr\tP.Value\tadj.P.Val\nA\t1.2\t7.4\t0.001\t0.01\nB\t-0.9\t6.1\t0.02\t0.09").shape).toBe(
      "results",
    );
  });

  it("reads an expression matrix as a table of numbers", () => {
    const rows = ["gene\tS1\tS2\tS3\tS4"];
    for (let i = 0; i < 40; i += 1) rows.push(`G${i}\t${i + 1}.5\t${i + 2}.5\t${i + 0.5}\t${i + 3}.5`);
    const g = guess(rows.join("\n"));
    expect(g.shape).toBe("table");
    expect(g.kind).toBe("heatmap");
  });

  it("reads one row per subject with a censoring flag as survival", () => {
    const g = guess("time\tstatus\tarm\n12\t1\tDrug\n30\t0\tDrug\n41\t1\tControl\n9\t1\tControl");
    expect(g.shape).toBe("survival");
    expect(g.kind).toBe("survival");
  });

  it("reads a dose column by its name, even with repeated doses", () => {
    const g = guess("Dose\tResponse\n0\t2.1\n0\t2.4\n10\t5.5\n10\t5.9\n100\t9.1\n100\t8.8");
    expect(g.shape).toBe("xy");
    expect(g.reason).toContain("Dose");
  });

  it("reads a long rising first column as X without a helpful name", () => {
    const g = guess("c1\tc2\n1\t2.1\n2\t2.4\n3\t5.5\n4\t5.9\n5\t9.1\n6\t8.8");
    expect(g.shape).toBe("xy");
    expect(g.confidence).toBe("likely");
  });

  it("does not call a short sorted table X and Y", () => {
    // Two or three sorted numbers happen whenever somebody tidied their columns.
    const g = guess("Control\tDrug\n98\t84\n101\t78");
    expect(g.shape).toBe("groups");
  });

  it("does not read a sorted pair of columns as X and Y", () => {
    // Somebody sorted their measurements. Every column rises, but the steps are
    // uneven, so none of them is an axis.
    const g = guess("Control\tTreated\n88\t60\n92\t64\n95\t68\n98\t71\n101\t75\n104\t79");
    expect(g.shape).toBe("groups");
  });

  it("sees a long table even when one of its labels is a number", () => {
    // The replicate column is numeric, but a handful of small repeated whole
    // numbers labels the row rather than measuring it.
    const g = guess(
      "gene\tsample\treplicate\tCt\nGAPDH\tS1\t1\t18.2\nGAPDH\tS1\t2\t18.4\nMYC\tS1\t1\t24.1\nMYC\tS1\t2\t24.3",
    );
    expect(g.shape).toBe(null);
    expect(g.reason).toContain("long table");
  });

  it("reads gene lists as sets", () => {
    expect(guess("Up in A\tUp in B\nTP53\tMYC\nMYC\tEGFR\nPTEN\t").shape).toBe("sets");
  });

  it("reads one column of numbers as a single group", () => {
    const g = guess("Weight\n22.1\n23.4\n21.8");
    expect(g.shape).toBe("groups");
    expect(g.confidence).toBe("sure");
  });
});

describe("guessShape, edges", () => {
  it("gives nothing for an empty or blank table", () => {
    expect(guessShape([])).toBe(null);
    expect(guessShape([["", ""], ["", ""]])).toBe(null);
    expect(guessShape([["Group", "Value"]])).toBe(null); // a header and no data
  });

  it("never names a shape Morphly does not have", () => {
    const texts = Object.values(DIALOG_EXAMPLES).concat([
      "a\tb\n1\tx\n2\ty",
      "1\n2\n3",
      "x\ty\tz\n\t\t\n1\t2\t3",
    ]);
    for (const text of texts) {
      const g = guess(text);
      if (g?.shape) expect(DATASET_KINDS[g.shape]).toBeTruthy();
    }
  });

  it("always explains itself when it answers", () => {
    for (const text of Object.values(DIALOG_EXAMPLES)) {
      const g = guess(text);
      expect(typeof g.reason).toBe("string");
      expect(g.reason.length).toBeGreaterThan(10);
      expect(["sure", "likely", "unsure"]).toContain(g.confidence);
    }
  });

  it("reads a decimal comma table the same as a decimal point one", () => {
    const point = guess("Genotype\tVehicle\tLPS\nWT\t11.4\t48.2\nWT\t12.1\t51.0\nKO\t12.0\t24.1\nKO\t11.6\t22.8");
    const comma = guess("Genotype\tVehicle\tLPS\nWT\t11,4\t48,2\nWT\t12,1\t51,0\nKO\t12,0\t24,1\nKO\t11,6\t22,8");
    expect(comma.shape).toBe(point.shape);
  });

  it("profiles columns without being fooled by blanks", () => {
    const t = profileTable(parseTable("a\tb\n1\t\n2\tx\n3\t").rows);
    expect(t.columns[0].allNumeric).toBe(true);
    expect(t.columns[0].filled).toBe(3);
    expect(t.columns[1].allText).toBe(true);
    expect(t.columns[1].filled).toBe(1);
  });
});
