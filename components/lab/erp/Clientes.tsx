"use client";

import { useState } from "react";
import { Badge, Card, Drawer, ORDER_STATUS, SearchInput } from "./ui";
import { fmtDate, money, orderTotal, type Client, type Order } from "./data";

const TIER_COLOR: Record<Client["tier"], string> = { Oro: "#f2a600", Plata: "#9aa3ad", Bronce: "#c07a43" };

export default function Clientes({ clients, orders, onOpenOrder }: { clients: Client[]; orders: Order[]; onOpenOrder: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Client | null>(null);
  const stats = (c: Client) => {
    const own = orders.filter((o) => o.clientId === c.id && o.status !== "cancelado");
    return { count: own.length, total: own.reduce((a, o) => a + orderTotal(o), 0), last: own[0]?.date };
  };
  const list = clients.filter((c) => `${c.name} ${c.city} ${c.contact}`.toLowerCase().includes(query.toLowerCase()));

  return (
    <>
      <div className="view-in flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[var(--text-secondary)]">{list.length} clientes</p>
        <SearchInput id="cli-q" value={query} onChange={setQuery} placeholder="Buscar cliente, ciudad o contacto…" />
      </div>
      <ul className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {list.map((c) => {
          const s = stats(c);
          const initials = c.name
            .split(" ")
            .filter((w) => w.length > 2)
            .slice(0, 2)
            .map((w) => w[0])
            .join("");
          return (
            <li key={c.id} className="view-in">
              <button type="button" onClick={() => setSelected(c)} className="block h-full w-full rounded-2xl bg-[var(--surface-1)] p-5 text-left shadow-sm ring-1 ring-[var(--border)] transition hover:-translate-y-0.5 hover:shadow-md">
                <div className="flex items-center gap-3">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[var(--series-1)] font-display text-lg font-bold text-white">{initials}</span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{c.name}</p>
                    <p className="text-xs text-[var(--text-secondary)]">{c.city}</p>
                  </div>
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
                  <div>
                    <dt className="text-xs text-[var(--text-secondary)]">Compras</dt>
                    <dd className="font-semibold tabular-nums">{money(s.total)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--text-secondary)]">Pedidos</dt>
                    <dd className="font-semibold tabular-nums">{s.count}</dd>
                  </div>
                </dl>
                <p className="mt-3 flex items-center justify-between text-xs">
                  <span className="rounded-full px-2 py-0.5 font-bold text-white" style={{ background: TIER_COLOR[c.tier] }}>
                    {c.tier}
                  </span>
                  <span className="text-[var(--text-secondary)]">{s.last ? `Último: ${fmtDate(s.last)}` : "Sin pedidos"}</span>
                </p>
              </button>
            </li>
          );
        })}
      </ul>

      <Drawer open={!!selected} title={selected?.name ?? ""} onClose={() => setSelected(null)}>
        {selected && (
          <>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-[var(--text-secondary)]">Contacto</dt>
                <dd className="font-medium">{selected.contact}</dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--text-secondary)]">Ciudad</dt>
                <dd className="font-medium">{selected.city}</dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--text-secondary)]">RFC</dt>
                <dd className="font-mono text-xs">{selected.rfc}</dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--text-secondary)]">Nivel</dt>
                <dd className="font-medium">{selected.tier}</dd>
              </div>
            </dl>
            <h3 className="mt-6 text-xs font-bold tracking-wider text-[var(--text-secondary)] uppercase">Historial de pedidos</h3>
            <ul className="mt-2 divide-y divide-[var(--border)]">
              {orders
                .filter((o) => o.clientId === selected.id)
                .map((o) => (
                  <li key={o.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(null);
                        onOpenOrder(o.id);
                      }}
                      className="flex w-full items-center justify-between gap-2 py-3 text-left text-sm hover:bg-[var(--surface-2)]"
                    >
                      <span>
                        <span className="block font-mono text-xs">{o.id}</span>
                        <span className="text-xs text-[var(--text-secondary)]">{fmtDate(o.date)}</span>
                      </span>
                      <span className="tabular-nums">{money(orderTotal(o))}</span>
                      <Badge {...ORDER_STATUS[o.status]} />
                    </button>
                  </li>
                ))}
            </ul>
          </>
        )}
      </Drawer>
    </>
  );
}
