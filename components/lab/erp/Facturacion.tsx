"use client";

import { useState } from "react";
import { Badge, Button, Card, INVOICE_STATUS } from "./ui";
import { clientById, fmtDate, money, type Invoice, type InvoiceStatus } from "./data";

export default function Facturacion({ invoices, onStamp, onCancel, notify }: { invoices: Invoice[]; onStamp: (folio: string) => void; onCancel: (folio: string) => void; notify: (t: string) => void }) {
  const [filter, setFilter] = useState<InvoiceStatus | "todas">("todas");
  const [stamping, setStamping] = useState<string | null>(null);
  const rows = invoices.filter((i) => filter === "todas" || i.status === filter);
  const sum = (s: InvoiceStatus) => invoices.filter((i) => i.status === s).reduce((a, i) => a + i.amount, 0);

  // Simula la llamada al PAC para timbrar el CFDI.
  const stamp = (folio: string) => {
    setStamping(folio);
    window.setTimeout(() => {
      onStamp(folio);
      setStamping(null);
      notify(`Factura ${folio} timbrada ✓`);
    }, 900);
  };

  return (
    <>
      <div className="view-in grid gap-4 sm:grid-cols-3">
        <Card>
          <p className="text-sm text-[var(--text-secondary)]">Facturado (timbrado)</p>
          <p className="mt-2 font-display text-3xl font-bold tabular-nums">{money(sum("timbrada"))}</p>
        </Card>
        <Card>
          <p className="text-sm text-[var(--text-secondary)]">Por timbrar</p>
          <p className="mt-2 font-display text-3xl font-bold tabular-nums">{money(sum("pendiente"))}</p>
        </Card>
        <Card>
          <p className="text-sm text-[var(--text-secondary)]">Canceladas</p>
          <p className="mt-2 font-display text-3xl font-bold tabular-nums">{invoices.filter((i) => i.status === "cancelada").length}</p>
        </Card>
      </div>
      <Card className="view-in mt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Facturas CFDI 4.0</h2>
          <div role="group" aria-label="Filtrar facturas" className="flex flex-wrap gap-1">
            {(["todas", ...(Object.keys(INVOICE_STATUS) as InvoiceStatus[])] as const).map((s) => (
              <button key={s} type="button" onClick={() => setFilter(s)} aria-pressed={filter === s} className={`rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-[var(--border)] ${filter === s ? "bg-[var(--text-primary)] text-[var(--surface-1)]" : "text-[var(--text-secondary)] hover:bg-[var(--surface-2)]"}`}>
                {s === "todas" ? "Todas" : INVOICE_STATUS[s].label}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-[var(--text-secondary)]">
              <tr>
                <th className="py-2 font-medium">Folio</th>
                <th className="py-2 font-medium">Cliente</th>
                <th className="py-2 font-medium">Pedido</th>
                <th className="py-2 font-medium">Fecha</th>
                <th className="py-2 text-right font-medium">Importe</th>
                <th className="py-2 pl-6 font-medium">Estado</th>
                <th className="py-2 text-right font-medium">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((i) => (
                <tr key={i.folio} className="border-t border-[var(--border)]">
                  <td className="py-3 font-mono text-xs">{i.folio}</td>
                  <td className="py-3 font-medium">{clientById(i.clientId)?.name}</td>
                  <td className="py-3 font-mono text-xs text-[var(--text-secondary)]">{i.orderId}</td>
                  <td className="py-3 text-[var(--text-secondary)]">{fmtDate(i.date)}</td>
                  <td className="py-3 text-right tabular-nums">{money(i.amount)}</td>
                  <td className="py-3 pl-6">
                    <Badge {...INVOICE_STATUS[i.status]} />
                  </td>
                  <td className="py-3">
                    <div className="flex justify-end gap-1">
                      {i.status === "pendiente" && (
                        <Button variant="primary" onClick={() => stamp(i.folio)} disabled={stamping !== null}>
                          {stamping === i.folio ? "Timbrando…" : "Timbrar"}
                        </Button>
                      )}
                      {i.status === "timbrada" && (
                        <>
                          <Button onClick={() => notify(`Demo: se descargaría ${i.folio}.pdf`)}>PDF</Button>
                          <Button onClick={() => notify(`Demo: se descargaría ${i.folio}.xml`)}>XML</Button>
                        </>
                      )}
                      {i.status !== "cancelada" && (
                        <Button
                          variant="danger"
                          onClick={() => {
                            onCancel(i.folio);
                            notify(`Factura ${i.folio} cancelada`);
                          }}
                        >
                          Cancelar
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
