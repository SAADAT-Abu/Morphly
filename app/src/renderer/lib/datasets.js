/**
 * Datasets: the numbers behind a graph.
 *
 * A dataset is stored in the figure file, next to the pages, so a graph can be
 * redrawn from its data on any machine and several graphs can share one set of
 * numbers. It is a list of named columns, in one of two shapes (the first two
 * of Prism's table types):
 *
 *   groups   each column is a group: control, treated, and so on
 *   grouped  two ways of grouping at once: the first column names the row's
 *            group (genotype, say) and every other column is a condition
 *            (vehicle, drug), so each row is one replicate of one group
 *   xy       the first column is X, every other column is a Y series
 *
 * Values are kept as the text that was typed or imported, so a half-typed
 * number or an empty cell survives an edit, and are read as numbers only when
 * a graph or a test needs them. A decimal comma is accepted, since figures made
 * in Spain, Germany or France often arrive that way.
 *
 * Every change to a dataset is a small operation object handed to
 * applyDatasetOp, whether it comes from the drawer under the canvas or from the
 * data window. One vocabulary for both means the two cannot disagree.
 */

import Papa from "papaparse";

export const DATASET_KINDS = {
  groups: { label: "Groups", first: "Group" },
  grouped: { label: "Groups by condition", first: "Condition" },
  contingency: { label: "Counts in categories", first: "Category" },
  survival: { label: "Survival", first: "Column" },
  xy: { label: "X and Y", first: "X" },
  table: { label: "Table of numbers", first: "Column" },
  results: { label: "Results per row", first: "Column" },
  sets: { label: "Lists of names", first: "Set" },
};

/** Datasets whose first column names things rather than measuring them. */
export const hasLabelColumn = (dataset) =>
  dataset?.kind === "grouped" ||
  dataset?.kind === "contingency" ||
  dataset?.kind === "table" ||
  dataset?.kind === "results";

/** Columns that hold words rather than measurements, by data shape. */
export function textColumns(dataset) {
  // A list of names is words from end to end.
  if (dataset?.kind === "sets") return dataset.columns.map((_, i) => i);
  if (hasLabelColumn(dataset)) return [0];
  // Survival: the time is a number; the event and the group are not.
  if (dataset?.kind === "survival") return [1, 2];
  return [];
}

let counter = 0;
export const nextDatasetId = () => `ds_${Date.now().toString(36)}_${(counter++).toString(36)}`;

/** A number from a cell, or NaN. "1,5" and " 2.25 " both read. */
export function parseNumber(text) {
  if (typeof text === "number") return text;
  let s = String(text ?? "").trim();
  if (s === "") return NaN;
  // A single comma between digits with no point is a decimal comma.
  if (/^[-+]?\d*,\d+(e[-+]?\d+)?$/i.test(s)) s = s.replace(",", ".");
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return NaN;
  return Number(s);
}

export const isNumeric = (text) => Number.isFinite(parseNumber(text));

/** How many rows the table has: the longest column. */
export const rowCount = (dataset) =>
  dataset.columns.reduce((max, c) => Math.max(max, c.values.length), 0);

/**
 * The columns a graph draws: those holding numbers, less any the graph has been
 * told to leave out.
 *
 * `hiddenColumns` lives on the graph rather than on the data, so two graphs can
 * draw different groups from one table without one changing the other, and it
 * lists columns to leave out rather than columns to keep, so a column added to
 * the table later appears instead of silently staying hidden.
 */
export function plottedGroups(dataset, plot) {
  const hidden = new Set(plot?.hiddenColumns ?? []);
  return (dataset?.columns ?? [])
    .map((_, i) => i)
    .filter((i) => !hidden.has(i) && columnNumbers(dataset, i).length > 0);
}

