"use client";

import { useMemo, useState } from "react";
import { Badge, Button, Card, Drawer, Modal, ORDER_STATUS, SearchInput, field } from "./ui";
import { CLIENTS, PRODUCTS, clientById, fmtDate, money, orderTotal, productBySku, type Order, type OrderStatus } from "./data";

const FLOW: OrderStatus[] = ["preparando", "en-camino", "entregado"];

export function OrderDetail({ order, onClose, onStatus }: { order: Order | null; onClose: () => void; onStatus: (id: string, s: OrderStatus) => void }) {
  const client = order ? clientById(order.clientId) : null;
  const step = order ? FLOW.indexOf(order.status) : -1;
  return (
    <Drawer open={!!order} title={order?.id ?? ""} onClose={onClose}>
      {order && (
        <>
          <p className="text-sm text-[var(--text-secondary)]">
            {client?.name} · {fmtDate(order.date)}
          </p>
          <div className="mt-3">
            <Badge {...ORDER_STATUS[order.status]} />
          </div>

          {/* Seguimiento */}
          {order.status !== "cancelado" && (
            <ol className="mt-6 flex items-center gap-2" aria-label="Seguimiento del pedido">
              {FLOW.map((s, i) => (
                <li key={s} className="flex flex-1 items-center gap-2">
                  <span className={`grid size-8 shrink-0 place-items-center rounded-full text-xs font-bold ${i <= step ? "bg-[var(--series-1)] text-white" : "bg-[var(--surface-2)] text-[var(--text-secondary)]"}`}>{i + 1}</span>
                  <span className="text-xs font-semibold">{ORDER_STATUS[s].label}</span>
                  {i < FLOW.length - 1 && <span className={`h-0.5 flex-1 ${i < step ? "bg-[var(--series-1)]" : "bg-[var(--border)]"}`} />}
                </li>
              ))}
            </ol>
          )}

          <h3 className="mt-6 text-xs font-bold tracking-wider text-[var(--text-secondary)] uppercase">Partidas</h3>
          <table className="mt-2 w-full text-sm">
            <tbody>
              {order.lines.map((l) => (
                <tr key={l.sku} className="border-b border-[var(--border)]">
                  <td className="py-2">
                    <p className="font-medium">{productBySku(l.sku)?.name}</p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {l.qty} × {money(l.price)}
                    </p>
                  </td>
                  <td className="py-2 text-right tabular-nums">{money(l.qty * l.price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 flex justify-between font-display text-lg font-bold">
            <span>Total</span>
            <span className="tabular-nums">{money(orderTotal(order))}</span>
          </p>

          <div className="mt-6 flex flex-wrap gap-2">
            {step >= 0 && step < FLOW.length - 1 && (
              <Button variant="primary" onClick={() => onStatus(order.id, FLOW[step + 1]!)}>
                Marcar como {ORDER_STATUS[FLOW[step + 1]!].label.toLowerCase()}
              </Button>
            )}
            {order.status !== "cancelado" && order.status !== "entregado" && (
              <Button variant="danger" onClick={() => onStatus(order.id, "cancelado")}>
                Cancelar pedido
              </Button>
            )}
          </div>
        </>
      )}
    </Drawer>
  );
}

function NewOrder({ open, onClose, onCreate }: { open: boolean; onClose: () => void; onCreate: (o: Omit<Order, "id">) => void }) {
  const [clientId, setClientId] = useState(CLIENTS[0]!.id);
  const [lines, setLines] = useState<{ sku: string; qty: number }[]>([{ sku: PRODUCTS[0]!.sku, qty: 10 }]);
  const total = lines.reduce((a, l) => a + l.qty * (productBySku(l.sku)?.price ?? 0), 0);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const valid = lines.filter((l) => l.qty > 0);
    if (!valid.length) return;
    onCreate({ clientId, date: new Date().toISOString().slice(0, 10), status: "preparando", lines: valid.map((l) => ({ ...l, price: productBySku(l.sku)!.price })) });
    setLines([{ sku: PRODUCTS[0]!.sku, qty: 10 }]);
  };

  return (
    <Modal open={open} title="Nuevo pedido" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="np-client" className="text-sm font-semibold">
            Cliente
          </label>
          <select id="np-client" className={`mt-1 ${field}`} value={clientId} onChange={(e) => setClientId(e.target.value)}>
            {CLIENTS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">Productos</legend>
          {lines.map((l, i) => (
            <div key={i} className="flex gap-2">
              <select aria-label={`Producto ${i + 1}`} className={field} value={l.sku} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, sku: e.target.value } : x)))}>
                {PRODUCTS.map((p) => (
                  <option key={p.sku} value={p.sku}>
                    {p.name} · {money(p.price)}
                  </option>
                ))}
              </select>
              <input aria-label={`Cantidad ${i + 1}`} type="number" min={1} className={`${field} w-24`} value={l.qty} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: Math.max(0, Number(e.target.value)) } : x)))} />
              {lines.length > 1 && (
                <Button aria-label="Quitar producto" onClick={() => setLines(lines.filter((_, j) => j !== i))}>
                  ✕
                </Button>
              )}
            </div>
          ))}
          <Button onClick={() => setLines([...lines, { sku: PRODUCTS[1]!.sku, qty: 5 }])}>+ Agregar producto</Button>
        </fieldset>
        <p className="flex justify-between font-display text-lg font-bold">
          <span>Total</span>
          <span className="tabular-nums">{money(total)}</span>
        </p>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" type="submit">
            Crear pedido
          </Button>
        </div>
      </form>
    </Modal>
  );
}

