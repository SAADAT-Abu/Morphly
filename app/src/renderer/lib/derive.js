/**
 * Making one table out of another.
 *
 * A table arrives as one row per measurement, which is how R, pandas and most
 * instruments write it, and Morphly draws tables where one column is one group.
 * Rather than ask people to rearrange their numbers by hand, this builds a new
 * table from an old one: say which column means what, say which rows to keep,
 * and out comes a table of the shape the graph needs.
 *
 * This is Prism's "Extract and rearrange", and the two ideas worth borrowing
 * from it are both about reproducibility.
 *
 * Roles, not selections. The person says "this column holds the values, that
 * one names the group", and the shape follows from the meaning. A dragged range
 * of cells says nothing about meaning, is recorded nowhere, and slides the
 * moment a row is inserted.
 *
 * Rows by rule, not by hand. A row is kept because it satisfies a stated test,
 * so the choice can be read back, checked by a reviewer and reapplied when the
 * numbers change. Several rules narrow together, all of them having to hold.
 *
 * The result is an ordinary dataset, made once here rather than kept tied to its
 * source, so nothing recomputes under a figure that has already been laid out.
 * The cost of that choice is that editing the original does not update the table
 * made from it: the table has to be made again. Prism keeps the link instead,
 * and doing the same here would mean storing the recipe in the figure and
 * re-running it on open, which is a larger change than this one.
 */

import { createDataset, parseNumber, rowCount, spreadColumns, isExcluded } from "./datasets";

/** The shapes that can be built this way, and what each one needs to be told. */
export const DERIVE_TARGETS = {
  groups: {
    label: "Groups (each column a group)",
    roles: [
      { id: "value", label: "Column holding the values", numeric: true },
      { id: "group", label: "Column naming each row's group" },
    ],
  },
  grouped: {
    label: "Groups by condition",
    roles: [
      { id: "value", label: "Column holding the values", numeric: true },
      { id: "group", label: "Column naming the group (down the side)" },
      { id: "condition", label: "Column naming the condition (across the top)" },
    ],
  },
  xy: {
    label: "X and Y",
    roles: [
      { id: "x", label: "Column holding X", numeric: true },
      { id: "y", label: "Column holding Y", numeric: true },
      { id: "series", label: "Column naming the series", optional: true },
    ],
  },
};

/** How a row can be tested. Equality also works on names, the rest need numbers. */
export const COMPARISONS = [
  [">", "is greater than"],
  [">=", "is at least"],
  ["<", "is less than"],
  ["<=", "is at most"],
  ["=", "is"],
  ["!=", "is not"],
];

const compare = (left, right, op) => {
  const a = parseNumber(left);
  const b = parseNumber(right);
  if (Number.isFinite(a) && Number.isFinite(b)) {
    if (op === ">") return a > b;
    if (op === ">=") return a >= b;
    if (op === "<") return a < b;
    if (op === "<=") return a <= b;
    if (op === "=") return a === b;
    return a !== b;
  }
  // Not numbers on both sides, so only being the same or not means anything.
  const x = String(left ?? "").trim().toLowerCase();
  const y = String(right ?? "").trim().toLowerCase();
  if (op === "=") return x === y;
  if (op === "!=") return x !== y;
  return false;
};

const cell = (dataset, col, row) => String(dataset.columns[col]?.values?.[row] ?? "").trim();

/**
 * Which rows of a table a list of rules keeps, as row indices.
 *
 * Three kinds of rule, as Prism has: a range of row numbers, a column against a
 * value, and a column against another column. Every rule has to hold, so adding
 * one can only ever narrow the result. A rule that names a column which is not
 * there is ignored rather than silently keeping nothing.
 */
export function selectRows(dataset, rules = []) {
  const rows = rowCount(dataset);
  const keep = [];
  for (let row = 0; row < rows; row += 1) {
    let ok = true;
    for (const rule of rules) {
      if (!rule || ok === false) break;
      if (rule.kind === "rows") {
        const from = Number.isFinite(rule.from) ? rule.from : 1;
        const to = Number.isFinite(rule.to) ? rule.to : rows;
        if (row + 1 < from || row + 1 > to) ok = false;
      } else if (rule.kind === "value") {
        if (!dataset.columns[rule.col]) continue;
        if (!compare(cell(dataset, rule.col, row), rule.value, rule.op ?? "=")) ok = false;
      } else if (rule.kind === "columns") {
        if (!dataset.columns[rule.col] || !dataset.columns[rule.other]) continue;
        if (!compare(cell(dataset, rule.col, row), cell(dataset, rule.other, row), rule.op ?? "=")) ok = false;
      }
    }
    if (ok) keep.push(row);
  }
  return keep;
}