/**
 * Excluding a value.
 *
 * A value can be marked excluded, which leaves it in the table, visible and
 * struck through, while every graph and every test behaves as though the cell
 * were empty. Prism works this way and the reason is worth keeping: a figure
 * should carry a record of what was left out, so "we dropped that well" is
 * written down rather than remembered.
 *
 * `excluded` is an optional array of flags beside a column's values. Absent
 * means nothing in that column is excluded, and an index past its end is not
 * excluded either, so adding rows or typing in cells needs no bookkeeping. Only
 * removing a row and spreading a long table have to carry the flags along.
 *
 * Exclusion applies to numbers. A column of names is read for its labels
 * whatever its flags say, because hiding a row's name would leave the row
 * without one rather than leaving it out.
 */
export const isExcluded = (dataset, col, row) => Boolean(dataset?.columns?.[col]?.excluded?.[row]);

/** One cell as a number, or NaN when it is empty, unreadable or excluded. */
export const cellNumber = (dataset, col, row) =>
  isExcluded(dataset, col, row) ? NaN : parseNumber(dataset?.columns?.[col]?.values?.[row]);

/** How many values are excluded, for telling the user there are some. */
export const excludedCount = (dataset) =>
  (dataset?.columns ?? []).reduce((n, c) => n + (c.excluded ?? []).filter(Boolean).length, 0);

/** The numbers in one column, empty, unreadable and excluded cells left out. */
export const columnNumbers = (dataset, col) =>
  (dataset.columns[col]?.values ?? []).map((_, row) => cellNumber(dataset, col, row)).filter(Number.isFinite);

/**
 * Rows in which every one of `cols` holds a number, as arrays of numbers. For
 * paired tests and for X and Y, where values belong together by row.
 */
export function completeRows(dataset, cols) {
  const rows = [];
  for (let r = 0; r < rowCount(dataset); r += 1) {
    const row = cols.map((c) => cellNumber(dataset, c, r));
    if (row.every(Number.isFinite)) rows.push(row);
  }
  return rows;
}

/** A new dataset. Columns are padded to the same length. */
export function createDataset({ name = "Data", kind = "groups", columns = [], id = nextDatasetId() } = {}) {
  const length = Math.max(0, ...columns.map((c) => c.values?.length ?? 0));
  return {
    id,
    name,
    kind: DATASET_KINDS[kind] ? kind : "groups",
    columns: columns.map((c) => {
      const column = {
        name: String(c.name ?? ""),
        values: [...(c.values ?? []).map((v) => String(v ?? "")), ...Array(length - (c.values?.length ?? 0)).fill("")],
      };
      // The key is left off entirely when nothing is excluded, so a figure that
      // never used the feature is written exactly as it was before.
      const flags = (c.excluded ?? []).map(Boolean);
      if (flags.some(Boolean)) column.excluded = flags;
      return column;
    }),
  };
}

/** A blank table to type into. */
export function blankDataset(kind = "groups", { columns = kind === "xy" ? 2 : 3, rows = 6 } = {}) {
  if (kind === "survival") {
    return createDataset({
      name: "Data",
      kind,
      columns: ["Time", "Event", "Group"].map((name) => ({ name, values: Array(rows).fill("") })),
    });
  }
  if (kind === "table" || kind === "results") {
    return createDataset({
      name: "Data",
      kind,
      columns: [
        { name: "Name", values: Array(rows).fill("") },
        ...Array.from({ length: Math.max(1, columns - 1) }, (_, i) => ({
          name: `Column ${i + 1}`,
          values: Array(rows).fill(""),
        })),
      ],
    });
  }
  if (kind === "sets") {
    return createDataset({
      name: "Data",
      kind,
      columns: Array.from({ length: Math.max(2, columns) }, (_, i) => ({
        name: `Set ${i + 1}`,
        values: Array(rows).fill(""),
      })),
    });
  }
  const names =
    kind === "xy"
      ? ["X", ...Array.from({ length: columns - 1 }, (_, i) => `Y${i + 1}`)]
      : kind === "grouped"
      ? ["Group", ...Array.from({ length: columns - 1 }, (_, i) => `Condition ${i + 1}`)]
      : kind === "contingency"
      ? ["Group", ...Array.from({ length: columns - 1 }, (_, i) => `Category ${i + 1}`)]
      : kind === "survival"
      ? ["Time", "Event", "Group"]
      : Array.from({ length: columns }, (_, i) => `Group ${i + 1}`);
  return createDataset({
    name: "Data",
    kind,
    columns: names.map((name) => ({ name, values: Array(rows).fill("") })),
  });
}

