"use client";

import { useState } from "react";
import { Badge, Card, ORDER_STATUS } from "./ui";
import { CATEGORIES, CURRENT_MONTH, MONTHS, SALES_2025, SALES_2026, clientById, fmtDate, money, orderTotal, type Order } from "./data";

/* ── Gráfica de líneas: 2026 vs 2025 (dos series, leyenda + etiquetas directas) ── */
function LineChart({ range }: { range: 6 | 12 }) {
  const [hover, setHover] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const W = 640;
  const H = 260;
  const pad = { l: 44, r: 56, t: 16, b: 28 };
  const start = range === 6 ? CURRENT_MONTH - 5 : 0;
  const end = range === 6 ? CURRENT_MONTH : 11;
  const idx = Array.from({ length: end - start + 1 }, (_, i) => start + i);
  const max = 700;
  const x = (i: number) => pad.l + ((i - start) / (end - start)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - v / max) * (H - pad.t - pad.b);
  const path = (data: number[], upTo: number) =>
    idx
      .filter((i) => i <= upTo)
      .map((i, k) => `${k ? "L" : "M"}${x(i).toFixed(1)},${y(data[i]!).toFixed(1)}`)
      .join(" ");
  const last2026 = Math.min(end, CURRENT_MONTH);
  const ticks = [0, 175, 350, 525, 700];
  const slot = (W - pad.l - pad.r) / (idx.length - 1);

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Ventas mensuales</h2>
          <p className="text-sm text-[var(--text-secondary)]">Miles de pesos · comparación anual</p>
        </div>
        <div className="flex items-center gap-4 text-sm text-[var(--text-secondary)]">
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded bg-[var(--series-1)]" /> 2026
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded bg-[var(--series-2)]" /> 2025
          </span>
          <button type="button" onClick={() => setAsTable((v) => !v)} className="rounded-lg px-2 py-1 text-xs font-semibold ring-1 ring-[var(--border)] hover:bg-[var(--surface-2)]">
            {asTable ? "Ver gráfica" : "Ver tabla"}
          </button>
        </div>
      </div>
      {asTable ? (
        <table className="mt-4 w-full text-sm">
          <thead className="text-left text-[var(--text-secondary)]">
            <tr>
              <th className="py-1 font-medium">Mes</th>
              <th className="py-1 text-right font-medium">2026</th>
              <th className="py-1 text-right font-medium">2025</th>
            </tr>
          </thead>
          <tbody>
            {idx.map((i) => (
              <tr key={i} className="border-t border-[var(--border)]">
                <td className="py-1">{MONTHS[i]}</td>
                <td className="py-1 text-right tabular-nums">{i <= CURRENT_MONTH ? `$${SALES_2026[i]}k` : "—"}</td>
                <td className="py-1 text-right tabular-nums">${SALES_2025[i]}k</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="relative mt-4">
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Ventas mensuales 2026 frente a 2025, ${MONTHS[start]} a ${MONTHS[end]}`}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--grid)" />
                <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill="var(--text-secondary)">
                  {t}
                </text>
              </g>
            ))}
            {idx.map((i) => (
              <text key={i} x={x(i)} y={H - 8} textAnchor="middle" fontSize={11} fill="var(--text-secondary)">
                {MONTHS[i]}
              </text>
            ))}
            {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke="var(--text-secondary)" strokeDasharray="3 3" />}
            <path className="line-draw" d={path(SALES_2025, end)} fill="none" stroke="var(--series-2)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            <path className="line-draw" d={path(SALES_2026, last2026)} fill="none" stroke="var(--series-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            <circle cx={x(end)} cy={y(SALES_2025[end]!)} r={4} fill="var(--series-2)" stroke="var(--surface-1)" strokeWidth={2} />
            <text x={x(end) + 8} y={y(SALES_2025[end]!) + 4} fontSize={11} fill="var(--text-primary)">
              2025
            </text>
            <circle cx={x(last2026)} cy={y(SALES_2026[last2026]!)} r={4} fill="var(--series-1)" stroke="var(--surface-1)" strokeWidth={2} />
            <text x={x(last2026) + 8} y={y(SALES_2026[last2026]!) - 6} fontSize={11} fontWeight={600} fill="var(--text-primary)">
              2026
            </text>
            {hover !== null && (
              <>
                {hover <= CURRENT_MONTH && <circle cx={x(hover)} cy={y(SALES_2026[hover]!)} r={5} fill="var(--series-1)" stroke="var(--surface-1)" strokeWidth={2} />}
                <circle cx={x(hover)} cy={y(SALES_2025[hover]!)} r={5} fill="var(--series-2)" stroke="var(--surface-1)" strokeWidth={2} />
              </>
            )}
            {idx.map((i) => (
              <rect key={i} x={x(i) - slot / 2} y={pad.t} width={slot} height={H - pad.t - pad.b} fill="transparent" onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} />
            ))}
          </svg>
          {hover !== null && (
            <div className="pointer-events-none absolute top-2 rounded-xl bg-[var(--surface-1)] px-3 py-2 text-xs shadow-lg ring-1 ring-[var(--border)]" style={{ left: `${(x(hover) / W) * 100}%`, transform: `translateX(${x(hover) > W * 0.6 ? "-110%" : "10%"})` }}>
              <p className="font-semibold">{MONTHS[hover]}</p>
              <p className="flex items-center gap-2">
                <span className="size-2 rounded-full bg-[var(--series-1)]" /> 2026: {hover <= CURRENT_MONTH ? `$${SALES_2026[hover]}k` : "—"}
              </p>
              <p className="flex items-center gap-2">
                <span className="size-2 rounded-full bg-[var(--series-2)]" /> 2025: ${SALES_2025[hover]}k
              </p>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

/* ── Barras horizontales: una sola serie, etiquetas selectivas ── */
function CategoryBars() {
  const [hover, setHover] = useState<string | null>(null);
  const max = Math.max(...CATEGORIES.map((c) => c.value));
  const total = CATEGORIES.reduce((a, c) => a + c.value, 0);
  return (
    <Card>
      <h2 className="font-semibold">Ventas por categoría</h2>
      <p className="text-sm text-[var(--text-secondary)]">Noviembre · miles de pesos</p>
      <ul className="mt-5 space-y-3">
        {CATEGORIES.map((c, i) => (
          <li key={c.name} onPointerEnter={() => setHover(c.name)} onPointerLeave={() => setHover(null)}>
            <div className="flex justify-between text-sm">
              <span>{c.name}</span>
              <span className="text-[var(--text-secondary)] tabular-nums">{i === 0 || hover === c.name ? `$${c.value}k · ${Math.round((c.value / total) * 100)}%` : ""}</span>
            </div>
            <div className="mt-1 h-3 rounded-r bg-[var(--grid)]">
              <div className="bar-grow h-3 rounded-r bg-[var(--series-1)] transition-opacity" style={{ width: `${(c.value / max) * 100}%`, opacity: hover && hover !== c.name ? 0.45 : 1 }} />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default function Resumen({ orders, range, lowStock, onOpenOrder, goToOrders }: { orders: Order[]; range: 6 | 12; lowStock: number; onOpenOrder: (id: string) => void; goToOrders: () => void }) {
  const active = orders.filter((o) => o.status !== "cancelado");
  const kpis = [
    { label: "Ventas del mes", value: money(631_000), delta: +4.5 },
    { label: "Pedidos activos", value: String(orders.filter((o) => o.status === "preparando" || o.status === "en-camino").length), delta: +8.1 },
    { label: "Ticket promedio", value: money(active.reduce((a, o) => a + orderTotal(o), 0) / Math.max(1, active.length)), delta: -3.3 },
    { label: "Productos con alerta de stock", value: String(lowStock), delta: -12, lowerIsBetter: true },
  ];
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((k) => {
          const good = k.lowerIsBetter ? k.delta < 0 : k.delta > 0;
          return (
            <Card key={k.label} className="view-in">
              <p className="text-sm text-[var(--text-secondary)]">{k.label}</p>
              <p className="mt-2 font-display text-3xl font-bold tabular-nums">{k.value}</p>
              <p className="mt-2 flex items-center gap-1.5 text-sm">
                <span className="font-semibold" style={{ color: good ? ORDER_STATUS.entregado.color : ORDER_STATUS.cancelado.color }}>
                  {k.delta > 0 ? "▲" : "▼"} {Math.abs(k.delta)}%
                </span>
                <span className="text-[var(--text-secondary)]">vs. octubre</span>
              </p>
            </Card>
          );
        })}
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <div className="view-in">
          <LineChart key={range} range={range} />
        </div>
        <div className="view-in">
          <CategoryBars />
        </div>
      </div>
      <Card className="view-in mt-4">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Últimos pedidos</h2>
          <button type="button" onClick={goToOrders} className="text-sm font-semibold text-[var(--series-1)]">
            Ver todos →
          </button>
        </div>
        <ul className="mt-3 divide-y divide-[var(--border)]">
          {orders.slice(0, 5).map((o) => (
            <li key={o.id}>
              <button type="button" onClick={() => onOpenOrder(o.id)} className="flex w-full items-center justify-between gap-3 py-3 text-left text-sm hover:bg-[var(--surface-2)]">
                <span className="font-mono text-xs">{o.id}</span>
                <span className="flex-1 truncate font-medium">{clientById(o.clientId)?.name}</span>
                <span className="hidden text-[var(--text-secondary)] sm:inline">{fmtDate(o.date)}</span>
                <span className="tabular-nums">{money(orderTotal(o))}</span>
                <Badge {...ORDER_STATUS[o.status]} />
              </button>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
