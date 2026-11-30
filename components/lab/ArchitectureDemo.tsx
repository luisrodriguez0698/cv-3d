"use client";

import { useRef, useState } from "react";
import gsap from "gsap";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";
import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP, MotionPathPlugin, DrawSVGPlugin, ScrollTrigger);

/* ── Diagrama de arquitectura ──────────────────────────────── */

type NodeId = "client" | "gateway" | "tenant" | "orders" | "payments" | "cache" | "sql" | "queue" | "worker";

const NODES: Record<NodeId, { x: number; y: number; title: string; sub: string; color: string; icon: string }> = {
  client: { x: 100, y: 260, title: "Navegador", sub: "Angular / Next.js", color: "#ff4f6d", icon: "🖥️" },
  gateway: { x: 320, y: 260, title: "API .NET", sub: "Gateway + JWT", color: "#9b7bff", icon: "⚙️" },
  tenant: { x: 320, y: 80, title: "Tenant resolver", sub: "subdominio → TenantId", color: "#9b7bff", icon: "🏫" },
  orders: { x: 560, y: 180, title: "Pedidos", sub: ".NET · EF Core", color: "#9b7bff", icon: "🧾" },
  payments: { x: 560, y: 360, title: "Pagos", sub: "NestJS", color: "#ff5a7a", icon: "💳" },
  cache: { x: 820, y: 60, title: "Redis", sub: "caché de catálogo", color: "#ff6b5b", icon: "⚡" },
  sql: { x: 820, y: 200, title: "SQL Server", sub: "filtro por TenantId", color: "#ff8a5b", icon: "🗄️" },
  queue: { x: 820, y: 340, title: "Service Bus", sub: "eventos", color: "#18c1d6", icon: "📨" },
  worker: { x: 820, y: 470, title: "Worker", sub: "facturas y correos", color: "#18c1d6", icon: "🤖" },
};

const EDGES: [NodeId, NodeId][] = [
  ["client", "gateway"],
  ["gateway", "tenant"],
  ["gateway", "orders"],
  ["gateway", "payments"],
  ["orders", "cache"],
  ["orders", "sql"],
  ["orders", "queue"],
  ["payments", "sql"],
  ["queue", "worker"],
];

const STEPS: { edge: [NodeId, NodeId]; reverse?: boolean; title: string; text: string; ms: string }[] = [
  { edge: ["client", "gateway"], title: "1 · Petición", text: "El usuario confirma su pedido. Angular envía POST /api/orders con el JWT y una clave de idempotencia.", ms: "0 ms" },
  { edge: ["gateway", "tenant"], title: "2 · ¿Qué institución?", text: "Se resuelve el tenant por subdominio y token. Sin tenant activo, la petición termina aquí con 403.", ms: "+3 ms" },
  { edge: ["gateway", "orders"], title: "3 · Validación", text: "FluentValidation revisa el cuerpo y la petición llega al servicio de pedidos con el TenantId en contexto.", ms: "+5 ms" },
  { edge: ["orders", "cache"], title: "4 · Caché", text: "Precios y catálogo salen de Redis: no hace falta ir a la base de datos para leerlos.", ms: "+2 ms" },
  { edge: ["orders", "sql"], title: "5 · Transacción", text: "usp_RegistrarPedido bloquea el inventario, inserta el pedido y descuenta existencias: todo o nada.", ms: "+60 ms" },
  { edge: ["orders", "queue"], title: "6 · Evento", text: "Se publica PedidoCreado. Lo lento (facturar, notificar) no bloquea la respuesta al usuario.", ms: "+4 ms" },
  { edge: ["queue", "worker"], title: "7 · En segundo plano", text: "El worker genera la factura CFDI y envía el correo de confirmación, con reintentos si algo falla.", ms: "async" },
  { edge: ["client", "gateway"], reverse: true, title: "8 · Respuesta", text: "201 Created en menos de 150 ms. La interfaz se actualiza al instante gracias a signals.", ms: "≈ 120 ms" },
];

const edgeId = (a: NodeId, b: NodeId) => `edge-${a}-${b}`;

function edgePath(a: NodeId, b: NodeId) {
  const A = NODES[a];
  const B = NODES[b];
  const mx = (A.x + B.x) / 2;
  return `M${A.x},${A.y} C${mx},${A.y} ${mx},${B.y} ${B.x},${B.y}`;
}

/* ── Modelo entidad-relación ────────────────────────────────── */

type TableId = "Tenant" | "Usuario" | "Cliente" | "Pedido" | "PedidoDetalle" | "Producto" | "Inventario";