/** Sample data, so the graph dialog can be tried without any numbers at hand. */
export function sampleDataset(kind = "groups") {
  if (kind === "grouped") {
    return createDataset({
      name: "IL-6 by genotype (sample)",
      kind: "grouped",
      columns: [
        { name: "Genotype", values: ["Wild type", "Wild type", "Wild type", "Wild type", "Knockout", "Knockout", "Knockout", "Knockout"] },
        { name: "Vehicle", values: ["11.4", "12.1", "10.8", "11.9", "12.0", "11.2", "12.6", "11.5"] },
        { name: "LPS", values: ["48.2", "52.7", "45.9", "50.3", "24.1", "27.8", "22.6", "25.9"] },
      ],
    });
  }
  if (kind === "survival") {
    return createDataset({
      name: "Survival (sample)",
      kind: "survival",
      columns: [
        { name: "Time (days)", values: ["4", "6", "8", "9", "11", "12", "14", "15", "17", "20", "22", "25", "28", "30", "32", "35", "38", "40", "42", "45"] },
        { name: "Event", values: ["1", "1", "0", "1", "1", "1", "0", "1", "1", "1", "0", "1", "1", "0", "1", "1", "0", "1", "1", "0"] },
        { name: "Group", values: [...Array(10).fill("Drug"), ...Array(10).fill("Control")] },
      ],
    });
  }
  if (kind === "contingency") {
    return createDataset({
      name: "Response by treatment (sample)",
      kind: "contingency",
      columns: [
        { name: "Treatment", values: ["Drug", "Placebo"] },
        { name: "Responded", values: ["9", "2"] },
        { name: "Did not respond", values: ["3", "10"] },
      ],
    });
  }
  if (kind === "table") {
    // Patients measured four ways, half of them tumour: a matrix for a heatmap
    // or a PCA, two columns that measure the same thing for a Bland-Altman,
    // and a class column for a ROC curve.
    return createDataset({
      name: "Markers by patient (sample)",
      kind: "table",
      columns: [
        { name: "Patient", values: ["P01", "P02", "P03", "P04", "P05", "P06", "P07", "P08", "P09", "P10", "P11", "P12"] },
        { name: "CD44", values: ["6.10", "6.31", "5.91", "5.48", "5.78", "4.10", "4.24", "5.14", "3.86", "3.77", "5.60", "4.45"] },
        { name: "VIM", values: ["7.19", "6.26", "7.07", "7.73", "5.89", "6.69", "4.29", "4.84", "4.34", "5.79", "4.86", "6.24"] },
        { name: "GAPDH", values: ["3.43", "3.15", "1.29", "2.87", "3.26", "3.39", "1.88", "2.72", "2.32", "2.45", "3.95", "2.45"] },
        { name: "CD44 by qPCR", values: ["5.48", "5.99", "5.11", "4.89", "5.24", "3.85", "3.39", "4.65", "3.95", "2.85", "5.10", "4.05"] },
        {
          name: "Group",
          values: ["Tumour", "Tumour", "Tumour", "Tumour", "Tumour", "Tumour", "Normal", "Normal", "Normal", "Normal", "Normal", "Normal"],
        },
      ],
    });
  }
  if (kind === "results") {
    // Forty genes tested for a difference: the makings of a volcano, an MA
    // plot or a forest.
    return createDataset({
      name: "Differential expression (sample)",
      kind: "results",
      columns: [
        {
          name: "Gene",
          values: ["TP53", "MYC", "EGFR", "KRAS", "BRAF", "PTEN", "AKT1", "MTOR", "CDK4", "CCND1", "RB1", "NOTCH1", "JAK2", "STAT3", "IL6", "TNF", "VEGFA", "HIF1A", "SOX2", "NANOG", "GAPDH", "ACTB", "TUBB", "RPL13A", "B2M", "SDHA", "HPRT1", "PGK1", "YWHAZ", "UBC", "CXCL8", "MMP9", "TIMP1", "COL1A1", "FN1", "CDH1", "CDH2", "SNAI1", "ZEB1", "TWIST1"],
        },
        {
          name: "log2 fold change",
          values: ["-2.342", "3.289", "2.422", "-0.312", "-0.159", "-2.599", "0.021", "0.469", "-0.172", "-0.217", "0.171", "0.125", "3.162", "2.426", "2.925", "0.243", "-0.470", "-0.160", "-0.665", "-0.451", "-0.008", "0.080", "0.173", "-0.081", "0.024", "-0.056", "0.015", "-0.142", "-0.070", "-0.024", "1.229", "2.407", "-0.342", "-0.283", "2.885", "-3.226", "3.157", "2.560", "2.472", "1.668"],
        },
        {
          name: "SE",
          values: ["0.179", "0.440", "0.215", "0.352", "0.240", "0.412", "0.349", "0.189", "0.404", "0.433", "0.421", "0.321", "0.194", "0.208", "0.428", "0.316", "0.204", "0.415", "0.342", "0.321", "0.263", "0.273", "0.222", "0.161", "0.413", "0.290", "0.314", "0.247", "0.375", "0.158", "0.262", "0.159", "0.187", "0.440", "0.347", "0.278", "0.307", "0.412", "0.253", "0.327"],
        },
        {
          name: "p value",
          values: ["4.04e-39", "8.05e-14", "1.47e-29", "0.375", "0.508", "2.87e-10", "0.952", "0.0133", "0.669", "0.616", "0.684", "0.697", "6.22e-60", "1.67e-31", "8.61e-12", "0.441", "0.0212", "0.7", "0.052", "0.16", "0.976", "0.77", "0.437", "0.615", "0.953", "0.848", "0.961", "0.564", "0.853", "0.881", "2.63e-06", "1.07e-51", "0.0668", "0.52", "9.8e-17", "5.02e-31", "8.73e-25", "5.12e-10", "1.63e-22", "3.43e-07"],
        },
        {
          name: "Mean expression",
          values: ["319.6", "464.5", "194.5", "187.2", "609.8", "481.0", "63.8", "220.8", "256.2", "62.1", "343.0", "80.2", "865.8", "314.4", "274.8", "113.5", "209.7", "18.2", "56.2", "392.2", "15.4", "735.5", "25.3", "654.4", "81.5", "673.6", "290.1", "33.2", "1241.3", "1594.3", "224.6", "171.4", "198.8", "68.9", "1020.6", "120.8", "228.9", "87.2", "108.4", "46.5"],
        },
      ],
    });
  }
  if (kind === "sets") {
    return createDataset({
      name: "Genes found by each drug (sample)",
      kind: "sets",
      columns: [
        {
          name: "Drug A",
          values: ["TP53", "MYC", "EGFR", "KRAS", "PTEN", "AKT1", "STAT3", "IL6", "VEGFA", "CDH1", "SNAI1", "ZEB1"],
        },
        {
          name: "Drug B",
          values: ["MYC", "EGFR", "BRAF", "PTEN", "MTOR", "CCND1", "STAT3", "TNF", "HIF1A", "CDH2", "ZEB1"],
        },
        {
          name: "Drug C",
          values: ["EGFR", "PTEN", "JAK2", "STAT3", "IL6", "CXCL8", "MMP9", "FN1", "CDH2", "TWIST1"],
        },
      ],
    });
  }
  if (kind === "xy") {
    return createDataset({
      name: "Growth curve (sample)",
      kind: "xy",
      columns: [
        { name: "Time (h)", values: ["0", "4", "8", "12", "16", "20", "24"] },
        { name: "Wild type", values: ["0.05", "0.09", "0.21", "0.44", "0.71", "0.86", "0.91"] },
        { name: "Mutant", values: ["0.05", "0.07", "0.12", "0.22", "0.37", "0.52", "0.61"] },
      ],
    });
  }
  return createDataset({
    name: "Cell viability (sample)",
    kind: "groups",
    columns: [
      { name: "Control", values: ["98", "101", "95", "103", "99", "97"] },
      { name: "Vehicle", values: ["97", "100", "94", "102", "96", "99"] },
      { name: "Drug A", values: ["84", "78", "90", "81", "88", "83"] },
      { name: "Drug B", values: ["64", "58", "69", "61", "55", "66"] },
    ],
  });
}

