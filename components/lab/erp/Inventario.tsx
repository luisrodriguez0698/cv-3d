"use client";

import { useMemo, useState } from "react";
import { Badge, Button, Card, SearchInput } from "./ui";
import { money, type Product } from "./data";

type StockState = "ok" | "bajo" | "agotado";

const STOCK: Record<StockState, { label: string; icon: string; color: string }> = {
  ok: { label: "En stock", icon: "✓", color: "#0aac23" },
  bajo: { label: "Stock bajo", icon: "!", color: "#fbb315" },
  agotado: { label: "Agotado", icon: "✕", color: "#dc3c3d" },
};

export const stockState = (p: Product): StockState => (p.stock === 0 ? "agotado" : p.stock < p.min ? "bajo" : "ok");

export default function Inventario({ products, onAdjust, onRestock }: { products: Product[]; onAdjust: (sku: string, delta: number) => void; onRestock: (sku: string) => void }) {
  const [query, setQuery] = useState("");
  const [onlyLow, setOnlyLow] = useState(false);
  const [category, setCategory] = useState("Todas");
  const categories = ["Todas", ...new Set(products.map((p) => p.category))];

  const rows = useMemo(() => {
    const q = query.toLowerCase();
    return products.filter((p) => `${p.sku} ${p.name}`.toLowerCase().includes(q) && (!onlyLow || stockState(p) !== "ok") && (category === "Todas" || p.category === category));
  }, [products, query, onlyLow, category]);

  const counts = { ok: 0, bajo: 0, agotado: 0 } as Record<StockState, number>;
  products.forEach((p) => counts[stockState(p)]++);
  const value = products.reduce((a, p) => a + p.stock * p.price, 0);

  return (
    <>
      <div className="view-in grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <p className="text-sm text-[var(--text-secondary)]">Valor del inventario</p>
          <p className="mt-2 font-display text-3xl font-bold tabular-nums">{money(value)}</p>
        </Card>
        {(Object.keys(STOCK) as StockState[]).map((s) => (
          <Card key={s}>
            <p className="text-sm text-[var(--text-secondary)]">{STOCK[s].label}</p>
            <p className="mt-2 flex items-center gap-2 font-display text-3xl font-bold">
              <span className="grid size-6 place-items-center rounded-full text-xs text-white" style={{ background: STOCK[s].color }} aria-hidden>
                {STOCK[s].icon}
              </span>
              {counts[s]} <span className="text-base font-normal text-[var(--text-secondary)]">productos</span>
            </p>
          </Card>
        ))}
      </div>

      <Card className="view-in mt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Productos</h2>
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput id="inv-q" value={query} onChange={setQuery} placeholder="Buscar SKU o producto…" />
            <label className="sr-only" htmlFor="inv-cat">
              Categoría
            </label>
            <select id="inv-cat" value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-xl bg-[var(--surface-2)] px-3 py-2 text-sm ring-1 ring-[var(--border)]">
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <label className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold ring-1 ring-[var(--border)]">
              <input type="checkbox" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} className="accent-[var(--series-1)]" />
              Solo con alerta
            </label>
          </div>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="text-left text-[var(--text-secondary)]">
              <tr>
                <th className="py-2 font-medium">Producto</th>
                <th className="py-2 font-medium">Categoría</th>
                <th className="py-2 text-right font-medium">Precio</th>
                <th className="w-56 py-2 pl-6 font-medium">Existencia</th>
                <th className="py-2 font-medium">Estado</th>
                <th className="py-2 text-right font-medium">Ajustar</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const st = stockState(p);
                return (
                  <tr key={p.sku} className="border-t border-[var(--border)]">
                    <td className="py-3">
                      <p className="font-medium">{p.name}</p>
                      <p className="font-mono text-xs text-[var(--text-secondary)]">{p.sku}</p>
                    </td>
                    <td className="py-3 text-[var(--text-secondary)]">{p.category}</td>
                    <td className="py-3 text-right tabular-nums">{money(p.price)}</td>
                    <td className="py-3 pl-6">
                      <div className="flex items-center gap-2">
                        <div className="relative h-2 flex-1 rounded-full bg-[var(--grid)]" title={`Mínimo ${p.min} · Máximo ${p.max}`}>
                          <div className="h-2 rounded-full bg-[var(--series-1)] transition-[width] duration-300" style={{ width: `${Math.min(100, (p.stock / p.max) * 100)}%` }} />
                          {/* Marca del mínimo */}
                          <span className="absolute -top-1 h-4 w-0.5 bg-[var(--text-secondary)]" style={{ left: `${(p.min / p.max) * 100}%` }} aria-hidden />
                        </div>
                        <span className="w-12 text-right tabular-nums">{p.stock}</span>
                      </div>
                    </td>
                    <td className="py-3">
                      <Badge {...STOCK[st]} />
                    </td>
                    <td className="py-3">
                      <div className="flex justify-end gap-1">
                        <Button aria-label={`Restar 10 a ${p.name}`} onClick={() => onAdjust(p.sku, -10)} disabled={p.stock === 0}>
                          −10
                        </Button>
                        <Button aria-label={`Sumar 10 a ${p.name}`} onClick={() => onAdjust(p.sku, 10)}>
                          +10
                        </Button>
                        <Button variant="primary" onClick={() => onRestock(p.sku)} disabled={p.stock >= p.max}>
                          Reabastecer
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-[var(--text-secondary)]">La línea vertical en cada barra marca el mínimo de existencia.</p>
      </Card>
    </>
  );
}
