/**
 * Sonido del juego sintetizado con Web Audio (sin archivos).
 *
 * Motor de 4x4 clásica (tipo jeep, 6 cilindros en línea de carrera larga):
 *  - tono grave y ronco + sub-armónico del cigüeñal (el "gruñido"),
 *  - escape que "chuggea": ruido grave cortado al ritmo de cada explosión,
 *  - ralentí irregular (se nota cada golpe del motor) y RPM bajas, sin turbo,
 *  - silbido de la caja de transferencia y rumor de llantas de tacos según la velocidad,
 *  - arranque (burro de arranque + acelerón) y apagado (las RPM caen).
 * Además: derrape, claxon, golpes, explosiones y "ding" de skills.
 * El navegador solo permite audio tras una interacción: se arranca en la primera tecla o toque.
 */

const MUTE_KEY = "cv3d:muted";
const MASTER = 0.9;

interface EngineNodes {
  main: OscillatorNode;
  sub: OscillatorNode;
  subGain: GainNode;
  mainFilter: BiquadFilterNode;
  exhaustFilter: BiquadFilterNode;
  exhaustGain: GainNode;
  pulse: OscillatorNode;
  lopeDepth: GainNode;
  whine: OscillatorNode;
  whineGain: GainNode;
  rumbleFilter: BiquadFilterNode;
  rumbleGain: GainNode;
  bus: GainNode;
}

/** Curva de saturación suave (tanh). */
function softClip(amount: number) {
  const n = 1024;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * amount) / Math.tanh(amount);
  }
  return curve;
}

/** Motor y claxon de un coche ajeno, con posición en el mundo (se oye de su lado y baja con la distancia). */
export interface RemoteCarSound {
  /** El contexto con el que se creó sigue vivo (si no, hay que crear otro). */
  alive: () => boolean;
  update: (o: { x: number; y: number; z: number; speed: number; rpm: number; horn: boolean; running: boolean }) => void;
  dispose: () => void;
}