// ---------------------------------------------------------------------------
// Editing
// ---------------------------------------------------------------------------

const padTo = (values, length) =>
  values.length >= length ? values : [...values, ...Array(length - values.length).fill("")];

/** Column names nobody has used yet: "Group 4", then "Group 5". */
function freshColumnName(dataset) {
  const stem =
    dataset.kind === "xy"
      ? "Y"
      : dataset.kind === "grouped"
      ? "Condition "
      : dataset.kind === "contingency"
      ? "Category "
      : dataset.kind === "table" || dataset.kind === "results"
      ? "Column "
      : dataset.kind === "sets"
      ? "Set "
      : "Group ";
  const taken = new Set(dataset.columns.map((c) => c.name));
  for (let i = dataset.columns.length; ; i += 1) {
    const name = `${stem}${i}`;
    if (!taken.has(name)) return name;
  }
}

/**
 * Apply one edit and return the new dataset; the old one is left untouched.
 * An operation that does not apply returns the dataset as it was.
 *
 *   { op: "setCell", col, row, value }
 *   { op: "pasteBlock", col, row, cells }   cells: rows of text, grows the table
 *   { op: "renameColumn", col, name }
 *   { op: "addColumn", name? }
 *   { op: "removeColumn", col }             never the last column
 *   { op: "addRows", count }
 *   { op: "removeRow", row }
 *   { op: "rename", name }
 *   { op: "setKind", kind }
 */
