"use client";

import { usePause } from "@/lib/pause";
import { useEffect, useState } from "react";
import { useMP } from "@/lib/multiplayer";
import {
  RACE_COUNTDOWN,
  TRACKS,
  TRACK_IDS,
  bestTime,
  goVote,
  isHost,
  openLobby,
  togglePause,
  lapsFor,
  leaveRace,
  me,
  pickCar,
  raceClock,
  restartRace,
  setConfig,
  setReady,
  standings,
  startRace,
  useRace,
  vote,
  type DamageMode,
  type TrackId,
  type Vote,
} from "@/lib/race";
import { envLabel } from "@/lib/envSync";
import { RACE_STATS, VEHICLES, VEHICLE_TYPES, decodeCar } from "@/lib/garage";
import { cameraControl } from "@/lib/cameraControl";
import { Swatches } from "./Multiplayer";
import CarThumb from "./CarThumb";
import dynamic from "next/dynamic";

/** Vista 3D giratoria del carrito (se carga aparte, solo al abrir el menú). */
const CarPreview3D = dynamic(() => import("./CarPreview3D"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse rounded-xl bg-white/60" />,
});

/**
 * Interfaz de las carreras (mundo de carreras): lobby (pista, vueltas, daños, vehículo, listo),
 * cuenta regresiva, marcador, cámara de dron al terminar, podio con tiempo de espera y votación
 * de la siguiente pista. Sirve para la contrarreloj (solo) y para las carreras de la sala.
 */

export const fmtTime = (t: number) => {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, "0")}`;
};

function usePlayerInfo() {
  const players = useMP((s) => s.players);
  const selfId = useMP((s) => s.selfId);
  const name = useMP((s) => s.name);
  const color = useMP((s) => s.color);
  return (id: string) =>
    id === selfId || id === "solo"
      ? { name: name.trim() || "Tú", color, me: true }
      : {
          ...(players.find((p) => p.id === id) ?? { name: "?", color: "#999" }),
          me: false,
        };
}

/** Re-renderiza cada `ms` (relojes y cuentas atrás). */
function useTicker(ms = 250) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), ms);
    return () => clearInterval(id);
  }, [ms]);
}

const secsLeft = (at: number) =>
  Math.max(0, Math.ceil((at - performance.now()) / 1000));

const DAMAGE: Record<DamageMode, { label: string; desc: string }> = {
  off: { label: "💥 Solo empujones", desc: "Sin vida: nadie se daña ni se destruye. Los choques rebotan más fuerte, como carritos chocones." },
  arcade: { label: "❤️ Con vida", desc: "Los golpes quitan vida. Si te destruyes, reapareces en el último checkpoint en 1.5 s." },
  real: { label: "❤️ Realista", desc: "Con vida, como en el mundo abierto: si te destruyes pierdes 4 s." },
};

function Seg<T extends string | number>({
  options,
  value,
  onPick,
  disabled,
}: {
  options: [T, string][];
  value: T;
  onPick: (v: T) => void;
  disabled: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map(([v, label]) => (
        <button
          key={String(v)}
          type="button"
          disabled={disabled}
          onClick={() => onPick(v)}
          className={`rounded-full px-3 py-1.5 text-xs font-bold transition disabled:cursor-default ${v === value ? "bg-ink text-cream" : "bg-white text-ink ring-1 ring-ink/10 enabled:hover:bg-ink/5"} ${disabled && v !== value ? "opacity-50" : ""}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

const Label = ({ children }: { children: React.ReactNode }) => (
  <p className="mt-3 mb-1.5 text-[11px] font-bold tracking-wider text-ink/50 uppercase">
    {children}
  </p>
);

/**
 * Bloque de la sala de espera: deja claro quién decide. `locked`: lo decide el anfitrión (los demás
 * solo lo ven, atenuado y con borde punteado).
 */
