"use client";

import { useCallback, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { CLIENTS, INVOICES, ORDERS, PRODUCTS, type Order, type OrderStatus, type Product } from "./erp/data";
import { Toasts, type ToastMsg } from "./erp/ui";
import Resumen from "./erp/Resumen";
import Pedidos, { OrderDetail } from "./erp/Pedidos";
import Inventario, { stockState } from "./erp/Inventario";
import Clientes from "./erp/Clientes";
import Facturacion from "./erp/Facturacion";
import Ajustes from "./erp/Ajustes";

gsap.registerPlugin(useGSAP);

type View = "resumen" | "pedidos" | "inventario" | "clientes" | "facturacion" | "ajustes";

const NAV: { id: View; label: string; icon: string; title: string }[] = [
  { id: "resumen", label: "Resumen", icon: "📊", title: "Resumen de ventas" },
  { id: "pedidos", label: "Pedidos", icon: "🧾", title: "Pedidos" },
  { id: "inventario", label: "Inventario", icon: "📦", title: "Inventario" },
  { id: "clientes", label: "Clientes", icon: "👥", title: "Clientes" },
  { id: "facturacion", label: "Facturación", icon: "💳", title: "Facturación" },
  { id: "ajustes", label: "Ajustes", icon: "⚙️", title: "Ajustes" },
];

let toastSeq = 1;
let orderSeq = 10483;

export default function ErpDashboard() {
  const root = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>("resumen");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [range, setRange] = useState<6 | 12>(6);
  const [orders, setOrders] = useState<Order[]>(ORDERS);
  const [products, setProducts] = useState<Product[]>(PRODUCTS);
  const [invoices, setInvoices] = useState(INVOICES);
  const [openOrder, setOpenOrder] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMsg[]>([]);

  const notify = useCallback((text: string) => {
    const id = toastSeq++;
    setToasts((t) => [...t, { id, text }].slice(-3));
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2600);
  }, []);

  // Animación de entrada de cada sección.
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from(".view-in", { y: 24, autoAlpha: 0, stagger: 0.05, duration: 0.5, ease: "power3.out" });
        gsap.from(".bar-grow", { scaleX: 0, transformOrigin: "left", duration: 0.9, stagger: 0.06, ease: "power3.out", delay: 0.2 });
        document.querySelectorAll<SVGPathElement>(".line-draw").forEach((p) => {
          const len = p.getTotalLength();
          gsap.fromTo(p, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 1.2, ease: "power2.out", clearProps: "strokeDasharray,strokeDashoffset" });
        });
      });
    },
    { scope: root, dependencies: [view, range] },
  );

  const setStatus = (id: string, s: OrderStatus) => {
    setOrders((list) => list.map((o) => (o.id === id ? { ...o, status: s } : o)));
    notify(`${id}: ${s === "cancelado" ? "cancelado" : `marcado como ${s.replace("-", " ")}`}`);
  };

  const createOrder = (o: Omit<Order, "id">) => {
    const id = `PED-${orderSeq++}`;
    setOrders((list) => [{ ...o, id }, ...list]);
    // Descontar existencias de lo vendido.
    setProducts((ps) => ps.map((p) => ({ ...p, stock: Math.max(0, p.stock - (o.lines.find((l) => l.sku === p.sku)?.qty ?? 0)) })));
    notify(`Pedido ${id} creado ✓`);
    setOpenOrder(id);
  };

  const current = NAV.find((n) => n.id === view)!;
  const lowStock = products.filter((p) => stockState(p) !== "ok").length;
  const pendingOrders = orders.filter((o) => o.status === "preparando").length;

  return (
    <div ref={root} data-theme={theme} className="viz-root min-h-dvh bg-[var(--surface-0)] pb-24 text-[var(--text-primary)] transition-colors">
      <style>{`
        .viz-root {
          color-scheme: light;
          --surface-0: #f4f5f8; --surface-1: #ffffff; --surface-2: #f0f1f5;
          --text-primary: #191919; --text-secondary: #666666;
          --border: #e3e5ea; --grid: #eef0f3;
          --series-1: #257de0; --series-2: #f47230;
        }
        .viz-root[data-theme="dark"] {
          color-scheme: dark;
          --surface-0: #111111; --surface-1: #191919; --surface-2: #232323;
          --text-primary: #efefef; --text-secondary: #9c9c9c;
          --border: #2c2c2c; --grid: #262626;
          --series-1: #338ced; --series-2: #e76624;
        }
      `}</style>

      <div className="flex">
        {/* Menú lateral (escritorio) */}
        <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-[var(--border)] bg-[var(--surface-1)] p-5 lg:flex">
          <p className="font-display text-xl font-bold">
            Norte<span className="text-[var(--series-1)]">ERP</span>
          </p>
          <nav className="mt-8 space-y-1 text-sm" aria-label="Menú del ERP">
            {NAV.map((n) => {
              const count = n.id === "pedidos" ? pendingOrders : n.id === "inventario" ? lowStock : 0;
              return (
                <button key={n.id} type="button" onClick={() => setView(n.id)} aria-current={view === n.id ? "page" : undefined} className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-medium transition-colors ${view === n.id ? "bg-[var(--series-1)] text-white" : "text-[var(--text-secondary)] hover:bg-[var(--surface-2)]"}`}>
                  <span aria-hidden>{n.icon}</span>
                  {n.label}
                  {count > 0 && <span className={`ml-auto rounded-full px-2 text-xs font-bold ${view === n.id ? "bg-white/25" : "bg-[var(--surface-2)] text-[var(--text-primary)]"}`}>{count}</span>}
                </button>
              );
            })}
          </nav>
          <div className="mt-auto rounded-2xl bg-[var(--surface-2)] p-4 text-xs text-[var(--text-secondary)]">Empresa y datos ficticios · los cambios viven solo en esta pestaña</div>
        </aside>

        <main className="min-w-0 flex-1 p-5 sm:p-8">
          {/* Pestañas (móvil y tablet) */}
          <nav aria-label="Secciones" className="-mx-5 mb-5 flex gap-1 overflow-x-auto px-5 pb-1 lg:hidden">
            {NAV.map((n) => (
              <button key={n.id} type="button" onClick={() => setView(n.id)} aria-current={view === n.id ? "page" : undefined} className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold ring-1 ring-[var(--border)] ${view === n.id ? "bg-[var(--series-1)] text-white" : "bg-[var(--surface-1)]"}`}>
                {n.icon} {n.label}
              </button>
            ))}
          </nav>

          <header className="view-in mb-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold sm:text-3xl">{current.title}</h1>
              <p className="text-sm text-[var(--text-secondary)]">Sucursal Tuxtla · actualizado hoy, 09:30</p>
            </div>
            <div className="flex items-center gap-2">
              {view === "resumen" && (
                <div role="group" aria-label="Periodo" className="flex rounded-xl bg-[var(--surface-1)] p-1 ring-1 ring-[var(--border)]">
                  {([6, 12] as const).map((r) => (
                    <button key={r} type="button" onClick={() => setRange(r)} aria-pressed={range === r} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${range === r ? "bg-[var(--surface-2)]" : "text-[var(--text-secondary)]"}`}>
                      {r} meses
                    </button>
                  ))}
                </div>
              )}
              <button type="button" onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))} className="rounded-xl bg-[var(--surface-1)] px-3 py-2 text-sm font-semibold ring-1 ring-[var(--border)]" aria-label={theme === "light" ? "Activar modo oscuro" : "Activar modo claro"}>
                {theme === "light" ? "🌙" : "☀️"}
              </button>
            </div>
          </header>

          {view === "resumen" && <Resumen orders={orders} range={range} lowStock={lowStock} onOpenOrder={setOpenOrder} goToOrders={() => setView("pedidos")} />}
          {view === "pedidos" && <Pedidos orders={orders} onCreate={createOrder} onOpenOrder={setOpenOrder} />}
          {view === "inventario" && (
            <Inventario
              products={products}
              onAdjust={(sku, d) => setProducts((ps) => ps.map((p) => (p.sku === sku ? { ...p, stock: Math.min(p.max, Math.max(0, p.stock + d)) } : p)))}
              onRestock={(sku) => {
                setProducts((ps) => ps.map((p) => (p.sku === sku ? { ...p, stock: p.max } : p)));
                notify(`${sku} reabastecido al máximo`);
              }}
            />
          )}
          {view === "clientes" && <Clientes clients={CLIENTS} orders={orders} onOpenOrder={setOpenOrder} />}
          {view === "facturacion" && (
            <Facturacion
              invoices={invoices}
              notify={notify}
              onStamp={(f) => setInvoices((l) => l.map((i) => (i.folio === f ? { ...i, status: "timbrada" } : i)))}
              onCancel={(f) => setInvoices((l) => l.map((i) => (i.folio === f ? { ...i, status: "cancelada" } : i)))}
            />
          )}
          {view === "ajustes" && <Ajustes theme={theme} setTheme={setTheme} notify={notify} />}
        </main>
      </div>

      <OrderDetail order={orders.find((o) => o.id === openOrder) ?? null} onClose={() => setOpenOrder(null)} onStatus={setStatus} />
      <Toasts items={toasts} />
    </div>
  );
}
