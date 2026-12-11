import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { it, expect } from "vitest";
import { createDataset } from "../lib/datasets";
import DataGrid from "./DataGrid";

it("shows n/a for a single observation without hiding real zero or filling empty groups", () => {
  const dataset = createDataset({
    columns: [
      { name: "Single", values: ["10", ""] },
      { name: "Repeated", values: ["10", "10"] },
      { name: "Empty", values: ["", ""] },
    ],
  });
  const html = renderToStaticMarkup(React.createElement(DataGrid, { dataset, onOp() {}, extended: true }));
  const values = (label) => {
    const row = html.split('<td class="row-head">' + label + "</td>")[1].split("</tr>")[0];
    return [...row.matchAll(/<td class="summary">(.*?)<\/td>/g)].map((match) => match[1]);
  };
  expect(values("SD")).toEqual(["n/a", "0", ""]);
  expect(values("SEM")).toEqual(["n/a", "0", ""]);
  expect(values("95% CI")).toEqual(["n/a", "± 0", ""]);
  expect(values("Mean")).toEqual(["10", "10", ""]);
  expect(values("n")).toEqual(["1", "2", "0"]);
});