export function applyDatasetOp(dataset, op) {
  const rows = rowCount(dataset);
  const columns = dataset.columns;
  switch (op?.op) {
    case "setCell": {
      if (!columns[op.col] || !(op.row >= 0)) return dataset;
      const length = Math.max(rows, op.row + 1);
      return {
        ...dataset,
        columns: columns.map((c, i) => {
          const values = padTo(c.values, length);
          if (i !== op.col) return values === c.values ? c : { ...c, values };
          const next = [...values];
          next[op.row] = String(op.value ?? "");
          return { ...c, values: next };
        }),
      };
    }
    case "pasteBlock": {
      const cells = (op.cells ?? []).filter((r) => Array.isArray(r));
      if (!cells.length || !(op.col >= 0) || !(op.row >= 0)) return dataset;
      const width = Math.max(...cells.map((r) => r.length));
      let next = dataset;
      while (next.columns.length < op.col + width) next = applyDatasetOp(next, { op: "addColumn" });
      const length = Math.max(rowCount(next), op.row + cells.length);
      return {
        ...next,
        columns: next.columns.map((c, i) => {
          const values = [...padTo(c.values, length)];
          const offset = i - op.col;
          if (offset >= 0 && offset < width) {
            cells.forEach((r, k) => {
              if (offset < r.length) values[op.row + k] = String(r[offset] ?? "");
            });
          }
          return { ...c, values };
        }),
      };
    }
    case "renameColumn":
      if (!columns[op.col]) return dataset;
      return { ...dataset, columns: columns.map((c, i) => (i === op.col ? { ...c, name: String(op.name ?? "") } : c)) };
    case "addColumn":
      return {
        ...dataset,
        columns: [...columns, { name: op.name ?? freshColumnName(dataset), values: Array(rows).fill("") }],
      };
    case "removeColumn":
      if (columns.length <= 1 || !columns[op.col]) return dataset;
      return { ...dataset, columns: columns.filter((_, i) => i !== op.col) };
    case "addRows": {
      const length = rows + Math.max(1, op.count ?? 1);
      return { ...dataset, columns: columns.map((c) => ({ ...c, values: padTo(c.values, length) })) };
    }
    case "removeRow": {
      if (!(op.row >= 0) || op.row >= rows) return dataset;
      const drop = (list) => list.filter((_, r) => r !== op.row);
      return {
        ...dataset,
        columns: columns.map((c) => {
          const next = { ...c, values: drop(padTo(c.values, rows)) };
          // Flags follow their values up a row, or the exclusion would slide
          // onto whatever took the deleted row's place.
          if (c.excluded) next.excluded = drop(padTo(c.excluded, rows).map(Boolean));
          return next;
        }),
      };
    }
    case "exclude": {
      if (!columns[op.col] || !(op.row >= 0)) return dataset;
      const on = op.on !== false;
      if (Boolean(columns[op.col].excluded?.[op.row]) === on) return dataset;
      return {
        ...dataset,
        columns: columns.map((c, i) => {
          if (i !== op.col) return c;
          const flags = [...padTo(c.excluded ?? [], Math.max(rows, op.row + 1)).map(Boolean)];
          flags[op.row] = on;
          const next = { ...c };
          if (flags.some(Boolean)) next.excluded = flags;
          else delete next.excluded;
          return next;
        }),
      };
    }
    case "rename":
      // Kept exactly as typed, spaces and all, so a name can be typed a letter at a time.
      return { ...dataset, name: String(op.name ?? "") };
    case "setKind":
      return DATASET_KINDS[op.kind] ? { ...dataset, kind: op.kind } : dataset;
    case "spread": {
      // Long format into groups. The label and value columns are replaced by
      // one column per label, so the other columns of a wider table would have
      // nowhere to go: only the two named columns survive, and the caller is
      // expected to have checked that is what the table is.
      const { labelCol = 0, valueCol = 1 } = op;
      if (!columns[labelCol] || !columns[valueCol] || labelCol === valueCol) return dataset;
      const spread = spreadColumns(columns[labelCol].values, columns[valueCol].values, columns[valueCol].excluded ?? []);
      if (spread.length < 2) return dataset;
      return createDataset({ id: dataset.id, name: dataset.name, kind: "groups", columns: spread });
    }
    default:
      return dataset;
  }
}

