// /admin: monthly search report, CSV export and the stored monthly exports.
// Server-rendered HTML, no framework, no client script. Every value from the
// log (queries are visitor input) is HTML-escaped.
//
//   GET /admin?month=YYYY-MM          dashboard (default: current UTC month)
//   GET /admin/export.csv?from&to     searches + first click, YYYY-MM-DD bounds
//   GET /admin/exports/YYYY-MM.csv    a stored monthly export from R2

import { verifyAccess } from "./access";
import { dashboard, dayRange, exportRows, monthOf, monthRange, shiftMonth, type Dashboard } from "./admin-queries";
import { exportKey } from "./cron";
import { toCsv } from "./csv";
import type { Env } from "./env";

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)} %` : "–");

const TIER_LABEL: Record<string, string> = {
  "1": "1 · frase exacta en el título",
  "2": "2 · todas las palabras en el título",
  "3": "3 · frase exacta en el texto",
  "4": "4 · todas las palabras en la página",
  "5": "5 · solo por significado",
  null: "sin resultados",
};

const SITE_LABEL: Record<string, string> = { sim: "Misiones SIM", historias: "Historias", all: "Todos" };

function table(head: string[], rows: unknown[][], empty = "Sin datos este mes."): string {
  if (!rows.length) return `<p class="muted">${esc(empty)}</p>`;
  return `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows
    .map((r) => `<tr>${r.map((c) => `<td>${typeof c === "string" && c.startsWith("<a ") ? c : esc(c)}</td>`).join("")}</tr>`)
    .join("")}</tbody></table>`;
}

function bars(perDay: Dashboard["perDay"]): string {
  if (!perDay.length) return `<p class="muted">Sin búsquedas este mes.</p>`;
  const max = Math.max(...perDay.map((d) => d.n));
  return `<div class="bars">${perDay
    .map(
      (d) =>
        `<div class="bar" title="${esc(d.day)}: ${d.n}"><span style="height:${Math.max(4, Math.round((d.n / max) * 100))}%"></span><small>${esc(d.day.slice(8))}</small></div>`,
    )
    .join("")}</div>`;
}

export function renderDashboard(month: string, d: Dashboard, exports: Array<{ key: string; size: number }>): string {
  const range = monthRange(month)!;
  const last = new Date(range.to - 1).toISOString().slice(0, 10);
  const first = new Date(range.from).toISOString().slice(0, 10);
  const link = (url: string) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(url.replace(/^https:\/\//, ""))}</a>`;

  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Búsquedas · ${esc(month)}</title>