class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private engine: EngineNodes | null = null;
  private screech: GainNode | null = null;
  private horn: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private roofGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private outside: GainNode | null = null;
  /** Volúmenes por tipo (ajustes): motor propio, efectos (fuera / dentro), ambiente (fuera / dentro), otros jugadores. */
  private engineVol: GainNode | null = null;
  private fxOut: GainNode | null = null;
  private fxIn: GainNode | null = null;
  private ambOut: GainNode | null = null;
  private ambIn: GainNode | null = null;
  private remoteVol: GainNode | null = null;
  private volumes = { master: 1, engine: 1, effects: 1, ambient: 1, players: 1 };
  private cabinBass: BiquadFilterNode | null = null;
  private cabinLp: BiquadFilterNode | null = null;
  private cabinVol: GainNode | null = null;
  /** Cuánto se aísla el exterior (0 = vista de fuera, 1 = cabina cerrada). */
  private cabin = -1;
  private noise: AudioBuffer | null = null;
  private analyser: AnalyserNode | null = null;
  private onVis: (() => void) | null = null;
  private lastImpact = 0;
  private listeners = new Set<() => void>();

  // Estado del motor (en segundos del AudioContext).
  private startUntil = 0;
  private blipUntil = 0;
  /** Revoluciones normalizadas (0 = apagado, ≈0.16 ralentí, 1 = corte). Las lee el tablero. */
  rpm = 0;
  private prevThrottle = 0;
  muted = false;

  constructor() {
    if (typeof window !== "undefined") {
      try {
        this.muted = localStorage.getItem(MUTE_KEY) === "1";
      } catch {
        /* sin localStorage */
      }
    }
  }

  get started() {
    return this.ctx !== null;
  }

  /** Crea el contexto y los sonidos continuos. Llamar desde un gesto del usuario. */
  start() {
    if (this.ctx && this.ctx.state === "closed") this.stop();
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : MASTER * this.volumes.master;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    comp.connect(this.analyser);

    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    // Todo lo que suena fuera del coche pasa por aquí: dentro de la cabina se apaga (paso bajo),
    // gana graves (la carrocería retumba) y baja de volumen. Lo de dentro (intermitentes, limpiaparabrisas,
    // golpes, cristales) va directo al master.
    this.outside = ctx.createGain();
    this.cabinBass = ctx.createBiquadFilter();
    this.cabinBass.type = "lowshelf";
    this.cabinBass.frequency.value = 160;
    this.cabinBass.gain.value = 0;
    this.cabinLp = ctx.createBiquadFilter();
    this.cabinLp.type = "lowpass";
    this.cabinLp.frequency.value = 18000;
    this.cabinLp.Q.value = 0.5;
    this.cabinVol = ctx.createGain();
    this.outside.connect(this.cabinBass).connect(this.cabinLp).connect(this.cabinVol).connect(this.master);
    this.cabin = -1;

    const bus = (to: AudioNode, v: number) => {
      const g = ctx.createGain();
      g.gain.value = v;
      g.connect(to);
      return g;
    };
    this.engineVol = bus(this.outside, this.volumes.engine);
    this.fxOut = bus(this.outside, this.volumes.effects);
    this.fxIn = bus(this.master, this.volumes.effects);
    this.ambOut = bus(this.outside, this.volumes.ambient);
    this.ambIn = bus(this.master, this.volumes.ambient);
    this.remoteVol = bus(this.outside, this.volumes.players);

    this.buildEngine(ctx, this.engineVol);

    // Derrape: ruido en banda alta.
    const scr = ctx.createBufferSource();
    scr.buffer = this.noise;
    scr.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 2400;
    band.Q.value = 7;
    this.screech = ctx.createGain();
    this.screech.gain.value = 0;
    scr.connect(band).connect(this.screech).connect(this.fxOut);
    scr.start();

    // Claxon: dos cuadradas (acorde típico de bocina).
    this.horn = ctx.createGain();
    this.horn.gain.value = 0;
    const hornFilter = ctx.createBiquadFilter();
    hornFilter.type = "lowpass";
    hornFilter.frequency.value = 2400;
    // Bocina de 4x4 clásica: dos tonos más graves.
    for (const f of [330, 415]) {
      const o = ctx.createOscillator();
      o.type = "square";
      o.frequency.value = f;
      o.connect(hornFilter);
      o.start();
    }
    hornFilter.connect(this.horn).connect(this.fxOut);

    // Lluvia: ruido filtrado (siseo) + capa grave (gotas sobre el coche).
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = this.noise;
    rainSrc.loop = true;
    const rainHp = ctx.createBiquadFilter();
    rainHp.type = "highpass";
    rainHp.frequency.value = 700;
    const rainLp = ctx.createBiquadFilter();
    rainLp.type = "lowpass";
    rainLp.frequency.value = 7000;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    rainSrc.connect(rainHp).connect(rainLp).connect(this.rainGain).connect(this.ambOut);
    rainSrc.start();

    // Lluvia sobre el techo (solo desde la cabina): tamborileo grave y hueco.
    const roofSrc = ctx.createBufferSource();
    roofSrc.buffer = this.noise;
    roofSrc.loop = true;
    roofSrc.playbackRate.value = 0.6;
    const roofBp = ctx.createBiquadFilter();
    roofBp.type = "bandpass";
    roofBp.frequency.value = 520;
    roofBp.Q.value = 0.9;
    this.roofGain = ctx.createGain();
    this.roofGain.gain.value = 0;
    roofSrc.connect(roofBp).connect(this.roofGain).connect(this.ambIn);
    roofSrc.start();

    // Viento: silba fuera y, dentro, queda como un rumor sordo contra la carrocería.
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = this.noise;
    windSrc.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = "bandpass";
    this.windFilter.Q.value = 0.6;
    this.windFilter.frequency.value = 400;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    windSrc.connect(this.windFilter).connect(this.windGain).connect(this.ambOut);
    windSrc.start();

    this.onVis = () => {
      if (document.hidden) void ctx.suspend();
      else void ctx.resume();
    };
    document.addEventListener("visibilitychange", this.onVis);
  }

  private buildEngine(ctx: AudioContext, out: GainNode) {
    const bus = ctx.createGain();
    bus.gain.value = 0;
    bus.connect(out);

    // Tono principal: armónicos bajos fuertes y agudos que caen rápido → ronco y grave, nada "deportivo".
    const harmonics = [0, 1, 0.85, 0.6, 0.5, 0.32, 0.26, 0.16, 0.12, 0.08, 0.06, 0.04];
    const wave = ctx.createPeriodicWave(new Float32Array(harmonics.length), Float32Array.from(harmonics));
    const main = ctx.createOscillator();
    main.setPeriodicWave(wave);
    const shaper = ctx.createWaveShaper();
    shaper.curve = softClip(3);
    const mainFilter = ctx.createBiquadFilter();
    mainFilter.type = "lowpass";
    mainFilter.Q.value = 2.2;
    const mainGain = ctx.createGain();
    mainGain.gain.value = 0.42;
    // Ralentí irregular: un LFO lento hace "latir" el volumen (más notorio a bajas RPM).
    const lope = ctx.createOscillator();
    lope.type = "triangle";
    lope.frequency.value = 2.3;
    const lopeDepth = ctx.createGain();
    lopeDepth.gain.value = 0.15;
    lope.connect(lopeDepth).connect(mainGain.gain);
    main.connect(shaper).connect(mainFilter).connect(mainGain).connect(bus);

    // Sub-armónico (media frecuencia): el "gruñido" de un motor grande de carrera larga.
    const sub = ctx.createOscillator();
    sub.type = "triangle";
    const subGain = ctx.createGain();
    subGain.gain.value = 0.3;
    sub.connect(subGain).connect(bus);

    // Escape: ruido grave cortado casi por completo entre explosiones → "chug-chug".
    const exhaust = ctx.createBufferSource();
    exhaust.buffer = this.noise;
    exhaust.loop = true;
    const exhaustFilter = ctx.createBiquadFilter();
    exhaustFilter.type = "bandpass";
    exhaustFilter.Q.value = 1.8;
    const pulseAmp = ctx.createGain();
    pulseAmp.gain.value = 0;
    const pulse = ctx.createOscillator();
    pulse.type = "square";
    const pulseDepth = ctx.createGain();
    pulseDepth.gain.value = 0.48;
    const pulseOffset = ctx.createConstantSource();
    pulseOffset.offset.value = 0.52;
    pulse.connect(pulseDepth).connect(pulseAmp.gain);
    pulseOffset.connect(pulseAmp.gain);
    const exhaustGain = ctx.createGain();
    exhaustGain.gain.value = 0;
    exhaust.connect(exhaustFilter).connect(pulseAmp).connect(exhaustGain).connect(bus);

    // Caja de transferencia 4x4: silbido suave que sube con la velocidad (no con las RPM).
    const whine = ctx.createOscillator();
    whine.type = "sine";
    const whineGain = ctx.createGain();
    whineGain.gain.value = 0;
    whine.connect(whineGain).connect(out);

    // Rumor de llantas de tacos sobre el terreno.
    const rumble = ctx.createBufferSource();
    rumble.buffer = this.noise;
    rumble.loop = true;
    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = "lowpass";
    rumbleFilter.frequency.value = 220;
    rumbleFilter.Q.value = 0.8;
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0;
    rumble.connect(rumbleFilter).connect(rumbleGain).connect(out);

    main.start();
    sub.start();
    lope.start();
    exhaust.start();
    pulse.start();
    pulseOffset.start();
    whine.start();
    rumble.start();
    this.engine = { main, sub, subGain, mainFilter, exhaustFilter, exhaustGain, pulse, lopeDepth, whine, whineGain, rumbleFilter, rumbleGain, bus };
  }

  stop() {
    if (!this.ctx) return;
    if (this.onVis) document.removeEventListener("visibilitychange", this.onVis);
    this.onVis = null;
    this.ctx.close().catch(() => undefined);
    this.ctx = null;
    this.engine = null;
    this.screech = null;
    this.horn = null;
    this.rainGain = null;
    this.roofGain = null;
    this.windGain = null;
    this.windFilter = null;
    this.outside = null;
    this.engineVol = this.fxOut = this.fxIn = this.ambOut = this.ambIn = this.remoteVol = null;
    this.cabinBass = null;
    this.cabinLp = null;
    this.cabinVol = null;
    this.cabin = -1;
    this.master = null;
    this.analyser = null;
    // Los tiempos guardados pertenecen al reloj del contexto cerrado: el siguiente empieza en 0.
    // (Antes no se reiniciaban y, al volver a /drive, el motor esperaba minutos "arrancando" en silencio.)
    this.rpm = 0;
    this.startUntil = 0;
    this.blipUntil = 0;
    this.prevThrottle = 0;
    this.lastImpact = 0;
  }

  /** Volúmenes de los ajustes (0..1 cada uno). */
  setVolumes(v: { master: number; engine: number; effects: number; ambient: number; players: number }) {
    this.volumes = { ...v };
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const to = (g: GainNode | null, x: number) => g?.gain.setTargetAtTime(x, t, 0.05);
    to(this.master, this.muted ? 0 : MASTER * v.master);
    to(this.engineVol, v.engine);
    to(this.fxOut, v.effects);
    to(this.fxIn, v.effects);
    to(this.ambOut, v.ambient);
    to(this.ambIn, v.ambient);
    to(this.remoteVol, v.players);
  }

  /** Oído de los sonidos con posición: la cámara. */
  setListener(x: number, y: number, z: number, fx: number, fy: number, fz: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const L = ctx.listener;
    const t = ctx.currentTime;
    if (L.positionX) {
      L.positionX.setTargetAtTime(x, t, 0.03);
      L.positionY.setTargetAtTime(y, t, 0.03);
      L.positionZ.setTargetAtTime(z, t, 0.03);
      L.forwardX.setTargetAtTime(fx, t, 0.03);
      L.forwardY.setTargetAtTime(fy, t, 0.03);
      L.forwardZ.setTargetAtTime(fz, t, 0.03);
      L.upX.value = 0;
      L.upY.value = 1;
      L.upZ.value = 0;
    } else {
      L.setPosition(x, y, z);
      L.setOrientation(fx, fy, fz, 0, 1, 0);
    }
  }

  /** Sintetizador ligero para el coche de otro jugador (motor grave + claxon). */
  remoteCar(): RemoteCarSound | null {
    const ctx = this.ctx;
    const out = this.remoteVol;
    if (!ctx || !out) return null;
    const panner = ctx.createPanner();
    panner.panningModel = "equalpower";
    panner.distanceModel = "inverse";
    panner.refDistance = 6;
    panner.rolloffFactor = 1.3;
    panner.maxDistance = 300;
    panner.connect(out);

    const engine = ctx.createGain();
    engine.gain.value = 0;
    const harmonics = [0, 1, 0.85, 0.6, 0.5, 0.32, 0.26, 0.16, 0.12, 0.08];
    const main = ctx.createOscillator();
    main.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(harmonics.length), Float32Array.from(harmonics)));
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 1.6;
    const sub = ctx.createOscillator();
    sub.type = "triangle";
    const subGain = ctx.createGain();
    subGain.gain.value = 0.35;
    main.connect(lp).connect(engine);
    sub.connect(subGain).connect(engine);
    engine.connect(panner);

    const horn = ctx.createGain();
    horn.gain.value = 0;
    const hornLp = ctx.createBiquadFilter();
    hornLp.type = "lowpass";
    hornLp.frequency.value = 2400;
    const hornOsc = [330, 415].map((f) => {
      const o = ctx.createOscillator();
      o.type = "square";
      o.frequency.value = f;
      o.connect(hornLp);
      return o;
    });
    hornLp.connect(horn).connect(panner);
    const oscs = [main, sub, ...hornOsc];
    for (const o of oscs) o.start();

    let rpm = 0;
    return {
      alive: () => this.ctx === ctx,
      update: (o) => {
        const t = ctx.currentTime;
        panner.positionX.setTargetAtTime(o.x, t, 0.05);
        panner.positionY.setTargetAtTime(o.y + 0.8, t, 0.05);
        panner.positionZ.setTargetAtTime(o.z, t, 0.05);
        // Sin rpm del otro lado: se estima con la velocidad y marchas cortas.
        let target = o.rpm;
        if (target <= 0) {
          const v = Math.abs(o.speed);
          const gears = [0, 5, 10, 16, 23, 32];
          let g = 0;
          while (g < gears.length - 2 && v > gears[g + 1]!) g++;
          target = 0.16 + Math.min(1, (v - gears[g]!) / (gears[g + 1]! - gears[g]!)) * 0.7;
        }
        if (!o.running) target = 0;
        rpm += (target - rpm) * (target > rpm ? 0.2 : 0.06);
        const f = 28 + rpm * 95;
        main.frequency.setTargetAtTime(f, t, 0.05);
        sub.frequency.setTargetAtTime(f / 2, t, 0.05);
        lp.frequency.setTargetAtTime(260 + rpm * 1100, t, 0.05);
        engine.gain.setTargetAtTime(o.running ? 0.22 + rpm * 0.25 : 0, t, 0.08);
        horn.gain.setTargetAtTime(o.horn ? 0.11 : 0, t, 0.015);
      },
      dispose: () => {
        for (const o of oscs) {
          try {
            o.stop();
          } catch {
            /* ya parado */
          }
        }
        panner.disconnect();
      },
    };
  }

  /** Suspende o reanuda todo el audio (p. ej. mientras se ve una demo). */
  setPaused(paused: boolean) {
    if (!this.ctx || this.ctx.state === "closed") return;
    if (paused) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  setMuted(m: boolean) {
    this.muted = m;
    try {
      localStorage.setItem(MUTE_KEY, m ? "1" : "0");
    } catch {
      /* ignorar */
    }
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(m ? 0 : MASTER * this.volumes.master, this.ctx.currentTime, 0.05);
    this.listeners.forEach((l) => l());
  }

  subscribe(l: () => void) {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  }

  /** Estado y nivel RMS de salida (0..1), para depurar con ?debug. */
  debugInfo() {
    if (!this.ctx || !this.analyser) return { state: "sin iniciar", rms: 0, muted: this.muted };
    const buf = new Float32Array(this.analyser.fftSize);
    this.analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += v * v;
    return { state: this.ctx.state, rms: Math.sqrt(sum / buf.length), muted: this.muted };
  }

  /** Sonido de arranque (burro de arranque ~0.9 s y acelerón). */
  crank() {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const now = ctx.currentTime;
    this.startUntil = now + 0.9;
    this.blipUntil = now + 1.35;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = 95;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 700;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    // "rrr-rrr-rrr": el volumen late a 9 Hz.
    const chug = ctx.createOscillator();
    chug.type = "square";
    chug.frequency.value = 9;
    const chugDepth = ctx.createGain();
    chugDepth.gain.value = 0.12;
    chug.connect(chugDepth).connect(gain.gain);
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.setValueAtTime(0.15, now + 0.85);
    gain.gain.linearRampToValueAtTime(0, now + 0.95);
    osc.connect(filter).connect(gain).connect(this.fxIn!);
    osc.start(now);
    chug.start(now);
    osc.stop(now + 1);
    chug.stop(now + 1);
  }

  /** Petardeos del escape (al soltar el acelerador revolucionado). */
  private backfire(count: number) {
    const ctx = this.ctx;
    if (!ctx || !this.outside || !this.noise) return;
    const now = ctx.currentTime;
    for (let i = 0; i < count; i++) {
      const t0 = now + 0.05 + Math.random() * 0.5;
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 900 + Math.random() * 900;
      bp.Q.value = 1;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.5 + Math.random() * 0.4, t0 + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.06);
      src.connect(bp).connect(g).connect(this.fxOut!);
      src.start(t0);
      src.stop(t0 + 0.08);
    }
  }

  /** Actualización continua (una vez por frame). */
  update(s: { speed: number; throttle: number; drifting: boolean; grounded: boolean; destroyed: boolean; horn: boolean; paused: boolean; engineOn: boolean; rain?: number; offRoad?: boolean; rpm?: number; lug?: boolean; cabin?: number }) {
    const ctx = this.ctx;
    const e = this.engine;
    if (!ctx || !e || !this.screech || !this.horn) return;
    const t = ctx.currentTime;
    const v = Math.abs(s.speed);
    const running = s.engineOn && !s.destroyed && t >= this.startUntil;
    const load = running ? Math.max(0, s.throttle) : 0;

    // RPM objetivo con cambios de marcha simulados (relaciones cortas de 4x4).
    const gears = [0, 5, 10, 16, 23, 32];
    let g = 0;
    while (g < gears.length - 2 && v > gears[g + 1]!) g++;
    const inGear = Math.min(1, (v - gears[g]!) / (gears[g + 1]! - gears[g]!));
    let target = 0.16 + inGear * 0.7 + load * 0.1;
    if (!s.grounded) target += load * 0.3;
    // Con la caja del coche: rpm reales del motor (cambios, reductora, corte de inyección).
    if (s.rpm !== undefined) target = Math.max(0.16, s.rpm * 0.94 + load * 0.06);
    if (t < this.blipUntil) target = Math.max(target, 0.55); // acelerón al arrancar
    if (!running) target = 0;
    // Suben rápido y bajan despacio (inercia del motor): al apagarlo "se muere".
    this.rpm += (target - this.rpm) * (target > this.rpm ? 0.25 : 0.06);

    // Algún petardeo suelto al soltar el acelerador revolucionado (motor viejo).
    if (running && this.prevThrottle > 0.6 && load < 0.1 && this.rpm > 0.6 && Math.random() < 0.45) this.backfire(1 + Math.floor(Math.random() * 2));
    this.prevThrottle = load;

    const rpm = this.rpm;
    // Frecuencia de explosiones: grave (≈28 Hz al ralentí, ≈120 Hz a tope).
    const fire = 28 + rpm * 92;
    e.main.frequency.setTargetAtTime(Math.max(18, fire), t, 0.04);
    e.sub.frequency.setTargetAtTime(Math.max(9, fire / 2), t, 0.04);
    e.subGain.gain.setTargetAtTime(0.22 + load * 0.18, t, 0.08);
    e.mainFilter.frequency.setTargetAtTime(320 + rpm * 1500 + load * 700, t, 0.05);
    e.pulse.frequency.setTargetAtTime(Math.max(4, fire / 2), t, 0.04);
    // Petardeo del ralentí; con el motor ahogado (marcha larga a poca velocidad) tironea mucho más.
    e.lopeDepth.gain.setTargetAtTime(running ? 0.16 * Math.max(0, 1 - rpm * 2.2) + (s.lug ? 0.32 : 0) : 0, t, 0.2);
    e.exhaustFilter.frequency.setTargetAtTime(110 + rpm * 420 + load * 120, t, 0.05);
    e.exhaustGain.gain.setTargetAtTime(0.5 + load * 0.6, t, 0.06);
    // Transferencia y llantas: dependen de la velocidad real del coche.
    const rolling = s.grounded && !s.paused ? Math.min(1, v / 18) : 0;
    e.whine.frequency.setTargetAtTime(180 + v * 22, t, 0.1);
    e.whineGain.gain.setTargetAtTime(rolling * 0.018, t, 0.15);
    e.rumbleFilter.frequency.setTargetAtTime(140 + v * 9, t, 0.1);
    e.rumbleGain.gain.setTargetAtTime(rolling * (s.offRoad ? 0.32 : 0.12), t, 0.12);

    const busVol = rpm < 0.03 ? 0 : s.paused ? 0.1 : 0.22 + load * 0.12 + rpm * 0.08;
    e.bus.gain.setTargetAtTime(busVol, t, rpm < 0.05 ? 0.25 : 0.08);

    const scr = s.drifting && !s.paused ? Math.min(0.3, 0.1 + v * 0.01) : 0;
    this.screech.gain.setTargetAtTime(scr, t, 0.06);
    this.horn.gain.setTargetAtTime(s.horn && !s.destroyed ? 0.2 : 0, t, 0.02);
    this.rainGain?.gain.setTargetAtTime((s.rain ?? 0) * 0.16, t, 0.3);

    // Cabina: el exterior se oye apagado; con los cristales rotos, cada vez más como fuera.
    const cabin = Math.max(0, Math.min(1, s.cabin ?? 0));
    if (Math.abs(cabin - this.cabin) > 0.01 && this.cabinLp && this.cabinBass && this.cabinVol) {
      this.cabin = cabin;
      // Paso bajo exponencial: 18 kHz fuera → ≈650 Hz con todo cerrado.
      this.cabinLp.frequency.setTargetAtTime(18000 * Math.pow(650 / 18000, cabin), t, 0.12);
      this.cabinBass.gain.setTargetAtTime(cabin * 7, t, 0.12);
      this.cabinVol.gain.setTargetAtTime(1 - cabin * 0.3, t, 0.12);
    }
    // Viento: crece con el cuadrado de la velocidad; más grave y retumbante dentro.
    const wind = s.paused ? 0 : Math.min(1, (v / 30) ** 2);
    this.windGain?.gain.setTargetAtTime(wind * (0.1 + cabin * 0.08), t, 0.2);
    this.windFilter?.frequency.setTargetAtTime(300 + v * 28, t, 0.2);
    // Gotas tamborileando sobre el techo: solo se oyen dentro.
    this.roofGain?.gain.setTargetAtTime((s.rain ?? 0) * cabin * 0.22, t, 0.3);
  }

  /** "Tic-tac" del relevador de las direccionales. */
  blinker(on: boolean) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = "square";
    o.frequency.value = on ? 1900 : 1500;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 2200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.025);
    o.connect(bp).connect(g).connect(this.fxIn!);
    o.start(now);
    o.stop(now + 0.03);
  }

  /** Aterrizaje tras un salto: golpe seco de suspensión + crujido metálico (0..1). */
  landing(strength: number) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const now = ctx.currentTime;
    const k = Math.min(1, Math.max(0.15, strength));
    const thump = ctx.createOscillator();
    thump.type = "sine";
    thump.frequency.setValueAtTime(95, now);
    thump.frequency.exponentialRampToValueAtTime(38, now + 0.22);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.9 * k, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    thump.connect(g).connect(this.fxIn!);
    thump.start(now);
    thump.stop(now + 0.32);
    // Muelles: "boing" corto y grave.
    const spring = ctx.createOscillator();
    spring.type = "triangle";
    spring.frequency.setValueAtTime(260, now + 0.02);
    spring.frequency.exponentialRampToValueAtTime(140, now + 0.25);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, now);
    sg.gain.exponentialRampToValueAtTime(0.12 * k, now + 0.03);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    spring.connect(sg).connect(this.fxIn!);
    spring.start(now);
    spring.stop(now + 0.3);
  }

  /** Aleteo de una bandada que despega (0..1 = cercanía). */
  flutter(strength: number) {
    const ctx = this.ctx;
    if (!ctx || !this.outside || !this.noise) return;
    const now = ctx.currentTime;
    const k = Math.min(1, Math.max(0.15, strength));
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 900;
    bp.Q.value = 0.7;
    // Batir de alas: la ganancia sube y baja ~14 veces por segundo y se apaga.
    const g = ctx.createGain();
    g.gain.value = 0;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 14;
    const lg = ctx.createGain();
    lg.gain.setValueAtTime(0.35 * k, now);
    lg.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
    lfo.connect(lg).connect(g.gain);
    src.connect(bp).connect(g).connect(this.fxOut!);
    src.start(now);
    lfo.start(now);
    src.stop(now + 1.2);
    lfo.stop(now + 1.2);
  }

  /** Chapoteo: ruido filtrado con barrido descendente (0..1). */
  splash(strength: number) {
    const ctx = this.ctx;
    if (!ctx || !this.outside || !this.noise) return;
    const now = ctx.currentTime;
    const k = Math.min(1, Math.max(0.1, strength));
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.7 + Math.random() * 0.3;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 0.9;
    bp.frequency.setValueAtTime(1800 + k * 1400, now);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.35);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.55 * k, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.25 + k * 0.3);
    src.connect(bp).connect(g).connect(this.fxOut!);
    src.start(now);
    src.stop(now + 0.7);
  }

  /** Cristal que se estrella (`shatter` = se rompe en pedazos). */
  glass(shatter: boolean) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noise) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = shatter ? 2600 : 3800;
    const g = ctx.createGain();
    g.gain.setValueAtTime(shatter ? 0.7 : 0.35, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (shatter ? 0.5 : 0.18));
    src.connect(hp).connect(g).connect(this.fxIn!);
    src.start(now);
    src.stop(now + 0.6);
    // Tintineo de los pedazos al caer.
    const n = shatter ? 9 : 2;
    for (let i = 0; i < n; i++) {
      const t = now + 0.03 + Math.random() * (shatter ? 0.45 : 0.08);
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = 2800 + Math.random() * 3200;
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.0001, t);
      og.gain.exponentialRampToValueAtTime(0.09, t + 0.004);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.09 + Math.random() * 0.08);
      o.connect(og).connect(this.fxIn!);
      o.start(t);
      o.stop(t + 0.2);
    }
  }

  /** Golpe: ruido + "thump" escalados por la fuerza (0..1). */
  impact(strength: number) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noise) return;
    const now = ctx.currentTime;
    if (now - this.lastImpact < 0.08) return;
    this.lastImpact = now;
    const k = Math.min(1, Math.max(0.05, strength));

    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 500 + k * 2500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.9 * k, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15 + k * 0.35);
    src.connect(lp).connect(g).connect(this.fxIn!);
    src.start(now);
    src.stop(now + 0.6);

    const thump = ctx.createOscillator();
    thump.type = "sine";
    thump.frequency.setValueAtTime(180, now);
    thump.frequency.exponentialRampToValueAtTime(65, now + 0.25);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.8 * k, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    thump.connect(tg).connect(this.fxIn!);
    thump.start(now);
    thump.stop(now + 0.35);

    if (k > 0.45) {
      const metal = ctx.createOscillator();
      metal.type = "triangle";
      metal.frequency.setValueAtTime(820 + Math.random() * 300, now);
      metal.frequency.exponentialRampToValueAtTime(300, now + 0.4);
      const mg = ctx.createGain();
      mg.gain.setValueAtTime(0.22 * k, now);
      mg.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      metal.connect(mg).connect(this.fxIn!);
      metal.start(now);
      metal.stop(now + 0.5);
    }
  }

  /** Explosión: estruendo con barrido de filtro. `distance` atenúa. */
  explosion(distance = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.outside || !this.noise) return;
    const now = ctx.currentTime;
    const vol = Math.max(0.15, 1 - distance / 60);
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(3000, now);
    lp.frequency.exponentialRampToValueAtTime(120, now + 1.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(1.2 * vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.8);
    src.connect(lp).connect(g).connect(this.fxOut!);
    src.start(now);
    src.stop(now + 2);

    const boom = ctx.createOscillator();
    boom.type = "sine";
    boom.frequency.setValueAtTime(120, now);
    boom.frequency.exponentialRampToValueAtTime(40, now + 1);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.9 * vol, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
    boom.connect(bg).connect(this.fxOut!);
    boom.start(now);
    boom.stop(now + 1.2);
  }

  /** Trueno: estruendo grave y largo. `near` (0..1) = más cerca, más fuerte y seco. */
  thunder(near = 0.5) {
    const ctx = this.ctx;
    if (!ctx || !this.outside || !this.noise) return;
    const now = ctx.currentTime;
    const vol = 0.35 + (1 - Math.min(1, near)) * 0.45;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(900, now);
    lp.frequency.exponentialRampToValueAtTime(90, now + 3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(vol, now + 0.08);
    g.gain.setValueAtTime(vol * 0.6, now + 0.5);
    g.gain.linearRampToValueAtTime(vol * 0.8, now + 0.9);
    g.gain.exponentialRampToValueAtTime(0.001, now + 3.4);
    src.connect(lp).connect(g).connect(this.fxOut!);
    src.start(now);
    src.stop(now + 3.5);
  }

  /** "Ding" de dos notas (skill descubierta). */
  chime(level = 3) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const now = ctx.currentTime;
    const notes = [659.25, 783.99, 987.77, 1174.66, 1318.51];
    [notes[0]!, notes[Math.min(4, Math.max(1, level - 1))]!].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = "triangle";
      o.frequency.value = f;
      const g = ctx.createGain();
      const t0 = now + i * 0.09;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.22, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.5);
      o.connect(g).connect(this.fxIn!);
      o.start(t0);
      o.stop(t0 + 0.55);
    });
  }

  /** Clic de interruptor (luces). */
  /** Chicharra de falta (pasarse un alto). */
  buzzer() {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.22;
      const o = ctx.createOscillator();
      o.type = "square";
      o.frequency.value = 196;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.09, t + 0.01);
      g.gain.setValueAtTime(0.09, t + 0.15);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
      o.connect(g).connect(this.fxIn!);
      o.start(t);
      o.stop(t + 0.2);
    }
  }

  /** Barrido del limpiaparabrisas: roce de goma sobre el cristal (suave, más con el vidrio seco). */
  wiper(dry: boolean) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noise) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.5;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = dry ? 4 : 1.4;
    bp.frequency.setValueAtTime(dry ? 900 : 650, now);
    bp.frequency.linearRampToValueAtTime(dry ? 1300 : 800, now + 0.3);
    const g = ctx.createGain();
    const peak = dry ? 0.05 : 0.03;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(peak, now + 0.08);
    g.gain.setValueAtTime(peak, now + 0.22);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
    src.connect(bp).connect(g).connect(this.fxIn!);
    src.start(now);
    src.stop(now + 0.4);
  }

  click() {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = "square";
    o.frequency.value = 1800;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    o.connect(g).connect(this.fxIn!);
    o.start(now);
    o.stop(now + 0.04);
  }
}

export const gameAudio = new GameAudio();