// ---------------------------------------------------------------------------
// Reading pasted and imported tables
// ---------------------------------------------------------------------------

/**
 * Split pasted or imported text into rows of cells, working out how it is laid
 * out rather than assuming en-US conventions:
 *
 *   delimiter  tab (anything copied from a spreadsheet), semicolon (CSV saved
 *              by Excel in much of Europe) or comma
 *   decimal    "," when numbers use a decimal comma, which only happens with a
 *              tab or semicolon delimiter
 *
 * Returns { rows, delimiter, decimal }; values are normalised to a decimal
 * point, so the rest of Morphly only ever sees one convention.
 */
export function parseTable(text) {
  const source = String(text ?? "").replace(/^﻿/, "");
  const sample = source.split(/\r?\n/).slice(0, 20).join("\n");
  const count = (ch) => (sample.match(new RegExp(ch, "g")) ?? []).length;
  const delimiter = count("\t") > 0 ? "\t" : count(";") > 0 && count(";") >= count(",") / 2 ? ";" : ",";

  const parsed = Papa.parse(source, { delimiter, skipEmptyLines: "greedy" });
  let rows = parsed.data.map((r) => r.map((cell) => String(cell ?? "").trim()));
  // Trailing empty columns (a trailing delimiter on every line) carry nothing.
  const width = Math.max(0, ...rows.map((r) => {
    let w = r.length;
    while (w > 0 && r[w - 1] === "") w -= 1;
    return w;
  }));
  rows = rows.map((r) => padTo(r.slice(0, width), width));

  const decimalComma =
    delimiter !== "," && rows.some((r) => r.some((cell) => /^[-+]?\d*,\d+(e[-+]?\d+)?$/i.test(cell)));
  if (decimalComma) {
    rows = rows.map((r) => r.map((cell) => (/^[-+]?\d*,\d+(e[-+]?\d+)?$/i.test(cell) ? cell.replace(",", ".") : cell)));
  }
  return { rows, delimiter, decimal: decimalComma ? "," : "." };
}