function Section({
  title,
  badge,
  locked,
  children,
}: {
  title: string;
  badge?: React.ReactNode;
  locked?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section
      className={`mt-3 rounded-2xl p-3 ${locked ? "border-2 border-dashed border-ink/15 bg-ink/[0.04]" : "bg-white/60 ring-1 ring-ink/10"}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-sm font-bold">{title}</h3>
        {badge}
      </div>
      <div className={locked ? "[&_button:disabled]:cursor-not-allowed" : ""}>
        {children}
      </div>
    </section>
  );
}

const Badge = ({
  tone,
  children,
}: {
  tone: "host" | "me" | "lock";
  children: React.ReactNode;
}) => (
  <span
    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${tone === "host" ? "bg-[#ffb020]/20 text-[#8a5a00]" : tone === "me" ? "bg-[#22c38e]/15 text-[#1a9e72]" : "bg-ink/10 text-ink/60"}`}
  >
    {children}
  </span>
);

const Panel = ({
  children,
  wide = false,
}: {
  children: React.ReactNode;
  wide?: boolean;
}) => (
  <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-ink/45 p-3 backdrop-blur-sm">
    <div
      className={`max-h-[94dvh] w-full ${wide ? "max-w-2xl" : "max-w-lg"} overflow-y-auto rounded-3xl bg-cream p-4 text-ink shadow-2xl sm:p-5 [@media(max-height:480px)]:p-3`}
    >
      {children}
    </div>
  </div>
);

// ── Pistas y vehículos ──────────────────────────────────────────

function TrackCard({
  id,
  selected,
  onPick,
  disabled,
  laps,
  footer,
}: {
  id: TrackId;
  selected: boolean;
  onPick?: () => void;
  disabled?: boolean;
  laps: number;
  footer?: React.ReactNode;
}) {
  const t = TRACKS[id];
  const best = bestTime(id, laps);
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onPick}
      className={`flex flex-col items-center rounded-2xl p-2.5 text-center transition disabled:cursor-default ${selected ? "bg-white shadow ring-2 ring-coral" : "bg-white/70 ring-1 ring-ink/10 enabled:hover:bg-white"}`}
    >
      <span
        className="text-3xl [@media(max-height:480px)]:text-2xl"
        aria-hidden
      >
        {t.emoji}
      </span>
      <span className="font-display text-sm leading-tight font-bold">
        {t.name}
      </span>
      <span className="mt-0.5 text-[11px] leading-tight text-ink/60 [@media(max-height:480px)]:hidden">
        {t.desc}
      </span>
      <span className="mt-1 text-[11px] font-bold text-ink/50">
        {(t.length / 1000).toFixed(2)} km · {t.jumps.length} salto
        {t.jumps.length === 1 ? "" : "s"}
      </span>
      <span className="text-[11px] font-bold text-[#1a9e72]">
        {best ? `⏱️ Récord ${fmtTime(best)}` : "Sin récord"}
      </span>
      {footer}
    </button>
  );
}

function Bar({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center gap-1.5 text-[10px] font-bold text-ink/60">
      <span className="w-12 text-left">{label}</span>
      <span className="flex flex-1 gap-0.5">
        {[1, 2, 3, 4, 5].map((i) => (
          <span
            key={i}
            className={`h-1.5 flex-1 rounded-full ${i <= value ? "bg-coral" : "bg-ink/10"}`}
          />
        ))}
      </span>
    </div>
  );
}

/** Elección de vehículo para la carrera: todos rinden parecido, cambia el estilo. */
function CarPicker() {
  const myCar = useRace((s) => s.myCar);
  const car = useMP((s) => s.car);
  const color = useMP((s) => s.color);
  return (
    <>
      <Label>Vehículo (categoría única: misma punta, distinto estilo)</Label>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {VEHICLE_TYPES.map((v) => {
          const st = RACE_STATS[v];
          const sel = v === myCar;
          return (
            <button
              key={v}
              type="button"
              onClick={() => pickCar(v)}
              className={`rounded-2xl p-2 text-center transition ${sel ? "bg-white shadow ring-2 ring-coral" : "bg-white/70 ring-1 ring-ink/10 hover:bg-white"}`}
              aria-pressed={sel}
            >
              <CarThumb
                car={car}
                color={color}
                type={v}
                className="mx-auto h-10 w-20"
              />
              <p className="text-xs leading-tight font-bold">
                {VEHICLES[v].name}
              </p>
              <p className="mb-1 text-[10px] leading-tight text-ink/50">
                {st.note}
              </p>
              <Bar label="Velocidad" value={st.velocidad} />
              <Bar label="Acelerac." value={st.aceleracion} />
              <Bar label="Agarre" value={st.agarre} />
            </button>
          );
        })}
      </div>
    </>
  );
}

/** Tu carrito tal como lo verán los demás (tipo de la carrera, pintura y diseño del garaje). */
function MyCarPreview() {
  const myCar = useRace((s) => s.myCar);
  const car = useMP((s) => s.car);
  const color = useMP((s) => s.color);
  const name = useMP((s) => s.name);
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-white p-2 ring-1 ring-ink/10 sm:flex-row sm:items-center">
      <CarPreview3D
        car={car}
        color={color}
        type={myCar}
        className="h-44 w-full shrink-0 sm:w-64"
      />
      <div className="min-w-0 text-xs text-ink/60">
        <p className="truncate font-display text-sm font-bold text-ink">
          {name.trim() || "Tú"}
        </p>
        <p>{VEHICLES[myCar].name}</p>
        <p className="mt-0.5">
          Así te verán los demás. Stickers, rines y número se cambian en 🛠️
          Garaje.
        </p>
      </div>
    </div>
  );
}

// ── Lobby ───────────────────────────────────────────────────────