<style>
body{font:15px/1.5 system-ui,sans-serif;color:#1d2433;max-width:1000px;margin:0 auto;padding:24px}
h1{font-size:24px;margin:0 0 4px}h2{font-size:17px;margin:32px 0 8px}
.muted{color:#696f8c}.nav{display:flex;gap:16px;align-items:center;margin:8px 0 16px}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px}
.card{border:1px solid #e6e8f0;border-radius:8px;padding:12px}.card b{display:block;font-size:24px}
table{border-collapse:collapse;width:100%;font-size:14px}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #e6e8f0;vertical-align:top}
th{color:#696f8c;font-weight:600}td:not(:first-child){white-space:nowrap}a{color:#c91430}
.bars{display:flex;align-items:flex-end;gap:3px;height:120px;border-bottom:1px solid #e6e8f0}
.bar{flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;height:100%}
.bar span{width:100%;background:#c91430;border-radius:2px 2px 0 0}.bar small{font-size:10px;color:#696f8c}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:24px}@media(max-width:700px){.grid2{grid-template-columns:1fr}}
</style></head><body>
<h1>Búsquedas en misionessim.org e Historias</h1>
<div class="nav">
  <a href="?month=${esc(shiftMonth(month, -1))}">← ${esc(shiftMonth(month, -1))}</a>
  <strong>${esc(month)}</strong>
  <a href="?month=${esc(shiftMonth(month, 1))}">${esc(shiftMonth(month, 1))} →</a>
  <a href="/admin/export.csv?from=${first}&amp;to=${last}">Descargar CSV de este mes</a>
</div>
<div class="cards">
  <div class="card"><b>${d.total}</b>búsquedas</div>
  <div class="card"><b>${pct(d.clickedSearches, d.total)}</b>con clic en un resultado</div>
  ${d.bySite.map((s) => `<div class="card"><b>${s.n}</b>desde ${esc(SITE_LABEL[s.site] ?? s.site)}</div>`).join("")}
</div>
<h2>Búsquedas por día</h2>${bars(d.perDay)}
<div class="grid2">
<div><h2>Búsquedas más frecuentes</h2>${table(
    ["Búsqueda", "Veces", "Resultados (media)"],
    d.topQueries.map((q) => [q.query, q.n, Math.round(q.avg_results)]),
  )}</div>
<div><h2>Búsquedas sin resultados</h2>${table(
    ["Búsqueda", "Veces", "Última"],
    d.zeroResults.map((q) => [q.query, q.n, new Date(q.last).toISOString().slice(0, 10)]),
    "Ninguna este mes.",
  )}</div>
</div>
<h2>Resultados más visitados</h2>${table(
    ["Página", "Clics", "Posición media"],
    d.topClicked.map((c) => [link(c.url), c.n, c.avg_rank.toFixed(1)]),
  )}
<div class="grid2">
<div><h2>Mejor nivel de coincidencia</h2>${table(
    ["Nivel", "Búsquedas", "%"],
    d.byTier.map((t) => [TIER_LABEL[String(t.tier)] ?? String(t.tier), t.n, pct(t.n, d.total)]),
  )}</div>
<div><h2>Filtro usado</h2>${table(
    ["Filtro", "Búsquedas", "%"],
    d.byScope.map((s) => [SITE_LABEL[s.scope] ?? s.scope, s.n, pct(s.n, d.total)]),
  )}</div>
</div>
<h2>Exportaciones mensuales</h2>${table(
    ["Archivo", "Tamaño"],
    exports.map((e) => {
      const name = e.key.replace(/^exports\//, "");
      return [`<a href="/admin/exports/${esc(name)}">${esc(name)}</a>`, `${Math.max(1, Math.round(e.size / 1024))} KB`];
    }),
    "Aún no hay exportaciones (se generan el día 1 de cada mes).",
  )}
<p class="muted">Se guardan 6 meses. No se registra la IP ni datos del visitante.</p>
</body></html>`;
}

const html = (body: string, status = 200) =>
  new Response(body, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });

const csv = (body: string, filename: string) =>
  new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });

export async function handleAdmin(
  request: Request,
  env: Env,
  options: { fetch?: typeof fetch; now?: number } = {},
): Promise<Response> {
  const access = await verifyAccess(request, env, options);
  if (!access.ok) {
    const msg =
      access.reason === "not_configured"
        ? "El panel aún no está configurado (Cloudflare Access)."
        : "Acceso denegado.";
    return html(`<!doctype html><meta charset="utf-8"><title>Acceso</title><p>${esc(msg)}</p>`, 403);
  }

  const url = new URL(request.url);
  const now = options.now ?? Date.now();

  if (url.pathname === "/admin/export.csv") {
    const range = dayRange(url.searchParams.get("from") ?? "", url.searchParams.get("to") ?? "");
    if (!range) return html("<p>Fechas no válidas: usa ?from=AAAA-MM-DD&amp;to=AAAA-MM-DD</p>", 400);
    const rows = await exportRows(env.DB, range);
    return csv(toCsv(rows), `busquedas-${url.searchParams.get("from")}-a-${url.searchParams.get("to")}.csv`);
  }

  const stored = /^\/admin\/exports\/(\d{4}-\d{2})\.csv$/.exec(url.pathname);
  if (stored) {
    const obj = await env.INDEX.get(exportKey(stored[1]));
    if (!obj) return html("<p>No existe esa exportación.</p>", 404);
    return csv(await obj.text(), `busquedas-${stored[1]}.csv`);
  }

  if (url.pathname === "/admin" || url.pathname === "/admin/") {
    const month = url.searchParams.get("month") ?? monthOf(now);
    const range = monthRange(month);
    if (!range) return html("<p>Mes no válido: usa ?month=AAAA-MM</p>", 400);
    const [data, listed] = await Promise.all([dashboard(env.DB, range), env.INDEX.list({ prefix: "exports/" })]);
    const exports = listed.objects.map((o) => ({ key: o.key, size: o.size })).sort((a, b) => b.key.localeCompare(a.key));
    return html(renderDashboard(month, data, exports));
  }

  return html("<p>No encontrado.</p>", 404);
}
