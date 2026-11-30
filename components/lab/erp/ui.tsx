"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import type { InvoiceStatus, OrderStatus } from "./data";

/* Estados: color reservado + icono + etiqueta (nunca solo color). */
export const ORDER_STATUS: Record<OrderStatus, { label: string; icon: string; color: string }> = {
  entregado: { label: "Entregado", icon: "✓", color: "#0aac23" },
  "en-camino": { label: "En camino", icon: "➜", color: "#fbb315" },
  preparando: { label: "Preparando", icon: "⏳", color: "#f18a59" },
  cancelado: { label: "Cancelado", icon: "✕", color: "#dc3c3d" },
};

export const INVOICE_STATUS: Record<InvoiceStatus, { label: string; icon: string; color: string }> = {
  timbrada: { label: "Timbrada", icon: "✓", color: "#0aac23" },
  pendiente: { label: "Pendiente", icon: "!", color: "#fbb315" },
  cancelada: { label: "Cancelada", icon: "✕", color: "#dc3c3d" },
};

export function Badge({ label, icon, color }: { label: string; icon: string; color: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-[var(--text-primary)] ring-1 ring-[var(--border)]">
      <span className="grid size-4 place-items-center rounded-full text-[10px] text-white" style={{ background: color }} aria-hidden>
        {icon}
      </span>
      {label}
    </span>
  );
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-2xl bg-[var(--surface-1)] p-5 shadow-sm ring-1 ring-[var(--border)] ${className}`}>{children}</section>;
}

export function Button({ children, variant = "ghost", className = "", ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger" }) {
  const styles = {
    primary: "bg-[var(--series-1)] text-white hover:brightness-110",
    ghost: "ring-1 ring-[var(--border)] hover:bg-[var(--surface-2)]",
    danger: "text-[#dc3c3d] ring-1 ring-[var(--border)] hover:bg-[#dc3c3d14]",
  }[variant];
  return (
    <button type="button" className={`rounded-xl px-3 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${styles} ${className}`} {...rest}>
      {children}
    </button>
  );
}

export function SearchInput({ value, onChange, placeholder, id }: { value: string; onChange: (v: string) => void; placeholder: string; id: string }) {
  return (
    <>
      <label className="sr-only" htmlFor={id}>
        {placeholder}
      </label>
      <input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="w-56 rounded-xl bg-[var(--surface-2)] px-3 py-2 text-sm ring-1 ring-[var(--border)] outline-none focus:ring-2 focus:ring-[var(--series-1)]" />
    </>
  );
}

/** Panel lateral deslizante (detalle de pedido, cliente…). */
export function Drawer({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: React.ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    if (panel.current && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) gsap.fromTo(panel.current, { xPercent: 100 }, { xPercent: 0, duration: 0.4, ease: "power3.out" });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    window.addEventListener("keydown", onKey);
    panel.current?.querySelector<HTMLButtonElement>("button")?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden />
      <div ref={panel} role="dialog" aria-modal="true" aria-label={title} className="relative h-full w-full max-w-md overflow-y-auto bg-[var(--surface-1)] p-6 text-[var(--text-primary)] shadow-2xl">
        <div className="mb-5 flex items-center justify-between gap-3">
          <h2 className="font-display text-xl font-bold">{title}</h2>
          <Button onClick={onClose} aria-label="Cerrar">
            ✕
          </Button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Ventana modal centrada (formularios). */
export function Modal({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: React.ReactNode }) {
  const card = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    if (card.current && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) gsap.fromTo(card.current, { y: 30, scale: 0.96, autoAlpha: 0 }, { y: 0, scale: 1, autoAlpha: 1, duration: 0.35, ease: "back.out(1.6)" });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden />
      <div ref={card} role="dialog" aria-modal="true" aria-label={title} className="relative w-full max-w-lg rounded-2xl bg-[var(--surface-1)] p-6 text-[var(--text-primary)] shadow-2xl">
        <h2 className="font-display text-xl font-bold">{title}</h2>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}

export interface ToastMsg {
  id: number;
  text: string;
}

/** Notificaciones breves abajo a la derecha. */
export function Toasts({ items }: { items: ToastMsg[] }) {
  return (
    <div className="pointer-events-none fixed right-4 bottom-20 z-[70] flex flex-col items-end gap-2" aria-live="polite">
      {items.map((t) => (
        <p key={t.id} className="rounded-xl bg-[var(--text-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--surface-1)] shadow-xl motion-safe:animate-[toast-in_0.3s_ease-out]">
          {t.text}
        </p>
      ))}
      <style>{`@keyframes toast-in { from { opacity: 0; transform: translateY(12px) } to { opacity: 1; transform: none } }`}</style>
    </div>
  );
}

export const field = "w-full rounded-xl bg-[var(--surface-2)] px-3 py-2 text-sm ring-1 ring-[var(--border)] outline-none focus:ring-2 focus:ring-[var(--series-1)]";