const DELIMITER_NAMES = { "\t": "tab", ";": "semicolon", ",": "comma" };
export const delimiterName = (d) => DELIMITER_NAMES[d] ?? "comma";

/**
 * A table split into its column names and its numbers.
 *
 * A first row with any text that is not a number is taken as column names. The
 * rule lives here rather than in each caller so that the importer and the
 * shape guess that precedes it can never disagree about where the data starts.
 */
export function splitHeader(rows) {
  const clean = (rows ?? []).filter((r) => r.some((c) => c !== ""));
  if (clean.length === 0) return null;
  const hasHeader = clean[0].some((c) => c !== "" && !isNumeric(c));
  return {
    header: hasHeader ? clean[0] : null,
    body: hasHeader ? clean.slice(1) : clean,
    width: Math.max(...clean.map((r) => r.length)),
  };
}

/**
 * Turn parsed rows into a dataset of the given kind.
 *
 * Two columns where one holds labels and the other numbers ("long" format, as
 * R and Python write it) are spread into one column per label.
 */
export function datasetFromRows(rows, { kind = "groups", name = "Imported data" } = {}) {
  const split = splitHeader(rows);
  if (!split) return null;
  const { header, body, width } = split;

  if (kind === "groups" && width === 2 && body.length > 0) {
    const firstIsLabels = body.every((r) => r[0] !== "" && !isNumeric(r[0]));
    const secondIsNumbers = body.every((r) => r[1] === "" || isNumeric(r[1]));
    if (firstIsLabels && secondIsNumbers) {
      return createDataset({
        name,
        kind,
        columns: spreadColumns(body.map((r) => r[0]), body.map((r) => r[1])),
      });
    }
  }

  const stem =
    kind === "xy"
      ? (i) => (i === 0 ? "X" : `Y${i}`)
      : kind === "grouped"
      ? (i) => (i === 0 ? "Group" : `Condition ${i}`)
      : kind === "contingency"
      ? (i) => (i === 0 ? "Group" : `Category ${i}`)
      : kind === "survival"
      ? (i) => ["Time", "Event", "Group"][i] ?? `Column ${i + 1}`
      : kind === "table" || kind === "results"
      ? (i) => (i === 0 ? "Name" : `Column ${i}`)
      : kind === "sets"
      ? (i) => `Set ${i + 1}`
      : (i) => `Group ${i + 1}`;
  const columns = Array.from({ length: width }, (_, i) => ({
    name: header?.[i] || stem(i),
    values: body.map((r) => r[i] ?? ""),
  }));
  return createDataset({ name, kind, columns });
}

/**
 * One column per label: the long format a label column and a value column
 * describe, turned into the groups Morphly draws.
 *
 * Labels keep the order they first appear in, so the graph reads down the table
 * rather than alphabetically. A row whose label is blank belongs to no group and
 * is left out.
 */
export function spreadColumns(labels, values, flags = []) {
  const groups = new Map();
  labels.forEach((raw, i) => {
    const label = String(raw ?? "").trim();
    if (label === "") return;
    if (!groups.has(label)) groups.set(label, { values: [], excluded: [] });
    const group = groups.get(label);
    group.values.push(String(values[i] ?? ""));
    group.excluded.push(Boolean(flags[i]));
  });
  return [...groups].map(([name, group]) => {
    const column = { name, values: group.values };
    if (group.excluded.some(Boolean)) column.excluded = group.excluded;
    return column;
  });
}

/**
 * Whether a dataset is a long table waiting to be spread.
 *
 * Importing a two column long table already spreads it, but a table typed by
 * hand never went through the importer, so one column names the rows and the
 * other holds every number and the graph draws a single box. Returns what the
 * spread would do, or null when the dataset is not that shape.
 */
