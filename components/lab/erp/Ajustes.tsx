"use client";

import { useState } from "react";
import { Button, Card, field } from "./ui";

function Toggle({ id, label, hint, checked, onChange }: { id: string; label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div>
        <p id={`${id}-l`} className="font-medium">
          {label}
        </p>
        <p className="text-sm text-[var(--text-secondary)]">{hint}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-l`}
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${checked ? "bg-[var(--series-1)]" : "bg-[var(--grid)] ring-1 ring-[var(--border)]"}`}
      >
        <span className={`absolute top-1 left-1 size-5 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-5" : ""}`} />
      </button>
    </div>
  );
}

export default function Ajustes({ theme, setTheme, notify }: { theme: "light" | "dark"; setTheme: (t: "light" | "dark") => void; notify: (t: string) => void }) {
  const [form, setForm] = useState({ company: "Distribuidora Norte S.A. de C.V.", rfc: "DNO150101AB1", branch: "Tuxtla", currency: "MXN" });
  const [prefs, setPrefs] = useState({ emails: true, lowStock: true, weekly: false });
  const [errors, setErrors] = useState<{ rfc?: string }>({});

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    // RFC de persona moral: 3 letras + 6 dígitos de fecha + 3 de homoclave.
    if (!/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(form.rfc.toUpperCase())) {
      setErrors({ rfc: "RFC con formato inválido (ej. DNO150101AB1)." });
      return;
    }
    setErrors({});
    notify("Cambios guardados ✓");
  };

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card className="view-in">
        <h2 className="font-semibold">Datos de la empresa</h2>
        <form onSubmit={save} className="mt-4 space-y-4" noValidate>
          <div>
            <label htmlFor="aj-company" className="text-sm font-semibold">
              Razón social
            </label>
            <input id="aj-company" className={`mt-1 ${field}`} value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="aj-rfc" className="text-sm font-semibold">
                RFC
              </label>
              <input id="aj-rfc" className={`mt-1 font-mono uppercase ${field}`} value={form.rfc} onChange={(e) => setForm({ ...form, rfc: e.target.value })} aria-invalid={!!errors.rfc} aria-describedby={errors.rfc ? "aj-rfc-err" : undefined} />
              {errors.rfc && (
                <p id="aj-rfc-err" className="mt-1 text-sm text-[#dc3c3d]">
                  {errors.rfc}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="aj-branch" className="text-sm font-semibold">
                Sucursal
              </label>
              <select id="aj-branch" className={`mt-1 ${field}`} value={form.branch} onChange={(e) => setForm({ ...form, branch: e.target.value })}>
                {["Tuxtla", "Chiapa de Corzo", "San Cristóbal", "Tapachula"].map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="aj-cur" className="text-sm font-semibold">
              Moneda
            </label>
            <select id="aj-cur" className={`mt-1 ${field}`} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
              <option value="MXN">Peso mexicano (MXN)</option>
              <option value="USD">Dólar estadounidense (USD)</option>
            </select>
          </div>
          <div className="flex justify-end">
            <Button variant="primary" type="submit">
              Guardar cambios
            </Button>
          </div>
        </form>
      </Card>

      <Card className="view-in">
        <h2 className="font-semibold">Preferencias</h2>
        <div className="mt-2 divide-y divide-[var(--border)]">
          <Toggle id="t-dark" label="Modo oscuro" hint="Cambia la apariencia de todo el panel." checked={theme === "dark"} onChange={(v) => setTheme(v ? "dark" : "light")} />
          <Toggle id="t-mail" label="Correos de pedidos" hint="Avisar al cliente cuando su pedido cambie de estado." checked={prefs.emails} onChange={(v) => setPrefs({ ...prefs, emails: v })} />
          <Toggle id="t-low" label="Alertas de stock bajo" hint="Notificar cuando un producto baje de su mínimo." checked={prefs.lowStock} onChange={(v) => setPrefs({ ...prefs, lowStock: v })} />
          <Toggle id="t-week" label="Reporte semanal" hint="Resumen de ventas cada lunes a las 8:00." checked={prefs.weekly} onChange={(v) => setPrefs({ ...prefs, weekly: v })} />
        </div>
      </Card>
    </div>
  );
}
