# Test data for Morphly graphs

Twenty-eight small tables for trying the graph features. Each one exercises
something different: a file format, a shape of data, or a statistical case.
The expected result below is what Morphly works out from the file, so anything
that differs is worth telling me about. Files 01 to 13 are described in the
table; files 14 to 28 (grouped, contingency, survival, tables, differential
expression results, sets, XY and long format) do not have their expected
results written down yet.

Import a file with Insert, Graph, then "Import CSV", or open the Data tab in
the left sidebar and use "Import CSV". The long format file is a TSV: pick it
with the file type set to Tables, or paste its contents instead.

| File | What it is for | What Morphly should do |
|---|---|---|
| 01_groups_viability.csv | The ordinary case: 4 groups, 6 wells each | One-way ANOVA, F(3, 20) = 245.5, p < 0.0001; 5 of 6 comparisons significant |
| 02_groups_european_semicolon.csv | A CSV as Excel writes it in Germany or Spain: semicolons and decimal commas | Read as semicolon separated with a decimal comma; one-way ANOVA, F(2, 21) = 63.8 |
| 03_groups_unequal_n.csv | Groups of different sizes (8, 5 and 7) | One-way ANOVA, F(2, 17) = 11.3; the methods sentence should say n = 5 to 8 per group |
| 04_groups_skewed_nonnormal.csv | Strongly skewed values, as a lognormal assay | Kruskal-Wallis, H(2) = 15.5, with Dunn's test; the reason should mention Shapiro-Wilk |
| 05_groups_unequal_variance.csv | One batch far more variable than the others | Welch's ANOVA, F(2, 11.0) = 37.0, with Games-Howell; the reason should mention Brown-Forsythe |
| 06_paired_before_after.csv | The same 10 subjects before and after | Unpaired: t(18) = 2.28, p = 0.035. Tick "Paired" and it becomes t(9) = 9.26, p < 0.0001 |
| 07_long_format_tabs.tsv | Long format (label, value) with tabs, as R and pandas write it | Spread into three groups named ctrl, siRNA and siRNA+rescue; one-way ANOVA |
| 08_two_small_groups.csv | Two groups of 5 | Unpaired t test, t(8) = 7.52. Choose Mann-Whitney by hand and it should say "(exact)" |
| 09_repeated_measures.csv | 9 subjects at three time points, with big differences between subjects | Unpaired: F(2, 24) = 12.7. Tick "Paired": repeated measures ANOVA, F(2, 16) = 305.8. A good demonstration of why pairing matters |
| 10_xy_growth_curve.csv | X and Y: two growth curves over 24 hours | Points and lines, two series with a legend. Tick the straight-line fit: R² of 0.97 and 0.92, which is the point, since the curves are sigmoid rather than straight |
| 11_xy_standard_curve.csv | X and Y: a protein standard curve | Scatter with a straight-line fit, slope 0.0041, R² = 0.996 |
| 12_messy_cells.csv | Deliberately messy: "n/a", an empty cell, "<0.01", and "1,234.5" with a thousands separator | Bad cells are marked red in the table and left out. The thousands separator splits that row, which makes a stray third column: Morphly should warn that it has fewer than 2 values and leave it out of the test, not refuse to run |
| 13_many_groups_long_names.csv | 12 groups with long names | Group names rotated to 45 degrees, 66 comparisons, 43 of them significant. Untick most of them: this is the case where the brackets need managing |

Things worth checking on any of them:

- The graph redraws as you type in the table under the canvas.
- Switching between bar, dot plot and box and whiskers.
- SD against SEM against 95% CI.
- Export to SVG and open it in Inkscape: the graph should be real vectors with
  selectable text.
- Insert a panel layout first, select one panel, then insert the graph: it
  should fill that panel.

These files are made up, not real measurements.