type SortKey = "date" | "total";

export default function Pedidos({ orders, onCreate, onOpenOrder }: { orders: Order[]; onCreate: (o: Omit<Order, "id">) => void; onOpenOrder: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<OrderStatus | "todos">("todos");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "date", dir: -1 });
  const [creating, setCreating] = useState(false);

  const rows = useMemo(() => {
    const q = query.toLowerCase();
    return orders
      .filter((o) => (filter === "todos" || o.status === filter) && `${o.id} ${clientById(o.clientId)?.name}`.toLowerCase().includes(q))
      .sort((a, b) => (sort.key === "date" ? a.date.localeCompare(b.date) : orderTotal(a) - orderTotal(b)) * sort.dir);
  }, [orders, query, filter, sort]);

  const sortBtn = (key: SortKey, label: string) => (
    <button type="button" onClick={() => setSort((s) => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : -1 }))} className="font-medium hover:text-[var(--text-primary)]" aria-label={`Ordenar por ${label}`}>
      {label} {sort.key === key ? (sort.dir === 1 ? "↑" : "↓") : "↕"}
    </button>
  );

  return (
    <Card className="view-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Pedidos</h2>
          <p className="text-sm text-[var(--text-secondary)]">{rows.length} resultados · clic en un pedido para ver el detalle</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput id="orders-q" value={query} onChange={setQuery} placeholder="Buscar cliente o folio…" />
          <Button variant="primary" onClick={() => setCreating(true)}>
            + Nuevo pedido
          </Button>
        </div>
      </div>
      <div role="group" aria-label="Filtrar por estado" className="mt-4 flex flex-wrap gap-1">
        {(["todos", ...(Object.keys(ORDER_STATUS) as OrderStatus[])] as const).map((s) => (
          <button key={s} type="button" onClick={() => setFilter(s)} aria-pressed={filter === s} className={`rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-[var(--border)] ${filter === s ? "bg-[var(--text-primary)] text-[var(--surface-1)]" : "text-[var(--text-secondary)] hover:bg-[var(--surface-2)]"}`}>
            {s === "todos" ? `Todos (${orders.length})` : `${ORDER_STATUS[s].label} (${orders.filter((o) => o.status === s).length})`}
          </button>
        ))}
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="text-left text-[var(--text-secondary)]">
            <tr>
              <th className="py-2 font-medium">Folio</th>
              <th className="py-2 font-medium">Cliente</th>
              <th className="py-2">{sortBtn("date", "Fecha")}</th>
              <th className="py-2 text-right">{sortBtn("total", "Total")}</th>
              <th className="py-2 pl-6 font-medium">Estado</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => (
              <tr key={o.id} onClick={() => onOpenOrder(o.id)} className="cursor-pointer border-t border-[var(--border)] transition-colors hover:bg-[var(--surface-2)]">
                <td className="py-3 font-mono text-xs">
                  <button
                    type="button"
                    className="underline-offset-2 hover:underline"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenOrder(o.id);
                    }}
                  >
                    {o.id}
                  </button>
                </td>
                <td className="py-3 font-medium">{clientById(o.clientId)?.name}</td>
                <td className="py-3 text-[var(--text-secondary)]">{fmtDate(o.date)}</td>
                <td className="py-3 text-right tabular-nums">{money(orderTotal(o))}</td>
                <td className="py-3 pl-6">
                  <Badge {...ORDER_STATUS[o.status]} />
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="py-8 text-center text-[var(--text-secondary)]">
                  Sin pedidos que coincidan.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <NewOrder
        open={creating}
        onClose={() => setCreating(false)}
        onCreate={(o) => {
          onCreate(o);
          setCreating(false);
        }}
      />
    </Card>
  );
}
