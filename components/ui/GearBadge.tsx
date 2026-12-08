"use client";

/** Marcha actual: "1"…"5" en estándar, "D1"…"D5" en automática, "R" y "P". */
export default function GearBadge({ gear, dark = false }: { gear: string; dark?: boolean }) {
  const auto = gear.startsWith("D");
  const n = auto ? gear.slice(1) : gear;
  const tone = gear === "R" ? "bg-[#ff4a4a] text-white" : gear === "P" ? (dark ? "bg-white/20 text-cream" : "bg-ink/10 text-ink/60") : dark ? "bg-cream text-ink" : "bg-ink text-cream";
  return (
    <span className={`flex min-w-11 flex-col items-center rounded-xl px-2 py-0.5 leading-none ${tone}`} aria-label={`Marcha ${gear}`}>
      <span className="text-[9px] font-bold tracking-wider opacity-70">{auto ? "AUTO" : gear === "R" ? "REV" : gear === "P" ? "OFF" : "MARCHA"}</span>
      <span className="font-display text-2xl font-bold tabular-nums">{n}</span>
    </span>
  );
}