function Lobby() {
  const solo = useRace((s) => s.solo);
  const config = useRace((s) => s.config);
  const ready = useRace((s) => s.ready);
  const cars = useRace((s) => s.cars);
  const players = useMP((s) => s.players);
  const selfId = useMP((s) => s.selfId);
  const hostId = useMP((s) => s.hostId);
  const host = isHost();
  const info = usePlayerInfo();
  const ids = solo ? [] : [selfId ?? "", ...players.map((p) => p.id)];
  const inLobby = useRace((s) => s.inLobby);
  const meReady = !!(selfId && ready[selfId]);
  const readyCount = players.filter((p) => ready[p.id]).length + 1;
  // Los que están en la sala de espera y aún no dan «Listo»: la salida espera por ellos.
  const waiting = players.filter(
    (p) => p.id !== hostId && inLobby[p.id] && !ready[p.id],
  );
  const allReady = waiting.length === 0;
  const myCfg = useMP((s) => s.car);

  return (
    <Panel wide>
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 className="font-display text-2xl font-bold">
          {solo ? "⏱️ Contrarreloj" : "🏁 Carrera en línea"}
        </h2>
        {!solo && (
          <span className="rounded-full bg-white px-3 py-1 text-xs font-bold ring-1 ring-ink/10">
            Sala {useMP.getState().code}
          </span>
        )}
      </div>
      <p
        className={`mb-1 rounded-xl bg-white px-3 py-2 text-xs text-ink/70 ${solo || host || meReady ? "[@media(max-height:480px)]:hidden" : ""}`}
      >
        {solo
          ? "Corres solo contra el reloj en el mundo de carreras. Tu mejor tiempo se guarda en este dispositivo."
          : host
            ? "Elige la pista; la salida se activa cuando todos den «Listo». Se corre en el mundo de carreras; al terminar tú decides si repetir u otra pista."
            : meReady
              ? "¡Listo! Espera a que el anfitrión dé la salida."
              : "Sala de espera: elige tu vehículo y tu color, y dale «✅ ¡Listo!». El anfitrión arranca cuando todos estén listos."}
      </p>

      <Section
        title="🏁 La carrera"
        locked={!solo && !host}
        badge={
          solo ? undefined : host ? (
            <Badge tone="host">👑 Tú decides (eres el anfitrión)</Badge>
          ) : (
            <Badge tone="lock">
              🔒 Solo la cambia {info(hostId ?? "").name} (anfitrión)
            </Badge>
          )
        }
      >
        <Label>Pista</Label>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {TRACK_IDS.map((id) => (
            <TrackCard
              key={id}
              id={id}
              laps={config.laps}
              selected={config.track === id}
              disabled={!host}
              onPick={() => setConfig({ track: id })}
            />
          ))}
        </div>

        <div className="grid gap-x-4 sm:grid-cols-2">
          <div>
            <Label>Vueltas</Label>
            <Seg
              options={[
                [1, "1"],
                [2, "2"],
                [3, "3"],
                [5, "5"],
              ]}
              value={config.laps}
              onPick={(v) => setConfig({ laps: v })}
              disabled={!host}
            />
          </div>
          <div>
            <Label>Vida y daños</Label>
            <Seg
              options={(Object.keys(DAMAGE) as DamageMode[]).map((k) => [
                k,
                DAMAGE[k].label,
              ])}
              value={config.damage}
              onPick={(v) => setConfig({ damage: v })}
              disabled={!host}
            />
          </div>
        </div>
        <p className="mt-1 text-xs text-ink/60">{DAMAGE[config.damage].desc}</p>
        <Label>Piso</Label>
        <Seg
          options={[
            ["normal", "🛣️ Normal"],
            ["ice", "🧊 Pista congelada"],
          ]}
          value={config.ice ? "ice" : "normal"}
          onPick={(v) => setConfig({ ice: v === "ice" })}
          disabled={!host}
        />
        <p className="mt-1 text-xs text-ink/60">
          {config.ice
            ? "Todo el piso es hielo: frena antes de las curvas y ojo con los derrapes."
            : "Agarre normal (algunas pistas igual tienen tramos de hielo)."}
        </p>
        {!solo && (
          <>
            <Label>Choques entre jugadores</Label>
            <Seg
              options={[
                ["normal", "Normales"],
                ["ghost", "Fantasma"],
              ]}
              value={config.ghost ? "ghost" : "normal"}
              onPick={(v) => setConfig({ ghost: v === "ghost" })}
              disabled={!host}
            />
            <p className="mt-1 text-xs text-ink/60">
              {config.ghost
                ? "Nadie choca con nadie: carrera limpia."
                : "Puedes empujar a los demás (los primeros 5 s siempre son fantasma)."}
            </p>
          </>
        )}
        <p className="mt-2 rounded-xl bg-white px-3 py-2 text-xs text-ink/70 ring-1 ring-ink/10 [@media(max-height:480px)]:hidden">
          🎲 Clima aleatorio: se sortea al dar la salida. Al volver al mundo
          abierto regresa el clima de antes.
        </p>
      </Section>

      <Section
        title="🙋 Tu carrito"
        badge={solo ? undefined : <Badge tone="me">✏️ Esto lo eliges tú</Badge>}
      >
        <MyCarPreview />
        <CarPicker />
        {!solo && (
          <>
            <Label>Tu color</Label>
            <Swatches />
          </>
        )}
      </Section>

      {!solo && (
        <>
          <Label>
            Pilotos · {readyCount} listo{readyCount === 1 ? "" : "s"}
          </Label>
          <ul className="space-y-1">
            {ids.map((id) => {
              const p = info(id);
              const isH = id === hostId;
              const ok = isH || ready[id];
              const here = isH || p.me || inLobby[id];
              const car = cars[id];
              const cfg = p.me ? myCfg : decodeCar((p as { car?: string }).car);
              return (
                <li
                  key={id}
                  className="flex items-center gap-2 rounded-xl bg-white px-2 py-1 text-sm font-bold ring-1 ring-ink/10"
                >
                  <CarThumb
                    car={cfg}
                    color={p.color}
                    type={car ?? cfg.type}
                    className="h-9 w-[72px] shrink-0"
                    title={VEHICLES[car ?? cfg.type].name}
                  />
                  <span className="min-w-0 flex-1 truncate">
                    {p.name} {p.me && <span className="text-ink/40">(tú)</span>}{" "}
                    {isH && <span className="text-ink/40">· anfitrión</span>}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs ${ok ? "bg-[#22c38e]/15 text-[#1a9e72]" : here ? "bg-[#ffb020]/20 text-[#a86a00]" : "bg-ink/5 text-ink/40"}`}
                  >
                    {isH
                      ? "👑 da la salida"
                      : ok
                        ? "✅ Listo"
                        : here
                          ? "⏳ Eligiendo…"
                          : "No está en la carrera"}
                  </span>
                </li>
              );
            })}
          </ul>
          {players.length === 0 && (
            <p className="mt-2 text-xs text-ink/60">
              Comparte el código de la sala para que entren tus amigos (o corre
              tú solo para probar la pista).
            </p>
          )}
        </>
      )}

      {/* Fijos abajo: en pantallas bajas (celular en horizontal) la salida queda siempre a la mano. */}
      <div className="sticky -bottom-4 z-10 -mx-4 mt-4 flex gap-2 bg-cream px-4 pt-2 pb-4 sm:-bottom-5 sm:-mx-5 sm:px-5 sm:pb-5 [@media(max-height:480px)]:-bottom-3 [@media(max-height:480px)]:-mx-3 [@media(max-height:480px)]:px-3 [@media(max-height:480px)]:pb-3">
        <button
          type="button"
          onClick={() => leaveRace()}
          className="rounded-xl bg-ink/10 px-4 py-2.5 text-sm font-bold"
        >
          {host ? "Cancelar" : "Salir"}
        </button>
        {host ? (
          <button
            type="button"
            onClick={startRace}
            disabled={!solo && !allReady}
            className="flex-1 rounded-xl bg-coral px-3 py-2.5 font-bold text-white shadow disabled:bg-ink/30 disabled:shadow-none"
          >
            {solo || allReady
              ? `🚦 ¡Empezar!${solo ? "" : ` (${readyCount} piloto${readyCount > 1 ? "s" : ""})`}`
              : `⏳ Esperando a ${waiting.length} piloto${waiting.length > 1 ? "s" : ""}…`}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setReady(!meReady)}
            className={`flex-1 rounded-xl px-3 py-2.5 font-bold shadow ${meReady ? "bg-[#22c38e] text-white" : "bg-coral text-white"}`}
          >
            {meReady ? "✅ ¡Listo! · toca para cambiar algo" : "✅ ¡Listo!"}
          </button>
        )}
      </div>
      {host && !solo && !allReady && (
        <button
          type="button"
          onClick={startRace}
          className="mt-2 w-full text-center text-xs font-bold text-ink/50 underline hover:text-ink"
        >
          ¿Alguien no responde? Empezar solo con los listos ({readyCount})
        </button>
      )}
    </Panel>
  );
}

// ── Carga de la pista (igual para todos) ───────────────────────

const TIPS = [
  "En las rampas, suelta el acelerador antes del borde para caer derecho.",
  "Espacio + A/D en el aire: giro. Con W/S: mortal.",
  "Si te sales del mapa o vuelcas, vuelves al último checkpoint.",
  "Al terminar, la cámara de dron te deja seguir a quien aún corre.",
  "El vado frena: entra recto y con tracción 4H.",
];

function LoadingScreen() {
  const config = useRace((s) => s.config);
  const grid = useRace((s) => s.grid);
  const loaded = useRace((s) => s.loaded);
  const solo = useRace((s) => s.solo);
  const raceEnv = useRace((s) => s.env);
  const cars = useRace((s) => s.cars);
  const info = usePlayerInfo();
  const [tip] = useState(() => TIPS[Math.floor(Math.random() * TIPS.length)]!);
  useTicker(200);
  const t = TRACKS[config.track];
  const done = grid.filter((id) => loaded[id]).length;
  const mine = !!loaded[me()];
  const bg =
    t.biome === "canon"
      ? "from-[#c9824a] to-[#6b3a22]"
      : t.biome === "glaciar"
        ? "from-[#bfe3f7] to-[#3a6b8f]"
        : t.biome === "montana"
        ? "from-[#7d8aa0] to-[#2d3140]"
        : "from-[#4f9a43] to-[#1f3d24]";
  return (
    <div
      className={`pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-gradient-to-b ${bg} p-4 text-cream`}
    >
      <div className="w-full max-w-md text-center">
        <p className="text-7xl motion-safe:animate-bounce" aria-hidden>
          {t.emoji}
        </p>
        <h2 className="mt-2 font-display text-3xl font-bold">{t.name}</h2>
        <p className="text-sm text-cream/75">
          {t.desc} · {config.laps} vuelta{config.laps > 1 ? "s" : ""} ·{" "}
          {(t.length / 1000).toFixed(2)} km
        </p>
        {raceEnv && (
          <p className="mt-1 text-xs font-bold text-cream/70">
            Clima: {envLabel(raceEnv)}
          </p>
        )}
        <div className="mx-auto mt-5 h-2.5 w-full overflow-hidden rounded-full bg-black/25">
          <div
            className="h-full rounded-full bg-cream transition-[width] duration-300"
            style={{
              width: `${Math.max(8, (done / Math.max(1, grid.length)) * 100)}%`,
            }}
          />
        </div>
        <p className="mt-2 text-sm font-bold">
          {mine
            ? solo || done === grid.length
              ? "¡Listo! Preparando la salida…"
              : `Esperando a los demás pilotos… (${done}/${grid.length})`
            : "Cargando la pista…"}
        </p>
        {!solo && (
          <ul className="mx-auto mt-3 flex max-w-sm flex-wrap justify-center gap-1.5">
            {grid.map((id) => {
              const p = info(id);
              const car = cars[id];
              return (
                <li
                  key={id}
                  className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${loaded[id] ? "bg-cream text-ink" : "bg-black/25 text-cream/80"}`}
                >
                  <span
                    className="size-2.5 rounded-full"
                    style={{ background: p.color }}
                  />
                  {p.name}{" "}
                  {car && <span aria-hidden>{VEHICLES[car].emoji}</span>}
                  <span>{loaded[id] ? "✓" : "…"}</span>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mx-auto mt-6 max-w-sm rounded-xl bg-black/20 px-3 py-2 text-xs text-cream/85">
          💡 {tip}
        </p>
        <button
          type="button"
          onClick={() => leaveRace()}
          className="mt-4 text-xs font-bold text-cream/60 underline hover:text-cream"
        >
          Cancelar y volver al mundo
        </button>
      </div>
    </div>
  );
}

// ── En carrera ──────────────────────────────────────────────────

/** Al terminar: cámara de dron, con opción de seguir a quien aún corre. */
function DronePanel() {
  const grid = useRace((s) => s.grid);
  const progress = useRace((s) => s.progress);
  const solo = useRace((s) => s.solo);
  const info = usePlayerInfo();
  const [target, setTarget] = useState<string | null>(
    cameraControl.drone.target,
  );
  const mine = me();
  const racing = grid.filter(
    (id) => id !== mine && progress[id] && progress[id]!.finished === null,
  );
  const choices: (string | null)[] = [null, ...racing];
  const cycle = (d: number) => {
    const i = Math.max(0, choices.indexOf(target));
    const next = choices[(i + d + choices.length) % choices.length] ?? null;
    cameraControl.drone.target = next;
    setTarget(next);
  };
  useEffect(() => {
    // Si el que seguía terminó o se fue, vuelve a mi coche.
    if (target && !racing.includes(target)) {
      cameraControl.drone.target = null;
      setTarget(null);
    }
  }, [target, racing]);
  const who = target ? info(target).name : "tu coche";
  return (
    <div className="pointer-events-auto flex flex-col items-center gap-1">
      <p className="rounded-full bg-[#22c38e] px-3 py-1 text-xs font-bold text-white">
        🏁 ¡Terminaste!
        {!solo && racing.length > 0 ? " Esperando a los demás…" : ""}
      </p>
      <div className="flex items-center gap-1.5 rounded-full bg-ink/80 px-2 py-1 text-xs font-bold text-cream">
        <span aria-hidden>🚁</span>
        {choices.length > 1 && (
          <button
            type="button"
            onClick={() => cycle(-1)}
            className="rounded-full bg-white/15 px-2 py-0.5"
            aria-label="Piloto anterior"
          >
            ◀
          </button>
        )}
        <span>Dron: {who}</span>
        {choices.length > 1 && (
          <button
            type="button"
            onClick={() => cycle(1)}
            className="rounded-full bg-white/15 px-2 py-0.5"
            aria-label="Piloto siguiente"
          >
            ▶
          </button>
        )}
      </div>
    </div>
  );
}

/** Pausa: aviso grande en el centro; el anfitrión (o tú en la contrarreloj) reanuda o termina. */
function PauseOverlay() {
  const resumeAt = useRace((s) => s.resumeAt);
  const solo = useRace((s) => s.solo);
  useTicker(100);
  const host = isHost();
  const left =
    resumeAt !== null
      ? Math.max(1, Math.ceil((resumeAt - performance.now()) / 1000))
      : null;
  return (
    <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-ink/35 backdrop-blur-[2px]">
      <div className="rounded-3xl bg-cream/95 px-8 py-6 text-center text-ink shadow-2xl">
        {left !== null ? (
          <>
            <p className="text-sm font-bold text-ink/60">Reanudando…</p>
            <p key={left} className="font-display text-7xl font-bold">
              {left}
            </p>
          </>
        ) : (
          <>
            <p className="font-display text-3xl font-bold">⏸️ Pausa</p>
            <p className="mt-1 text-sm text-ink/60">
              {solo
                ? "El reloj está detenido."
                : host
                  ? "Pausaste la carrera para todos (el reloj está detenido)."
                  : "El anfitrión pausó la carrera. Espera a que la reanude."}
            </p>
            <div className="mt-4 flex justify-center gap-2">
              {host && (
                <button
                  type="button"
                  onClick={togglePause}
                  className="rounded-xl bg-coral px-5 py-2.5 font-bold text-white shadow"
                >
                  ▶ Reanudar
                </button>
              )}
              <button
                type="button"
                onClick={() => leaveRace()}
                className="rounded-xl bg-ink/10 px-4 py-2.5 text-sm font-bold"
              >
                {host && !solo ? "🏁 Terminar para todos" : "🚪 Salir"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Marcador en pantalla durante la carrera. */
function RaceHUD({ compact }: { compact: boolean }) {
  const stage = useRace((s) => s.stage);
  const config = useRace((s) => s.config);
  const lap = useRace((s) => s.lap);
  const next = useRace((s) => s.next);
  const goAt = useRace((s) => s.goAt);
  const raceEnv = useRace((s) => s.env);
  const solo = useRace((s) => s.solo);
  const firstFinishAt = useRace((s) => s.firstFinishAt);
  const paused = useRace((s) => s.paused);
  useRace((s) => s.progress);
  const info = usePlayerInfo();
  useTicker(100);
  const track = TRACKS[config.track];
  const total = lapsFor(config);
  const order = standings();
  const mine = me();
  const pos = order.indexOf(mine) + 1;
  const finished = next >= track.checkpoints.length;
  const best = bestTime(config.track, config.laps);

  if (stage === "countdown") {
    const left = Math.ceil((goAt - performance.now()) / 1000);
    return (
      <div className="pointer-events-none absolute inset-x-0 top-[24%] z-30 flex flex-col items-center gap-2">
        <p className="rounded-2xl bg-ink/80 px-4 py-1.5 text-sm font-bold text-cream">
          {track.emoji} {track.name} · {total} vuelta{total > 1 ? "s" : ""}
        </p>
        {raceEnv && (
          <p className="rounded-xl bg-ink/70 px-3 py-1 text-xs font-bold text-cream">
            Clima: {envLabel(raceEnv)}
          </p>
        )}
        {best && (
          <p className="rounded-xl bg-ink/70 px-3 py-1 text-xs font-bold text-cream">
            ⏱️ Tu récord: {fmtTime(best)}
          </p>
        )}
        <p
          key={left}
          className="font-display text-8xl font-bold text-white drop-shadow-[0_4px_0_rgba(0,0,0,0.35)]"
        >
          {left > RACE_COUNTDOWN - 1 ? "🚦" : left > 0 ? left : "¡YA!"}
        </p>
      </div>
    );
  }
  const graceLeft =
    firstFinishAt !== null && !finished && !solo
      ? Math.max(0, Math.ceil(40 - (performance.now() - firstFinishAt) / 1000))
      : null;
  const canPause = !finished;
  return (
    <div
      className={`pointer-events-none absolute left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-1.5 ${compact ? "top-12" : "top-20"}`}
    >
      <div className="flex items-center gap-3 rounded-2xl bg-ink/80 px-4 py-2 text-cream shadow-lg backdrop-blur">
        {!solo && (
          <div className="text-center">
            <p className="text-[10px] font-bold tracking-wider text-cream/60 uppercase">
              Pos
            </p>
            <p className="font-display text-2xl leading-none font-bold">
              {pos}
              <span className="text-sm text-cream/60">/{order.length}</span>
            </p>
          </div>
        )}
        <div className="text-center">
          <p className="text-[10px] font-bold tracking-wider text-cream/60 uppercase">
            Vuelta
          </p>
          <p className="font-display text-2xl leading-none font-bold">
            {Math.min(lap, total)}
            <span className="text-sm text-cream/60">/{total}</span>
          </p>
        </div>
        <div className="text-center">
          <p className="text-[10px] font-bold tracking-wider text-cream/60 uppercase">
            {finished ? "Tu tiempo" : "Tiempo"}
          </p>
          <p className="font-display text-2xl leading-none font-bold tabular-nums">
            {fmtTime(
              finished
                ? (useRace.getState().progress[mine]?.finished ??
                    raceClock.time)
                : raceClock.time,
            )}
          </p>
        </div>
        {solo && best && (
          <div className="text-center">
            <p className="text-[10px] font-bold tracking-wider text-cream/60 uppercase">
              Récord
            </p>
            <p className="font-display text-2xl leading-none font-bold text-cream/70 tabular-nums">
              {fmtTime(best)}
            </p>
          </div>
        )}
        {canPause && !paused && (
          <button
            type="button"
            onClick={(e) => {
              usePause.getState().show();
              e.currentTarget.blur();
            }}
            className="pointer-events-auto rounded-xl bg-white/15 px-2.5 py-1.5 text-lg leading-none hover:bg-white/25"
            aria-label="Menú de pausa (Esc / Start)"
            title="Menú de pausa (Esc / Start)"
          >
            ⏸️
          </button>
        )}
      </div>
      {!compact && !solo && (
        <ol className="flex flex-col gap-0.5">
          {order.slice(0, 6).map((id, i) => {
            const p = info(id);
            const done = useRace.getState().progress[id]?.finished;
            return (
              <li
                key={id}
                className={`flex items-center gap-2 rounded-full px-2.5 py-0.5 text-xs font-bold ${p.me ? "bg-white text-ink" : "bg-ink/60 text-cream"}`}
              >
                <span className="w-3 text-right">{i + 1}</span>
                <span
                  className="size-2.5 rounded-full"
                  style={{ background: p.color }}
                />
                <span>{p.name}</span>
                {done != null && (
                  <span className="opacity-70">🏁 {fmtTime(done)}</span>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {graceLeft !== null && (
        <p className="rounded-full bg-coral px-3 py-1 text-xs font-bold text-white">
          ⏳ ¡Ya llegó alguien! Quedan {graceLeft} s
        </p>
      )}
      {finished && <DronePanel />}
    </div>
  );
}

// ── Podio ───────────────────────────────────────────────────────

function Results() {
  const results = useRace((s) => s.results);
  const config = useRace((s) => s.config);
  const solo = useRace((s) => s.solo);
  const newBest = useRace((s) => s.newBest);
  const cars = useRace((s) => s.cars);
  useMP((s) => s.hostId);
  useTicker();
  const info = usePlayerInfo();
  const host = isHost();
  const medals = ["🥇", "🥈", "🥉"];
  const t = TRACKS[config.track];
  const best = bestTime(config.track, config.laps);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center p-3 sm:items-end">
      {/* Abajo, para que se siga viendo el dron sobre el coche. */}
      <div className="pointer-events-auto w-full max-w-md rounded-3xl bg-cream/95 p-4 text-center text-ink shadow-2xl backdrop-blur">
        <div className="flex items-center justify-center gap-2">
          <span className="text-3xl" aria-hidden>
            🏆
          </span>
          <div>
            <h2 className="font-display text-xl leading-tight font-bold">
              {solo ? "Contrarreloj" : "Resultados"}
            </h2>
            <p className="text-xs text-ink/60">
              {t.emoji} {t.name} · {config.laps} vuelta
              {config.laps > 1 ? "s" : ""}
            </p>
          </div>
        </div>
        {newBest && (
          <p className="mx-auto mt-2 w-fit animate-bounce rounded-full bg-[#ffd84d] px-3 py-1 text-sm font-bold" style={{ animationIterationCount: 3 }}>
            🎉 ¡Nuevo récord!
          </p>
        )}
        <ol className="mt-2 space-y-1 text-left">
          {results.map((r, i) => {
            const p = info(r.id);
            const car = cars[r.id];
            return (
              <li
                key={r.id}
                className={`flex items-center gap-2 rounded-xl px-3 py-1.5 text-sm font-bold ring-1 ring-ink/10 ${p.me ? "bg-white shadow" : "bg-white/60"}`}
              >
                <span className="w-7 text-lg">
                  {solo ? "⏱️" : (medals[i] ?? `${i + 1}.`)}
                </span>
                <span
                  className="size-3 rounded-full"
                  style={{ background: p.color }}
                />
                <span className="flex-1">
                  {p.name} {p.me && <span className="text-ink/40">(tú)</span>}{" "}
                  {car && <span aria-hidden>{VEHICLES[car].emoji}</span>}
                </span>
                <span className="tabular-nums">
                  {r.time != null ? fmtTime(r.time) : "No terminó"}
                </span>
              </li>
            );
          })}
        </ol>
        {solo && best && !newBest && (
          <p className="mt-1 text-xs text-ink/60">Tu récord: {fmtTime(best)}</p>
        )}
        {host ? (
          <div className="mt-3 grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => leaveRace()}
              className="rounded-xl bg-ink/10 px-2 py-2.5 text-xs font-bold sm:text-sm"
            >
              {solo ? "🏝️ Volver al mundo" : "🏁 Terminar"}
            </button>
            <button
              type="button"
              onClick={restartRace}
              className="rounded-xl bg-white px-2 py-2.5 text-xs font-bold ring-1 ring-ink/10 sm:text-sm"
            >
              🔁 Repetir
            </button>
            <button
              type="button"
              // En sala: todos vuelven a la sala de espera (elegir pista, vehículos y «Listo»).
              onClick={() => (solo ? goVote() : openLobby())}
              className="rounded-xl bg-coral px-2 py-2.5 text-xs font-bold text-white shadow sm:text-sm"
            >
              🗺️ Otra pista
            </button>
          </div>
        ) : (
          <div className="mt-3 flex flex-col gap-2">
            <p className="rounded-xl bg-white/70 px-3 py-2 text-xs text-ink/60">
              👑 El anfitrión decide si repetir o elegir otra pista. Espera aquí
              o sal cuando quieras.
            </p>
            <button
              type="button"
              onClick={() => leaveRace()}
              className="rounded-xl bg-ink/10 px-2 py-2.5 text-sm font-bold"
            >
              🚪 Salir de la carrera
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Votación ────────────────────────────────────────────────────

function VoteScreen() {
  const solo = useRace((s) => s.solo);
  const votes = useRace((s) => s.votes);
  const config = useRace((s) => s.config);
  const ends = useRace((s) => s.phaseEndsAt);
  const info = usePlayerInfo();
  useTicker();
  const mine = votes[me()];
  const voters = (v: Vote) => Object.entries(votes).filter(([, x]) => x === v);
  const dots = (v: Vote) => (
    <span className="mt-1 flex min-h-3 flex-wrap justify-center gap-0.5">
      {voters(v).map(([id]) => (
        <span
          key={id}
          className="size-3 rounded-full ring-2 ring-white"
          style={{ background: info(id).color }}
          title={info(id).name}
        />
      ))}
    </span>
  );
  return (
    <Panel wide>
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 className="font-display text-2xl font-bold">
          🗺️ {solo ? "Elige la siguiente pista" : "Vota la siguiente pista"}
        </h2>
        {!solo && (
          <span className="rounded-full bg-ink px-3 py-1 text-sm font-bold text-cream tabular-nums">
            ⏳ {secsLeft(ends)} s
          </span>
        )}
      </div>
      {!solo && (
        <p className="text-xs text-ink/60">
          Gana la más votada (empate: al azar). Mientras, puedes cambiar de
          vehículo.
        </p>
      )}
      <MyCarPreview />
      <CarPicker />
      <Label>Pista</Label>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {TRACK_IDS.map((id) => (
          <TrackCard
            key={id}
            id={id}
            laps={config.laps}
            selected={mine === id}
            onPick={() => vote(id)}
            footer={!solo && dots(id)}
          />
        ))}
        <button
          type="button"
          onClick={() => vote("random")}
          className={`flex flex-col items-center justify-center rounded-2xl p-2.5 text-center transition ${mine === "random" ? "bg-white shadow ring-2 ring-coral" : "bg-white/70 ring-1 ring-ink/10 hover:bg-white"}`}
        >
          <span className="text-3xl" aria-hidden>
            🎲
          </span>
          <span className="font-display text-sm font-bold">Aleatoria</span>
          <span className="text-[11px] text-ink/60">Que decida la suerte</span>
          {!solo && dots("random")}
        </button>
      </div>
      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={() => leaveRace()}
          className="flex-1 rounded-xl bg-ink/10 px-4 py-2.5 text-sm font-bold"
        >
          🏝️ Volver al mundo
        </button>
      </div>
    </Panel>
  );
}

export default function RaceUI({ compact = false }: { compact?: boolean }) {
  const stage = useRace((s) => s.stage);
  const paused = useRace((s) => s.paused);
  const resumeAt = useRace((s) => s.resumeAt);
  const menuOpen = usePause((s) => s.open);
  if (stage === "lobby") return <Lobby />;
  if (stage === "loading") return <LoadingScreen />;
  if (stage === "countdown") return <RaceHUD compact={compact} />;
  // (La pausa va fuera del marcador: éste tiene transform y un "fixed" dentro no cubriría la pantalla.)
  if (stage === "running")
    return (
      <>
        <RaceHUD compact={compact} />
        {paused && (!menuOpen || resumeAt !== null) && <PauseOverlay />}
      </>
    );
  if (stage === "results") return <Results />;
  if (stage === "vote") return <VoteScreen />;
  return null;
}
