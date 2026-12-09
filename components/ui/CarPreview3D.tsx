"use client";

import { useEffect, useMemo } from "react";
import { Canvas } from "@react-three/fiber";
import { ContactShadows, OrbitControls } from "@react-three/drei";
import { CarBody, WHEEL_Z, Wheel, applyCarColors, buildCarMaterials, type DentRefs, type GlassRefs, type PartRefs } from "@/components/world/car/CarModel";
import type { CarConfig, VehicleType } from "@/lib/garage";

/**
 * Vista 3D del vehículo (el mismo modelo del juego, con pintura, rines y accesorios) que gira sola
 * y se puede rotar arrastrando. Usa su propio lienzo pequeño: solo existe mientras el menú está abierto.
 */

const WHEELS: [number, number, number][] = [
  [-0.96, -0.14, WHEEL_Z.front],
  [0.96, -0.14, WHEEL_Z.front],
  [-0.96, -0.14, WHEEL_Z.rear],
  [0.96, -0.14, WHEEL_Z.rear],
];

function Model({ car, color, type }: { car: CarConfig; color: string; type: VehicleType }) {
  const cfg = useMemo(() => ({ ...car, type }), [car, type]);
  const m = useMemo(() => {
    const mats = buildCarMaterials(color, false);
    applyCarColors(mats, cfg);
    // Faros encendidos suaves: se lee mejor el frente.
    mats.headlight.emissiveIntensity = 1.2;
    mats.taillight.emissiveIntensity = 0.8;
    return mats;
  }, [color, cfg]);
  useEffect(
    () => () => {
      for (const v of Object.values(m)) if (v && typeof v === "object" && "dispose" in v) (v as { dispose: () => void }).dispose();
    },
    [m],
  );
  const refs = useMemo(() => ({ parts: {} as PartRefs, dents: [] as DentRefs, glass: { front: [], rear: [], left: [], right: [] } as GlassRefs }), []);
  return (
    <group position={[0, 0.62, 0]}>
      <CarBody key={type} m={m} parts={refs.parts} dents={refs.dents} glass={refs.glass} mirror={false} cfg={cfg} />
      {WHEELS.map((w, i) => (
        <group key={i} position={w}>
          <Wheel m={m} rim={cfg.rim} />
        </group>
      ))}
    </group>
  );
}

export default function CarPreview3D({ car, color, type, className = "" }: { car: CarConfig; color: string; type: VehicleType; className?: string }) {
  return (
    <div className={`relative cursor-grab touch-none overflow-hidden rounded-xl bg-gradient-to-b from-[#dff0ff] to-[#fff6e8] active:cursor-grabbing ${className}`}>
      <Canvas dpr={[1, 1.75]} camera={{ position: [6.4, 3, 6.4], fov: 32 }} gl={{ antialias: true, powerPreference: "low-power" }}>
        <ambientLight intensity={0.9} />
        <hemisphereLight args={["#ffffff", "#c9b89a", 0.9]} />
        <directionalLight position={[4, 7, 3]} intensity={2.2} />
        <directionalLight position={[-5, 3, -4]} intensity={0.7} />
        <Model car={car} color={color} type={type} />
        <ContactShadows position={[0, 0.01, 0]} opacity={0.45} scale={9} blur={2.4} far={3} />
        <OrbitControls target={[0, 0.95, 0]} enablePan={false} enableZoom={false} autoRotate autoRotateSpeed={2.2} minPolarAngle={0.6} maxPolarAngle={1.45} />
      </Canvas>
      <span className="pointer-events-none absolute right-2 bottom-1.5 text-[10px] font-bold text-ink/40">↻ Arrastra para girar</span>
    </div>
  );
}