const TABLES: Record<TableId, { x: number; y: number; cols: [string, string][] }> = {
  Tenant: { x: 40, y: 40, cols: [["TenantId", "PK"], ["Nombre", ""], ["Subdominio", "UQ"], ["Plan", ""]] },
  Usuario: { x: 40, y: 330, cols: [["UsuarioId", "PK"], ["TenantId", "FK"], ["Email", "UQ"], ["Rol", ""]] },
  Cliente: { x: 370, y: 40, cols: [["ClienteId", "PK"], ["TenantId", "FK"], ["Nombre", ""], ["RFC", ""]] },
  Pedido: { x: 370, y: 300, cols: [["PedidoId", "PK"], ["TenantId", "FK"], ["ClienteId", "FK"], ["Fecha", ""], ["Estado", ""], ["Total", ""]] },
  Producto: { x: 700, y: 40, cols: [["ProductoId", "PK"], ["TenantId", "FK"], ["Nombre", ""], ["Precio", ""]] },
  PedidoDetalle: { x: 700, y: 270, cols: [["PedidoId", "PK FK"], ["ProductoId", "PK FK"], ["Cantidad", ""], ["PrecioUnitario", ""]] },
  Inventario: { x: 700, y: 470, cols: [["ProductoId", "PK FK"], ["TenantId", "FK"], ["Existencia", ""]] },
};

const TW = 240;
const ROW = 24;
const HEAD = 34;
const tableH = (t: TableId) => HEAD + TABLES[t].cols.length * ROW + 8;

const RELATIONS: { from: TableId; to: TableId; label: string }[] = [
  { from: "Tenant", to: "Usuario", label: "1:N" },
  { from: "Tenant", to: "Cliente", label: "1:N" },
  { from: "Cliente", to: "Pedido", label: "1:N" },
  { from: "Pedido", to: "PedidoDetalle", label: "1:N" },
  { from: "Producto", to: "PedidoDetalle", label: "1:N" },
  { from: "Producto", to: "Inventario", label: "1:1" },
];

function relationPath(from: TableId, to: TableId) {
  const A = TABLES[from];
  const B = TABLES[to];
  const ah = tableH(from);
  const bh = tableH(to);
  // Misma columna → vertical; si no, horizontal desde el lateral.
  if (Math.abs(A.x - B.x) < 10) {
    const x = A.x + TW / 2;
    return { d: `M${x},${A.y + ah} L${x},${B.y}`, lx: x + 8, ly: (A.y + ah + B.y) / 2 };
  }
  const x1 = A.x + TW;
  const y1 = A.y + ah / 2;
  const x2 = B.x;
  const y2 = B.y + bh / 2;
  const mx = (x1 + x2) / 2;
  return { d: `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`, lx: mx + 6, ly: (y1 + y2) / 2 - 6 };
}

