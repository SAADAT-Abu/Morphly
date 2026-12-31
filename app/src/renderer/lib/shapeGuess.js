/**
 * Reading a table's shape from the table itself.
 *
 * Morphly can draw eight shapes of data, and until now the person importing a
 * file had to say which one they had before Morphly had so much as looked at
 * the file. That is the wrong way round: the columns already say what they are.
 * A first column of repeated genotypes with two numeric columns beside it is
 * groups by condition; a time column and a 0/1 column is survival; a name, a
 * log2 fold change and a p value is results per row.
 *
 * So this module profiles each column and runs an ordered list of rules over
 * the profiles, most specific first. It returns the shape, how sure it is, and
 * a sentence saying why, because a guess the person cannot check is worse than
 * no guess at all. Nothing here changes the data: the answer is a suggestion
 * that fills in the shape picker, and the picker still decides.
 *
 * Two rules of the house:
 *
 *   Never guess a shape that would misread the numbers. A tidy three-column
 *   table (group, condition, value) is recognised by name and handed back with
 *   no shape at all, because Morphly wants one column per condition and
 *   pretending otherwise would quietly put the condition names in a data
 *   column.
 *
 *   Say why in words the person can act on. Every answer carries a reason
 *   naming what was counted, so a wrong guess is obvious on sight.
 */

import { isNumeric, parseNumber, splitHeader } from "./datasets";

/** The graph each shape opens on, so one list serves the dialog and the guess. */
const DEFAULT_KINDS = {
  groups: "bar",
  grouped: "bar",
  contingency: "bar",
  survival: "survival",
  xy: "scatter",
  table: "heatmap",
  results: "volcano",
  sets: "venn",
};

export const defaultKindFor = (shape) => DEFAULT_KINDS[shape] ?? "bar";

/**
 * Column names that mean "this is the X axis". A name is worth more than the
 * numbers here: a dose column with three replicates per dose is not sorted and
 * not distinct, but it is still X, and only its name says so.
 */
const X_NAMES =
  /^(x|time|t|dose|conc|concentration|hour|hours|hr|hrs|day|days|minute|minutes|min|mins|second|seconds|sec|secs|week|weeks|month|months|year|years|cycle|passage|wavelength|temperature|temp|ph|position|distance|depth|age|generation)\b/i;

/** Names that mean an effect size, as DESeq2, edgeR and limma write them. */
const EFFECT_NAMES = /log2|logfc|log_?fc|\blfc\b|fold|effect|estimate|\bcoef|\bbeta\b|logratio|avgexpr|logcpm|basemean/i;

/** Names that mean a p value, however the tool spelled it. */
const P_NAMES = /^p$|pval|p[._ ]val|padj|p[._ ]adj|\bfdr\b|qval|q[._ ]val|adj[._ ]?p/i;

/**
 * What one column is made of. Everything a rule needs is counted once here,
 * so the rules stay readable and the table is walked a single time.
 */
function profileColumn(name, values) {
  const filled = values.map((v) => String(v ?? "").trim()).filter((v) => v !== "");
  const numbers = filled.filter(isNumeric).map(parseNumber);
  const distinct = new Set(filled).size;
  let rising = numbers.length === filled.length && numbers.length > 1;
  for (let i = 1; rising && i < numbers.length; i += 1) if (numbers[i] < numbers[i - 1]) rising = false;
  // Equal steps are what separates an axis from a sorted column of
  // measurements: 0, 2, 4, 6 is a time course, 88, 92, 95, 98 is four mice
  // somebody sorted. Both rise, and only one of them is X.
  const step = rising && numbers.length > 2 ? numbers[1] - numbers[0] : NaN;
  const evenlySpaced =
    rising &&
    numbers.length > 2 &&
    step > 0 &&
    numbers.every((v, i) => i === 0 || Math.abs(v - numbers[i - 1] - step) < Math.abs(step) * 1e-9);
  return {
    name: String(name ?? "").trim(),
    filled: filled.length,
    numeric: numbers.length,
    allNumeric: filled.length > 0 && numbers.length === filled.length,
    allText: filled.length > 0 && numbers.length === 0,
    integers: numbers.length > 0 && numbers.every((n) => Number.isInteger(n)),
    nonNegative: numbers.length > 0 && numbers.every((n) => n >= 0),
    binary: filled.length > 0 && numbers.length === filled.length && numbers.every((n) => n === 0 || n === 1),
    rising,
    evenlySpaced,
    // A column of a few small whole numbers that repeat is labelling the rows
    // rather than measuring them: a replicate number, a batch, a plate.
    idLike:
      filled.length > 0 &&
      numbers.length === filled.length &&
      numbers.every((v) => Number.isInteger(v) && v >= 0 && v < 100) &&
      distinct <= 5 &&
      filled.length - distinct > 0,
    distinct,
    repeats: filled.length - distinct,
  };
}

