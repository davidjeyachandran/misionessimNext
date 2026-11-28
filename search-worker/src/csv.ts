// CSV for the search log. Queries are typed by visitors, so a cell that
// starts with = + - @ (or a tab/CR) is prefixed with ' to stop spreadsheet
// formula injection when the file is opened in Excel or Sheets.

import type { ExportRow } from "./admin-queries";

export const CSV_HEADER = [
  "fecha_utc",
  "sitio_origen",
  "filtro",
  "busqueda",
  "resultados",
  "mejor_nivel",
  "primer_resultado",
  "clic_url",
  "clic_posicion",
  "clic_fecha_utc",
  "id",
];

function cell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const iso = (ms: number | null) => (ms ? new Date(ms).toISOString() : "");

export function toCsv(rows: ExportRow[]): string {
  const lines = [CSV_HEADER.join(",")];
  for (const r of rows) {
    lines.push(
      [iso(r.ts), r.site, r.scope, r.query, r.result_count, r.top_tier, r.top_url, r.clicked_url, r.clicked_rank, iso(r.clicked_ts), r.id]
        .map(cell)
        .join(","),
    );
  }
  // BOM so Excel opens UTF-8 (accents) correctly.
  return `﻿${lines.join("\r\n")}\r\n`;
}