export function suggestSpread(dataset) {
  if (dataset?.kind !== "groups" || dataset.columns.length !== 2) return null;
  const described = describeColumns(dataset);
  const labelCol = described.findIndex((c) => c.numbers === 0 && c.other >= 2);
  const valueCol = described.findIndex((c) => c.numbers >= 2 && c.other === 0);
  if (labelCol < 0 || valueCol < 0 || labelCol === valueCol) return null;
  const groups = spreadColumns(dataset.columns[labelCol].values, dataset.columns[valueCol].values);
  // One label is not a comparison, and labels that never repeat would give a
  // column of one value each, which is the table it already has.
  if (groups.length < 2 || groups.every((g) => g.values.length < 2)) return null;
  return { labelCol, valueCol, labels: groups.map((g) => g.name) };
}

/**
 * A grouped dataset read as its two factors: the row labels in the order they
 * first appear, the condition columns, and the numbers in each cell of the
 * design. Rows whose label is blank are left out, since they belong to no
 * group.
 */
export function groupedFactors(dataset) {
  const labels = dataset.columns[0]?.values ?? [];
  const conditions = dataset.columns.slice(1).map((c, i) => ({ col: i + 1, name: c.name || `Condition ${i + 1}` }));
  const levels = [];
  for (const raw of labels) {
    const label = String(raw ?? "").trim();
    if (label !== "" && !levels.includes(label)) levels.push(label);
  }
  const cells = new Map();
  levels.forEach((level) => {
    conditions.forEach((condition) => {
      const values = [];
      labels.forEach((raw, row) => {
        if (String(raw ?? "").trim() !== level) return;
        const value = parseNumber(dataset.columns[condition.col]?.values[row]);
        if (Number.isFinite(value)) values.push(value);
      });
      cells.set(`${level}|${condition.name}`, values);
    });
  });
  return {
    rowFactor: dataset.columns[0]?.name || "Group",
    columnFactor: "Condition",
    levels,
    conditions,
    valuesAt: (level, condition) => cells.get(`${level}|${condition}`) ?? [],
  };
}

/**
 * A contingency table as rows of counts, with the row and column names.
 * Blank cells count as zero, since a category nobody fell into is a zero.
 */
export function countsTable(dataset) {
  const labels = (dataset.columns[0]?.values ?? []).map((v) => String(v ?? "").trim());
  const categories = dataset.columns.slice(1).map((c, i) => c.name || `Category ${i + 1}`);
  const rows = [];
  const rowNames = [];
  labels.forEach((label, row) => {
    if (label === "") return;
    const counts = dataset.columns.slice(1).map((column) => {
      const value = parseNumber(column.values[row]);
      return Number.isFinite(value) && value >= 0 ? Math.round(value) : 0;
    });
    if (counts.some((c) => c > 0)) {
      rowNames.push(label);
      rows.push(counts);
    }
  });
  return { rows, rowNames, categories };
}

/**
 * The mean of each replicate in each condition, as a groups dataset: one
 * column per condition, one row per replicate.
 *
 * This is what a SuperPlot is really about. Cells within one dish are not
 * independent, so comparing thousands of them exaggerates how sure we are;
 * comparing the handful of replicate means does not.
 */
export function replicateMeans(dataset) {
  const { levels, conditions, valuesAt } = groupedFactors(dataset);
  return createDataset({
    name: `${dataset.name}: replicate means`,
    kind: "groups",
    columns: conditions.map((condition) => ({
      name: condition.name,
      values: levels.map((level) => {
        const values = valuesAt(level, condition.name);
        if (!values.length) return "";
        return String(values.reduce((sum, v) => sum + v, 0) / values.length);
      }),
    })),
  });
}

/**
 * What Morphly made of a table, column by column, for the "How Morphly read
 * it" panel: how many numbers each column holds and how many cells were not
 * numbers, so a column read wrongly is spotted before the graph is drawn.
 */
export function describeColumns(dataset) {
  return dataset.columns.map((c) => {
    const filled = c.values.filter((v) => String(v).trim() !== "");
    const numbers = filled.filter(isNumeric).length;
    return { name: c.name, numbers, other: filled.length - numbers };
  });
}
