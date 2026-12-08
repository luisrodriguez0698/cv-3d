import type { CarConfig, VehicleType } from "@/lib/garage";

/**
 * Miniatura de perfil (SVG, sin 3D) de un vehículo con su pintura, color secundario, rines,
 * sticker, número y accesorios. Sirve para ver de un vistazo cómo viene cada piloto.
 */

type Props = {
  car: CarConfig;
  color: string;
  type?: VehicleType;
  className?: string;
  title?: string;
};

/** Oscurece un color #rrggbb (sombras y camuflaje). */
function shade(c: string, k: number) {
  const n = parseInt(c.replace("#", ""), 16);
  if (Number.isNaN(n)) return c;
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/** Siluetas (mirando a la derecha): carrocería, cabina/cristales y lo que va en el techo. */
const SHAPES: Record<
  VehicleType,
  {
    body: string;
    glass: string[];
    roof: string;
    wheels: [number, number];
    door: [number, number];
    snorkel: number;
  }
> = {
  clasica: {
    body: "M10 44 L10 30 L22 29 L30 16 L78 16 L80 29 L106 31 L110 36 L110 44 Z",
    glass: ["M33 19 L52 19 L52 29 L27 29 Z", "M56 19 L76 19 L77 29 L56 29 Z"],
    roof: "M30 13 L78 13 L78 16 L30 16 Z",
    wheels: [30, 90],
    door: [44, 36],
    snorkel: 82,
  },
  pickup: {
    body: "M8 44 L8 30 L54 30 L56 17 L84 17 L94 30 L108 32 L112 37 L112 44 Z",
    glass: ["M60 20 L80 20 L88 30 L60 30 Z"],
    roof: "M56 14 L84 14 L84 17 L56 17 Z",
    wheels: [28, 92],
    door: [70, 37],
    snorkel: 92,
  },
  overland: {
    body: "M10 44 L10 27 L18 26 L20 14 L82 14 L86 28 L106 30 L110 35 L110 44 Z",
    glass: [
      "M24 17 L44 17 L44 28 L22 28 Z",
      "M48 17 L66 17 L66 28 L48 28 Z",
      "M70 17 L80 17 L83 28 L70 28 Z",
    ],
    roof: "M18 6 L80 6 L82 14 L20 14 Z",
    wheels: [30, 90],
    door: [57, 36],
    snorkel: 88,
  },
  buggy: {
    body: "M14 42 L16 33 L40 31 L48 33 L98 33 L110 37 L110 42 Z",
    glass: [],
    roof: "M30 14 L80 14 L80 16 L30 16 Z",
    wheels: [28, 94],
    door: [64, 38],
    snorkel: 0,
  },
};

export default function CarThumb({
  car,
  color,
  type,
  className = "",
  title,
}: Props) {
  const t = type ?? car.type;
  const s = SHAPES[t];
  const accent = car.accent;
  const dark = "#1f1d22";
  const clip = `cb-${t}-${color.replace("#", "")}-${accent.replace("#", "")}-${car.sticker}`;
  const wheel = (cx: number) => (
    <g key={cx}>
      <circle cx={cx} cy={46} r={11} fill={dark} />
      <circle
        cx={cx}
        cy={46}
        r={5.5}
        fill={car.rim === "cromo" ? "#e6e9ee" : car.rimColor}
      />
      {car.rim === "radios" && (
        <path
          d={`M${cx - 5} 46 H${cx + 5} M${cx} 41 V51`}
          stroke={dark}
          strokeWidth={1.4}
        />
      )}
      {car.rim === "beadlock" && (
        <circle
          cx={cx}
          cy={46}
          r={5.5}
          fill="none"
          stroke={dark}
          strokeWidth={1.2}
          strokeDasharray="1.6 1.6"
        />
      )}
      <circle cx={cx} cy={46} r={1.6} fill={dark} />
    </g>
  );
  return (
    <svg
      viewBox="0 0 120 60"
      className={className}
      role="img"
      aria-label={title ?? "Vehículo"}
    >
      {title && <title>{title}</title>}
      <defs>
        <clipPath id={clip}>
          <path d={s.body} />
        </clipPath>
      </defs>
      <ellipse cx={60} cy={57} rx={50} ry={2.5} fill="rgba(0,0,0,0.12)" />
      {/* Jaula del buggy */}
      {t === "buggy" && (
        <path
          d="M22 33 L32 15 L80 15 L96 33 M56 15 L58 33"
          fill="none"
          stroke={dark}
          strokeWidth={3}
          strokeLinejoin="round"
        />
      )}
      {/* Techo / tienda / portaequipajes (color secundario) */}
      <path
        d={s.roof}
        fill={accent}
        stroke={shade(accent, 0.7)}
        strokeWidth={0.8}
      />
      {car.rack && t !== "overland" && (
        <path
          d={`M${t === "pickup" ? 58 : 32} 10 H${t === "pickup" ? 82 : 76}`}
          stroke={dark}
          strokeWidth={2}
        />
      )}
      {car.lightbar && (
        <rect
          x={t === "pickup" ? 66 : t === "buggy" ? 60 : 62}
          y={t === "overland" ? 3 : 9}
          width={14}
          height={3}
          rx={1}
          fill="#fff4c2"
          stroke={dark}
          strokeWidth={0.8}
        />
      )}
      {/* Carrocería */}
      <path
        d={s.body}
        fill={color}
        stroke={shade(color, 0.6)}
        strokeWidth={1}
        strokeLinejoin="round"
      />
      <g clipPath={`url(#${clip})`}>
        <rect x={0} y={40} width={120} height={6} fill={shade(color, 0.75)} />
        {car.sticker === "franjas" && (
          <>
            <rect x={0} y={33} width={120} height={2.4} fill={accent} />
            <rect x={0} y={36.5} width={120} height={1.4} fill={accent} />
          </>
        )}
        {car.sticker === "llamas" && (
          <path
            d="M112 30 L80 30 Q86 33 74 35 Q84 36 70 39 Q82 40 66 43 L112 43 Z"
            fill="#ffb020"
            stroke="#e8573f"
            strokeWidth={1.2}
          />
        )}
        {car.sticker === "rally" && (
          <path
            d="M0 31 L120 31 L120 34 L0 34 Z M0 37 L120 37 L120 38.5 L0 38.5 Z"
            fill={accent}
            opacity={0.9}
          />
        )}
        {car.sticker === "camuflaje" && (
          <g fill={shade(color, 0.6)}>
            <ellipse cx={24} cy={34} rx={9} ry={4} />
            <ellipse cx={58} cy={38} rx={11} ry={3.5} />
            <ellipse cx={92} cy={35} rx={8} ry={4} />
            <ellipse cx={40} cy={22} rx={8} ry={3} />
          </g>
        )}
      </g>
      {s.glass.map((g) => (
        <path
          key={g}
          d={g}
          fill="#bfe3f5"
          stroke={shade(color, 0.6)}
          strokeWidth={0.8}
        />
      ))}
      {car.snorkel && s.snorkel > 0 && (
        <path
          d={`M${s.snorkel} 31 V${t === "pickup" ? 15 : 13}`}
          stroke={dark}
          strokeWidth={2.4}
          strokeLinecap="round"
        />
      )}
      {/* Faro y calavera */}
      <rect x={106} y={33} width={4} height={3} rx={1} fill="#fff4c2" />
      <rect
        x={t === "pickup" ? 8 : 10}
        y={32}
        width={2.5}
        height={4}
        fill="#ff2236"
      />
      {car.number > 0 && (
        <g>
          <circle
            cx={s.door[0]}
            cy={s.door[1]}
            r={5.2}
            fill="#fff"
            stroke={dark}
            strokeWidth={0.8}
          />
          <text
            x={s.door[0]}
            y={s.door[1] + 2.6}
            textAnchor="middle"
            fontSize={car.number > 9 ? 6.4 : 7.5}
            fontWeight={800}
            fill={dark}
            fontFamily="system-ui, sans-serif"
          >
            {car.number}
          </text>
        </g>
      )}
      {s.wheels.map(wheel)}
    </svg>
  );
}