export default function ArchitectureDemo() {
  const root = useRef<HTMLElement>(null);
  const [step, setStep] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [hoverTable, setHoverTable] = useState<TableId | null>(null);
  const { contextSafe } = useGSAP({ scope: root });

  // Entrada y relaciones del modelo que se dibujan con el scroll.
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from(".arch-in", { y: 30, autoAlpha: 0, stagger: 0.1, duration: 0.7, ease: "power3.out" });
        gsap.from(".arch-node", { scale: 0, transformOrigin: "center", stagger: 0.06, duration: 0.6, ease: "back.out(2)", delay: 0.3 });
        // Las aristas son punteadas: DrawSVG pisaría el patrón, así que entran con un fundido.
        gsap.from(".arch-edge", { autoAlpha: 0, stagger: 0.05, duration: 0.6, delay: 0.5 });
        gsap.from(".er-table", { y: 30, autoAlpha: 0, stagger: 0.08, duration: 0.6, scrollTrigger: { trigger: ".er", start: "top 75%" } });
        gsap.from(".er-rel", { drawSVG: 0, stagger: 0.15, duration: 0.9, ease: "power2.inOut", scrollTrigger: { trigger: ".er", start: "top 60%" } });
      });
    },
    { scope: root },
  );

  /** Anima el paquete por la arista del paso i. */
  const runStep = contextSafe((i: number, onDone?: () => void) => {
    const s = STEPS[i];
    if (!s) return;
    setStep(i);
    const [a, b] = s.edge;
    const path = `#${edgeId(a, b)}`;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    gsap.set(".packet", { autoAlpha: 1 });
    gsap.killTweensOf(".packet");
    gsap.to(".packet", {
      motionPath: { path, align: path, alignOrigin: [0.5, 0.5], start: s.reverse ? 1 : 0, end: s.reverse ? 0 : 1 },
      duration: reduce ? 0.01 : 1.1,
      ease: "power2.inOut",
      onComplete: () => {
        gsap.fromTo(`.node-${s.reverse ? a : b} .node-ring`, { scale: 1, autoAlpha: 0.9 }, { scale: 1.5, autoAlpha: 0, duration: 0.6, transformOrigin: "center" });
        onDone?.();
      },
    });
  });

  const playAll = () => {
    if (playing) return;
    setPlaying(true);
    const next = (i: number) => {
      if (i >= STEPS.length) {
        setPlaying(false);
        return;
      }
      runStep(i, () => window.setTimeout(() => next(i + 1), 650));
    };
    next(0);
  };

  const current = step >= 0 ? STEPS[step] : null;
  const activeEdge = current ? edgeId(current.edge[0], current.edge[1]) : null;
  const related = (t: TableId) => RELATIONS.some((r) => (r.from === hoverTable && r.to === t) || (r.to === hoverTable && r.from === t));

  return (
    <main ref={root} className="min-h-dvh bg-[#0b1020] px-4 pt-16 pb-32 text-[#e8ecf6] sm:px-8">
      <header className="arch-in mx-auto max-w-6xl">
        <p className="text-sm font-bold tracking-[0.25em] text-[#00d3a7] uppercase">Arquitectura y datos</p>
        <h1 className="mt-3 font-display text-4xl font-bold sm:text-6xl">Del clic a la base de datos</h1>
        <p className="mt-4 max-w-2xl text-[#a3adc2]">Así viaja una petición en una plataforma multi-tenant como las que construyo: cada institución ve solo sus datos y lo lento se hace en segundo plano.</p>
      </header>

      {/* Recorrido de la petición */}
      <section className="arch-in mx-auto mt-10 max-w-6xl rounded-3xl bg-white/[0.03] p-4 ring-1 ring-white/10 sm:p-6" aria-labelledby="flow-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="flow-title" className="font-display text-2xl font-bold">
            Recorrido de una petición
          </h2>
          <div className="flex gap-2">
            <button type="button" onClick={() => runStep(Math.max(0, step - 1))} disabled={playing || step <= 0} className="rounded-xl px-3 py-2 text-sm font-semibold ring-1 ring-white/15 disabled:opacity-40">
              ← Anterior
            </button>
            <button type="button" onClick={() => runStep(Math.min(STEPS.length - 1, step + 1))} disabled={playing || step >= STEPS.length - 1} className="rounded-xl px-3 py-2 text-sm font-semibold ring-1 ring-white/15 disabled:opacity-40">
              Siguiente →
            </button>
            <button type="button" onClick={playAll} disabled={playing} className="rounded-xl bg-[#00d3a7] px-4 py-2 text-sm font-bold text-[#0b1020] disabled:opacity-60">
              {playing ? "Reproduciendo…" : "▶ Reproducir todo"}
            </button>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <svg viewBox="0 0 960 540" className="min-w-[720px]" role="img" aria-label="Diagrama de arquitectura: navegador, API .NET, servicios de pedidos y pagos, Redis, SQL Server, Service Bus y worker">
            {EDGES.map(([a, b]) => {
              const id = edgeId(a, b);
              const active = id === activeEdge;
              return <path key={id} id={id} className="arch-edge" d={edgePath(a, b)} fill="none" stroke={active ? "#00d3a7" : "#ffffff26"} strokeWidth={active ? 3 : 2} strokeDasharray={active ? undefined : "6 6"} />;
            })}
            {(Object.keys(NODES) as NodeId[]).map((id) => {
              const n = NODES[id];
              const lit = current && (current.edge[0] === id || current.edge[1] === id);
              return (
                <g key={id} className={`node-${id}`} transform={`translate(${n.x},${n.y})`}>
                  <g className="arch-node">
                  <rect className="node-ring" x={-78} y={-34} width={156} height={68} rx={18} fill="none" stroke={n.color} strokeWidth={2} opacity={0} />
                  <rect x={-78} y={-34} width={156} height={68} rx={18} fill={lit ? `${n.color}33` : "#141a2e"} stroke={lit ? n.color : "#ffffff22"} strokeWidth={lit ? 2 : 1} />
                  <text x={-58} y={6} fontSize={22}>
                    {n.icon}
                  </text>
                  <text x={-26} y={-3} fontSize={14} fontWeight={700} fill="#e8ecf6">
                    {n.title}
                  </text>
                  <text x={-26} y={15} fontSize={10.5} fill="#a3adc2">
                    {n.sub}
                  </text>
                  </g>
                </g>
              );
            })}
            <circle className="packet" r={9} fill="#00d3a7" stroke="#0b1020" strokeWidth={3} opacity={0} />
          </svg>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]" aria-live="polite">
          <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
            <p className="font-bold text-[#00d3a7]">{current ? current.title : "Pulsa “Reproducir todo” o avanza paso a paso"}</p>
            <p className="mt-1 text-[#c4cbe0]">{current ? current.text : "Verás el paquete viajar entre servicios con la explicación de cada etapa."}</p>
          </div>
          <div className="grid min-w-28 place-items-center rounded-2xl bg-white/5 p-4 text-center ring-1 ring-white/10">
            <p className="text-xs tracking-wider text-[#a3adc2] uppercase">Tiempo</p>
            <p className="font-display text-2xl font-bold">{current?.ms ?? "—"}</p>
          </div>
        </div>
        <ol className="mt-3 flex flex-wrap gap-1.5" aria-label="Pasos">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <button type="button" disabled={playing} onClick={() => runStep(i)} aria-current={i === step} className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ${i === step ? "bg-[#00d3a7] text-[#0b1020] ring-[#00d3a7]" : "text-[#a3adc2] ring-white/15 hover:text-white"}`}>
                {i + 1}
              </button>
            </li>
          ))}
        </ol>
      </section>

      {/* Modelo de datos */}
      <section className="er mx-auto mt-12 max-w-6xl rounded-3xl bg-white/[0.03] p-4 ring-1 ring-white/10 sm:p-6" aria-labelledby="er-title">
        <h2 id="er-title" className="font-display text-2xl font-bold">
          Modelo de datos multi-tenant
        </h2>
        <p className="mt-1 text-[#a3adc2]">Pasa el ratón por una tabla para ver sus relaciones. Toda tabla de negocio lleva TenantId e índice compuesto que empieza por él.</p>
        <div className="mt-4 overflow-x-auto">
          <svg viewBox="0 0 980 600" className="min-w-[720px]" role="img" aria-label="Modelo entidad-relación: Tenant, Usuario, Cliente, Pedido, PedidoDetalle, Producto e Inventario">
            {RELATIONS.map((r) => {
              const p = relationPath(r.from, r.to);
              const on = hoverTable === r.from || hoverTable === r.to;
              return (
                <g key={`${r.from}-${r.to}`}>
                  <path className="er-rel" d={p.d} fill="none" stroke={on ? "#00d3a7" : "#ffffff40"} strokeWidth={on ? 2.5 : 1.5} />
                  <text x={p.lx} y={p.ly} fontSize={11} fontWeight={700} fill={on ? "#00d3a7" : "#a3adc2"}>
                    {r.label}
                  </text>
                </g>
              );
            })}
            {(Object.keys(TABLES) as TableId[]).map((id) => {
              const t = TABLES[id];
              const h = tableH(id);
              const dim = hoverTable !== null && hoverTable !== id && !related(id);
              return (
                <g key={id} transform={`translate(${t.x},${t.y})`} opacity={dim ? 0.35 : 1} onPointerEnter={() => setHoverTable(id)} onPointerLeave={() => setHoverTable(null)} style={{ transition: "opacity 0.2s" }}>
                  <g className="er-table">
                  <rect width={TW} height={h} rx={14} fill="#141a2e" stroke={hoverTable === id ? "#00d3a7" : "#ffffff22"} strokeWidth={hoverTable === id ? 2 : 1} />
                  <rect width={TW} height={HEAD} rx={14} fill="#1d2542" />
                  <rect y={HEAD - 14} width={TW} height={14} fill="#1d2542" />
                  <text x={14} y={22} fontSize={14} fontWeight={700} fill="#e8ecf6">
                    🗂 dbo.{id}
                  </text>
                  {t.cols.map(([name, key], i) => (
                    <g key={name} transform={`translate(0,${HEAD + 6 + i * ROW})`}>
                      <text x={14} y={14} fontSize={12} fill={key.includes("PK") ? "#ffd166" : key.includes("FK") ? "#7cc4ff" : "#c4cbe0"} fontFamily="ui-monospace, monospace">
                        {name}
                      </text>
                      {key && (
                        <text x={TW - 14} y={14} fontSize={10} textAnchor="end" fontWeight={700} fill="#a3adc2">
                          {key}
                        </text>
                      )}
                    </g>
                  ))}
                  </g>
                </g>
              );
            })}
          </svg>
        </div>
        <ul className="mt-4 flex flex-wrap gap-4 text-xs text-[#a3adc2]">
          <li>
            <span className="font-mono text-[#ffd166]">PK</span> llave primaria
          </li>
          <li>
            <span className="font-mono text-[#7cc4ff]">FK</span> llave foránea
          </li>
          <li>
            <span className="font-mono">UQ</span> única por tenant
          </li>
        </ul>
      </section>
    </main>
  );
}