/** Every column of a parsed table, profiled. */
export function profileTable(rows) {
  const split = splitHeader(rows);
  if (!split) return null;
  const { header, body, width } = split;
  if (width === 0 || body.length === 0) return null;
  const columns = Array.from({ length: width }, (_, i) =>
    profileColumn(header?.[i], body.map((r) => r[i] ?? "")),
  );
  return { columns, rows: body.length, width, named: Boolean(header) };
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * The shape a table looks like.
 *
 * Returns `{ shape, kind, confidence, reason }`, where `shape` is a key of
 * DATASET_KINDS and `kind` the graph to open on, or `shape: null` when the
 * layout is recognised but Morphly cannot read it yet. `confidence` is one of
 * "sure", "likely" or "unsure". A table with nothing in it gives null.
 */
export function guessShape(rows) {
  const t = profileTable(rows);
  if (!t) return null;
  const { columns: c, rows: n, width } = t;
  const numericCols = c.filter((col) => col.allNumeric).length;
  const textCols = c.filter((col) => col.allText).length;
  const first = c[0];
  const rest = c.slice(1);
  const restNumeric = rest.length > 0 && rest.every((col) => col.allNumeric);
  const answer = (shape, confidence, reason) => ({ shape, kind: defaultKindFor(shape), confidence, reason });

  // Lists of names: nothing in the table is a number, so there is nothing to
  // measure and the columns can only be sets.
  if (width >= 2 && textCols === width) {
    return answer("sets", "sure", `all ${plural(width, "column")} hold names rather than numbers`);
  }

  // Tidy (long) format, as R and Python write it. With two columns Morphly
  // already spreads it into one column per label. With more, two columns label
  // the single measurement, and Morphly has no shape for that yet, so it says
  // so rather than guessing one that would misread the numbers.
  const measured = c.filter((col) => col.allNumeric && !col.idLike).length;
  const longish = measured === 1 && textCols >= 1 && first.allText && first.repeats > 0;
  if (longish && width === 2) {
    return answer(
      "groups",
      "sure",
      `the first column repeats ${plural(first.distinct, "label")} and the second holds the numbers, so each label becomes a group`,
    );
  }
  if (longish && width >= 3) {
    const labels = width - 1;
    return {
      shape: null,
      kind: null,
      confidence: "unsure",
      reason: `this is a long table: ${plural(labels, "column")} labelling one column of numbers. Morphly wants one column per condition, so choose a shape and check how it reads`,
    };
  }

  // Survival: a time, an event flag, and at most a group. The event column is
  // the tell, since nothing else in science is a column of zeros and ones
  // beside a column of times. Two columns alone are thinner evidence than
  // three, so they are asked for more varied times before being believed.
  if (
    (width === 2 || width === 3) &&
    first.allNumeric &&
    first.nonNegative &&
    first.distinct >= (width === 3 ? 2 : 3) &&
    c[1]?.binary &&
    (width === 2 || c[2].allText)
  ) {
    return answer(
      "survival",
      "sure",
      `the first column holds times and the second is all zeros and ones${width === 3 ? ", and the third names a group" : ""}`,
    );
  }

  // Results per row: a name, an effect and a p value. Here the column names
  // carry the meaning, because that is how DESeq2, edgeR and limma write them
  // and a log2 fold change is not otherwise distinguishable from any number.
  const hasP = c.some((col) => col.allNumeric && P_NAMES.test(col.name));
  const hasEffect = c.some((col) => col.allNumeric && EFFECT_NAMES.test(col.name));
  if (hasP && hasEffect && first.allText) {
    return answer("results", "sure", "a name per row, an effect size and a p value, judging by the column names");
  }
  if (hasP && first.allText && numericCols <= 4) {
    return answer("results", "likely", "a name per row and a column that looks like a p value");
  }

  // Groups by condition: the first column names the row's group and repeats,
  // because each row is one replicate of that group.
  if (width >= 3 && first.allText && first.repeats > 0 && first.distinct >= 2 && restNumeric) {
    return answer(
      "grouped",
      "sure",
      `the first column repeats ${plural(first.distinct, "group")} and the other ${plural(width - 1, "column")} are numbers`,
    );
  }

  // Counts in categories: whole numbers, none of them negative, named down the
  // first column, in a table small enough to be a contingency table rather than
  // a matrix of measurements. This comes before the two rules below because a
  // count table and a one-replicate design look alike until the decimals are
  // counted, and there are none here.
  const countCols = rest.filter((col) => col.allNumeric && col.integers && col.nonNegative).length;
  if (width >= 2 && !first.allNumeric && countCols === rest.length && countCols >= 2 && n <= 10 && countCols <= 6) {
    return answer("contingency", "likely", `${plural(n, "row")} of whole counts, with no decimals anywhere`);
  }

  // A small design with one replicate per cell: groups down the side,
  // conditions across the top. Structurally this is the same table as a matrix
  // of measurements, so size is the only thing that separates them. Nobody
  // heatmaps a two by two, and nobody calls five hundred genes a design.
  if (width >= 3 && width <= 5 && n <= 6 && first.allText && first.repeats === 0 && restNumeric) {
    return answer(
      "grouped",
      "likely",
      `${plural(n, "group")} down the side and ${plural(width - 1, "condition")} across the top, one value in each cell`,
    );
  }

  // A table of numbers: one row per gene, patient or sample, named in the first
  // column, with measurements beside it. Any later text column is an annotation.
  if (first.allText && first.repeats === 0 && numericCols >= 2) {
    return answer(
      "table",
      "sure",
      `the first column names ${plural(n, "row")} and ${plural(numericCols, "column")} hold measurements`,
    );
  }

  // X and Y. A name that means X settles it. Otherwise a first column that only
  // ever rises is an axis rather than a group of measurements, but only once
  // there is enough of it to mean something: two or three sorted numbers happen
  // by chance in a table somebody tidied.
  if (width >= 2 && numericCols === width) {
    if (X_NAMES.test(first.name)) {
      return answer("xy", "sure", `the first column is called "${first.name}", so it reads as X`);
    }
    if (first.evenlySpaced && first.repeats === 0 && first.filled >= 4) {
      return answer("xy", "likely", "every column is numbers and the first rises in equal steps, so it reads as X");
    }
    return answer("groups", "likely", `${plural(width, "column")} of numbers with no labels, so each column is a group`);
  }

  if (width === 1 && first.allNumeric) {
    return answer("groups", "sure", "a single column of numbers, so one group");
  }

  return answer(
    "groups",
    "unsure",
    `Morphly could not tell: ${plural(width, "column")}, ${numericCols} of them numbers. Check how it reads`,
  );
}
