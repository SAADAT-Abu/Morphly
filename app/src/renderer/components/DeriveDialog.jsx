/**
 * "Make a table from this one."
 *
 * A table with one row per measurement cannot be graphed directly, because
 * Morphly's graphs want one column per group. Rather than rearrange numbers by
 * hand, say what each column means and which rows to keep, and this builds the
 * table the graph needs (lib/derive.js does the work).
 *
 * The preview is the point of the dialog. Every change redraws the first rows of
 * the table that would be made, or says in a sentence why none can be, so the
 * choices are checked here rather than in a graph that came out wrong.
 */

import React, { useMemo, useState } from "react";
import { derive, selectRows, DERIVE_TARGETS, COMPARISONS } from "../lib/derive";
import { rowCount, describeColumns } from "../lib/datasets";

const RULE_KINDS = [
  ["value", "Where a column"],
  ["columns", "Where one column beats another"],
  ["rows", "Only rows numbered"],
];

export default function DeriveDialog({ dataset, onClose, onMake }) {
  const [kind, setKind] = useState("groups");
  const [roles, setRoles] = useState({});
  const [rules, setRules] = useState([]);
  const [name, setName] = useState("");

  const target = DERIVE_TARGETS[kind];
  const described = describeColumns(dataset);
  const columnLabel = (i) =>
    `${dataset.columns[i].name || `Column ${i + 1}`} (${described[i].numbers} ${
      described[i].numbers === 1 ? "number" : "numbers"
    }${described[i].other ? `, ${described[i].other} not` : ""})`;

  const result = useMemo(() => derive(dataset, { kind, roles, rules, name }), [dataset, kind, roles, rules, name]);
  const kept = useMemo(() => selectRows(dataset, rules).length, [dataset, rules]);

  const setRole = (id, value) => setRoles((r) => ({ ...r, [id]: value === "" ? undefined : Number(value) }));
  const setRule = (i, patch) => setRules((list) => list.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const addRule = () => setRules((list) => [...list, { kind: "value", col: 0, op: "=", value: "" }]);

  // Changing the shape keeps any role the new shape also asks for, so switching
  // between groups and grouped does not start from nothing.
  const chooseKind = (next) => {
    const ids = DERIVE_TARGETS[next].roles.map((r) => r.id);
    setRoles((r) => Object.fromEntries(Object.entries(r).filter(([id]) => ids.includes(id))));
    setKind(next);
  };

  const preview = result.dataset;
  const previewRows = preview ? Math.min(5, rowCount(preview)) : 0;

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal derive-modal" role="dialog" aria-label="Make a table" onMouseDown={(e) => e.stopPropagation()}>
        <h2>Make a table from {dataset.name || "this data"}</h2>
        <p className="hint">
          {rowCount(dataset)} rows, {dataset.columns.length} columns. Say what the columns mean and which rows to use.
          The table this makes is a new one: this data is left as it is.
        </p>

        <div className="derive-body">
          <div className="derive-column">
            <label className="field">
              <span>Make</span>
              <select value={kind} onChange={(e) => chooseKind(e.target.value)}>
                {Object.entries(DERIVE_TARGETS).map(([id, t]) => (
                  <option key={id} value={id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>

            {target.roles.map((role) => (
              <label className="field" key={role.id}>
                <span>
                  {role.label}
                  {role.optional ? " (optional)" : ""}
                </span>
                <select value={roles[role.id] ?? ""} onChange={(e) => setRole(role.id, e.target.value)}>
                  <option value="">{role.optional ? "None" : "Choose a column"}</option>
                  {dataset.columns.map((_, i) => (
                    <option key={i} value={i}>
                      {columnLabel(i)}
                    </option>
                  ))}
                </select>
              </label>
            ))}

            <label className="field">
              <span>Call the new table</span>
              <input
                type="text"
                value={name}
                placeholder={`${dataset.name || "Data"} rearranged`}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          </div>

          <div className="derive-column">
            <div className="derive-rules-head">
              <strong>Rows to use</strong>
              <span className="muted">
                {kept} of {rowCount(dataset)}
              </span>
            </div>
            <p className="hint">
              With no rules every row is used. Each rule you add narrows it further, and all of them have to hold.
            </p>
            {rules.map((rule, i) => (
              <div className="derive-rule" key={i}>
                <select value={rule.kind} onChange={(e) => setRules((l) => l.map((r, k) => (k === i ? ruleOf(e.target.value) : r)))}>
                  {RULE_KINDS.map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
                {rule.kind === "rows" ? (
                  <>
                    <input
                      type="number"
                      min="1"
                      value={rule.from ?? ""}
                      placeholder="1"
                      onChange={(e) => setRule(i, { from: e.target.value === "" ? undefined : Number(e.target.value) })}
                    />
                    <span className="muted">to</span>
                    <input
                      type="number"
                      min="1"
                      value={rule.to ?? ""}
                      placeholder={String(rowCount(dataset))}
                      onChange={(e) => setRule(i, { to: e.target.value === "" ? undefined : Number(e.target.value) })}
                    />
                  </>
                ) : (
                  <>
                    <select value={rule.col ?? 0} onChange={(e) => setRule(i, { col: Number(e.target.value) })}>
                      {dataset.columns.map((c, k) => (
                        <option key={k} value={k}>
                          {c.name || `Column ${k + 1}`}
                        </option>
                      ))}
                    </select>
                    <select value={rule.op ?? "="} onChange={(e) => setRule(i, { op: e.target.value })}>
                      {COMPARISONS.map(([op, reading]) => (
                        <option key={op} value={op}>
                          {reading}
                        </option>
                      ))}
                    </select>
                    {rule.kind === "columns" ? (
                      <select value={rule.other ?? 0} onChange={(e) => setRule(i, { other: Number(e.target.value) })}>
                        {dataset.columns.map((c, k) => (
                          <option key={k} value={k}>
                            {c.name || `Column ${k + 1}`}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={rule.value ?? ""}
                        placeholder="value"
                        onChange={(e) => setRule(i, { value: e.target.value })}
                      />
                    )}
                  </>
                )}
                <button
                  className="ghost small"
                  aria-label="Remove this rule"
                  onClick={() => setRules((l) => l.filter((_, k) => k !== i))}
                >
                  ×
                </button>
              </div>
            ))}
            <button className="ghost small" onClick={addRule}>
              + Rule
            </button>
          </div>
        </div>

        <div className="derive-preview">
          {result.error ? (
            <p className="hint warn">{result.error}</p>
          ) : (
            <>
              <p className="hint">
                {preview.columns.length} {preview.columns.length === 1 ? "column" : "columns"}, {rowCount(preview)}{" "}
                {rowCount(preview) === 1 ? "row" : "rows"}, from {result.rows} of this table's rows.
              </p>
              <table className="table-preview">
                <thead>
                  <tr>
                    {preview.columns.map((c, i) => (
                      <th key={i}>{c.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: previewRows }, (_, r) => (
                    <tr key={r}>
                      {preview.columns.map((c, i) => (
                        <td key={i}>{c.values[r]}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {rowCount(preview) > previewRows && <p className="hint">and {rowCount(preview) - previewRows} more rows</p>}
            </>
          )}
        </div>

        <div className="modal-actions">
          <button className="ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="primary" disabled={!preview} onClick={() => onMake(preview)}>
            Make the table
          </button>
        </div>
      </div>
    </div>
  );
}

/** A fresh rule of the chosen kind, so switching kinds does not leave stale fields. */
function ruleOf(kind) {
  if (kind === "rows") return { kind, from: undefined, to: undefined };
  if (kind === "columns") return { kind, col: 0, op: ">", other: 1 };
  return { kind: "value", col: 0, op: "=", value: "" };
}