/** Distinct values of a column over the chosen rows, in the order they appear. */
const levels = (dataset, col, rows) => {
  const seen = [];
  for (const row of rows) {
    const value = cell(dataset, col, row);
    if (value !== "" && !seen.includes(value)) seen.push(value);
  }
  return seen;
};

/** A row is only usable if its value cell holds a number and is not excluded. */
const usable = (dataset, col, row) =>
  !isExcluded(dataset, col, row) && Number.isFinite(parseNumber(cell(dataset, col, row)));

/**
 * Build a table of `kind` from `dataset`.
 *
 * Returns `{ dataset }`, or `{ error }` with a sentence saying what is missing.
 * Rules narrow which rows are read; roles say what each column means. Values
 * that are excluded in the source stay out of the result, since excluding one
 * is a statement about the measurement and not about one table.
 */
export function derive(dataset, { kind = "groups", roles = {}, rules = [], name = "" } = {}) {
  const target = DERIVE_TARGETS[kind];
  if (!target) return { error: `Morphly cannot build a ${kind} table this way.` };
  for (const role of target.roles) {
    if (role.optional) continue;
    if (!(roles[role.id] >= 0) || !dataset.columns[roles[role.id]]) {
      return { error: `Choose a ${role.label.toLowerCase()}.` };
    }
  }
  const rows = selectRows(dataset, rules);
  if (rows.length === 0) return { error: "No rows are left once those rules are applied." };
  const named = name.trim() || `${dataset.name || "Data"} rearranged`;
  const made = (columns) =>
    columns.length === 0
      ? { error: "That leaves nothing to draw. Check the columns you chose." }
      : { dataset: createDataset({ name: named, kind, columns }), rows: rows.length };

  if (kind === "groups") {
    const { value, group } = roles;
    const keep = rows.filter((row) => usable(dataset, value, row));
    return made(
      spreadColumns(
        keep.map((row) => cell(dataset, group, row)),
        keep.map((row) => cell(dataset, value, row)),
      ),
    );
  }

  if (kind === "grouped") {
    const { value, group, condition } = roles;
    if (!(condition >= 0) || !dataset.columns[condition]) return { error: "Choose a column naming the condition." };
    const keep = rows.filter((row) => usable(dataset, value, row));
    const groups = levels(dataset, group, keep);
    const conditions = levels(dataset, condition, keep);
    if (conditions.length === 0) return { error: "No conditions were found in that column." };
    // One cell of the design holds every replicate of that group and condition.
    const byCell = new Map();
    for (const row of keep) {
      const key = `${cell(dataset, group, row)}\u0000${cell(dataset, condition, row)}`;
      if (!byCell.has(key)) byCell.set(key, []);
      byCell.get(key).push(cell(dataset, value, row));
    }
    const at = (g, c, i) => byCell.get(`${g}\u0000${c}`)?.[i] ?? "";
    const labels = [];
    const columns = conditions.map((c) => ({ name: c, values: [] }));
    for (const g of groups) {
      // As many rows as the busiest cell of this group needs.
      const replicates = Math.max(...conditions.map((c) => byCell.get(`${g}\u0000${c}`)?.length ?? 0));
      for (let i = 0; i < replicates; i += 1) {
        labels.push(g);
        conditions.forEach((c, k) => columns[k].values.push(at(g, c, i)));
      }
    }
    return made([{ name: dataset.columns[group].name || "Group", values: labels }, ...columns]);
  }

  // X and Y. A Morphly xy table has one X column with a Y column per series
  // beside it, so the X values are the ones seen in the chosen rows and a series
  // that has no measurement at some X leaves that cell blank.
  const { x, y, series } = roles;
  const keep = rows.filter((row) => usable(dataset, x, row) && usable(dataset, y, row));
  if (keep.length === 0) return { error: "No row has a number in both of those columns." };
  const hasSeries = series >= 0 && Boolean(dataset.columns[series]);
  const names = hasSeries ? levels(dataset, series, keep) : [dataset.columns[y].name || "Y"];
  const xs = [];
  for (const row of keep) {
    const value = cell(dataset, x, row);
    if (!xs.includes(value)) xs.push(value);
  }
  xs.sort((a, b) => parseNumber(a) - parseNumber(b));
  const grid = new Map();
  for (const row of keep) {
    const name = hasSeries ? cell(dataset, series, row) : names[0];
    grid.set(`${cell(dataset, x, row)}\u0000${name}`, cell(dataset, y, row));
  }
  return made([
    { name: dataset.columns[x].name || "X", values: xs },
    ...names.map((n) => ({ name: n, values: xs.map((v) => grid.get(`${v}\u0000${n}`) ?? "") })),
  ]);
}
