"use client";
import { useFrame, useThree } from "@react-three/fiber";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { GENE_BY_KEY, GENE_INFO, geneDiffs, lerpGenome, type ContinuousGene, type Genome } from "@/lib/genome";
import { buildCreature, type CreatureRig } from "@/three/buildCreature";
import { StageCanvas, StudioLights } from "./CreatureStage";

export const T = { seq: 1.6, unzip: 3.2, splice: 6.2, collapse: 7.2, morphEnd: 11.2, flash: 12, end: 13.6 };
const GROUP_ORDER = ["Body", "Limbs", "Head", "Tail & Wings", "Skin", "Behaviour"];

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

function morphProgress(t: number) {
  return clamp01((t - (T.collapse - 0.6)) / (T.morphEnd - T.collapse + 0.6));
}
function perGene(p: number) {
  return (k: ContinuousGene) => {
    const gi = GROUP_ORDER.indexOf(GENE_BY_KEY[k].group);
    return ease(clamp01((p - gi * 0.11) / 0.42));
  };
}

/* ------------------------------------------------------------------ */
/*  The morphing creature                                              */
/* ------------------------------------------------------------------ */
function MorphingCreature({ from, to, clock, onBounds }: { from: Genome; to: Genome; clock: React.RefObject<number>; onBounds: (h: number) => void }) {
  const holder = useRef<THREE.Group>(null);
  const rig = useRef<CreatureRig | null>(null);
  const lastP = useRef(-1);
  const baseGlow = useRef(0);
  const rebuild = (g: Genome, final = true) => {
    baseGlow.current = g.glow;
    if (rig.current) {
      holder.current?.remove(rig.current.group);
      rig.current.dispose();
    }
    // in-between shapes only show for a moment, so they use the faster mid-detail mesh
    rig.current = buildCreature(g, { lod: final ? "high" : "mid" });
    holder.current?.add(rig.current.group);
  };
  useEffect(() => {
    rebuild(from);
    const end = buildCreature(to, { lod: "low" });
    onBounds(Math.max(end.height, rig.current!.height));
    end.dispose();
    return () => rig.current?.dispose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useFrame((state, dt) => {
    const t = clock.current;
    const p = morphProgress(t);
    // rebuild at ~30 steps across the morph, plus once at the very end
    const step = Math.round(p * 60) / 60;
    if (step !== lastP.current && holder.current) {
      lastP.current = step;
      rebuild(step >= 1 ? to : lerpGenome(from, to, step, perGene(step)), step >= 1 || step === 0);
    }
    const h = holder.current!;
    // shrink into the helix, then re-grow out of it
    let s = 1;
    if (t > T.seq && t < T.collapse) s = 1 - ease(clamp01((t - T.seq) / (T.unzip - T.seq)));
    if (t >= T.collapse - 0.5) s = ease(clamp01((t - (T.collapse - 0.5)) / 1.2));
    h.scale.setScalar(Math.max(0.0001, s));
    h.rotation.y += dt * (t > T.seq && t < T.collapse + 0.8 ? 4 : t < T.flash ? 0.25 : 0.12);
    // glow surge while genes express
    const surge = t > T.collapse && t < T.flash ? 0.35 + 0.35 * Math.sin(t * 9) : 0;
    if (rig.current) {
      rig.current.uniforms.uGlow.value = Math.max(baseGlow.current, surge);
      rig.current.animate(state.clock.elapsedTime, t > T.flash ? 0.35 : 0.1);
    }
  });
  return <group ref={holder} />;
}

/* ------------------------------------------------------------------ */
/*  DNA double helix                                                   */
/* ------------------------------------------------------------------ */
const RUNGS = 64;
function Helix({ clock, donorFrac, donorColors, height }: { clock: React.RefObject<number>; donorFrac: number[]; donorColors: string[]; height: number }) {
  const strand = useRef<THREE.InstancedMesh>(null);
  const rungs = useRef<THREE.InstancedMesh>(null);
  const group = useRef<THREE.Group>(null);
  // which rungs get replaced by which donor
  const owner = useMemo(() => {
    const o = new Array(RUNGS).fill(-1);
    let i = 0;
    donorFrac.forEach((f, d) => {
      const n = Math.round(f * RUNGS);
      for (let k = 0; k < n && i < RUNGS; k++) o[(i++ * 37) % RUNGS] = d;
    });
    return o;
  }, [donorFrac]);
  const base = useMemo(() => new THREE.Color("#3cf2c6"), []);
  const cols = useMemo(() => donorColors.map((c) => new THREE.Color(c)), [donorColors]);
  const tmp = useMemo(() => new THREE.Object3D(), []);
  const c = useMemo(() => new THREE.Color(), []);

  useFrame((_, dt) => {
    const t = clock.current;
    const appear = ease(clamp01((t - T.seq) / (T.unzip - T.seq)));
    const collapse = ease(clamp01((t - T.splice) / (T.collapse - T.splice)));
    const vis = appear * (1 - collapse);
    if (!group.current || !strand.current || !rungs.current) return;
    group.current.visible = vis > 0.001;
    group.current.rotation.y += dt * (1.2 + collapse * 10);
    const H = 2.6 + height * 0.6;
    for (let i = 0; i < RUNGS; i++) {
      const f = i / (RUNGS - 1);
      const y = (f - 0.5) * H * (1 - collapse * 0.85) + height * 0.5 + 0.2;
      const a = f * Math.PI * 7 + t * 0.6;
      const R = (0.55 + Math.sin(f * Math.PI) * 0.1) * vis * (1 - collapse * 0.7);
      // donor rungs fly in from far away during the splice phase
      const d = owner[i];
      let fly = 0;
      if (d >= 0) fly = 1 - ease(clamp01((t - T.unzip - (i % 12) * 0.12 - d * 0.3) / 1.1));
      const off = fly * 6 * (i % 2 ? 1 : -1);
      for (let s = 0; s < 2; s++) {
        const aa = a + s * Math.PI;
        tmp.position.set(Math.cos(aa) * R + off, y + fly * 2, Math.sin(aa) * R);
        tmp.scale.setScalar(0.07 * vis + 0.0001);
        tmp.updateMatrix();
        strand.current.setMatrixAt(i * 2 + s, tmp.matrix);
        strand.current.setColorAt(i * 2 + s, d >= 0 && fly < 0.98 ? cols[d] : base);
      }
      tmp.position.set(off, y + fly * 2, 0);
      tmp.rotation.set(0, -a, Math.PI / 2);
      tmp.scale.set(0.018 * vis + 0.0001, R * 2, 0.018 * vis + 0.0001);
      tmp.updateMatrix();
      rungs.current.setMatrixAt(i, tmp.matrix);
      c.copy(d >= 0 ? cols[d] : base).multiplyScalar(d >= 0 ? 1.8 : 0.9);
      rungs.current.setColorAt(i, c);
      tmp.rotation.set(0, 0, 0);
    }
    strand.current.instanceMatrix.needsUpdate = true;
    rungs.current.instanceMatrix.needsUpdate = true;
    if (strand.current.instanceColor) strand.current.instanceColor.needsUpdate = true;
    if (rungs.current.instanceColor) rungs.current.instanceColor.needsUpdate = true;
  });
  return (
    <group ref={group}>
      <instancedMesh ref={strand} args={[undefined, undefined, RUNGS * 2]}>
        <sphereGeometry args={[1, 12, 10]} />
        <meshStandardMaterial emissive="#ffffff" emissiveIntensity={0.6} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={rungs} args={[undefined, undefined, RUNGS]}>
        <cylinderGeometry args={[1, 1, 1, 6]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/*  Particles + shockwave rings                                        */
/* ------------------------------------------------------------------ */
function sprite() {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 64;
  const ctx = cv.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.3, "rgba(255,255,255,0.5)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}

const NP = 1400;
function Particles({ clock, height, colors }: { clock: React.RefObject<number>; height: number; colors: string[] }) {
  const ref = useRef<THREE.Points>(null);
  const tex = useMemo(sprite, []);
  const { geo, seeds } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(NP * 3);
    const col = new Float32Array(NP * 3);
    const seeds = new Float32Array(NP * 4);
    const palette = ["#3cf2c6", ...colors].map((c) => new THREE.Color(c));
    for (let i = 0; i < NP; i++) {
      seeds.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
      const c = palette[i % palette.length];
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return { geo, seeds };
  }, [colors]);
  useFrame(() => {
    const t = clock.current;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const dissolve = clamp01((t - T.seq) / (T.unzip - T.seq));
    const gather = ease(clamp01((t - T.splice) / (T.collapse + 0.6 - T.splice)));
    const burst = clamp01((t - T.morphEnd) / 1.2);
    for (let i = 0; i < NP; i++) {
      const [a, b, c, d] = [seeds[i * 4], seeds[i * 4 + 1], seeds[i * 4 + 2], seeds[i * 4 + 3]];
      const ang = a * Math.PI * 2 + t * (0.4 + b * 1.6) * (d > 0.5 ? 1 : -1);
      let r = 0.4 + b * 2.4 * dissolve + Math.sin(t * 2 + c * 9) * 0.08;
      let y = c * (height + 1.4) + Math.sin(t + a * 6) * 0.15;
      r = r * (1 - gather * 0.9) + burst * (2 + d * 7);
      y = y * (1 - gather) + gather * height * 0.5 + burst * (c - 0.3) * 4;
      pos.setXYZ(i, Math.cos(ang) * r, y, Math.sin(ang) * r);
    }
    pos.needsUpdate = true;
    if (ref.current) {
      const m = ref.current.material as THREE.PointsMaterial;
      m.opacity = t < T.seq ? 0 : t > T.end - 0.8 ? Math.max(0, (T.end - t) / 0.8) * 0.9 : 0.9;
      m.size = 0.05 + burst * 0.04;
    }
  });
  return (
    <points ref={ref} geometry={geo}>
      <pointsMaterial map={tex} vertexColors transparent depthWrite={false} blending={THREE.AdditiveBlending} size={0.06} sizeAttenuation toneMapped={false} />
    </points>
  );
}

function Rings({ clock }: { clock: React.RefObject<number> }) {
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const times = useMemo(() => [T.unzip, T.collapse, ...GROUP_ORDER.map((_, i) => T.collapse + 0.4 + i * 0.6), T.flash - 0.4], []);
  useFrame(() => {
    const t = clock.current;
    refs.current.forEach((m, i) => {
      if (!m) return;
      const k = (t - times[i]) / 1.4;
      m.visible = k > 0 && k < 1;
      m.scale.setScalar(0.2 + k * 5);
      (m.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.8;
    });
  });
  return (
    <>
      {times.map((_, i) => (
        <mesh key={i} ref={(m) => void (refs.current[i] = m)} rotation-x={-Math.PI / 2} position-y={0.02} visible={false}>
          <ringGeometry args={[0.96, 1, 96]} />
          <meshBasicMaterial color={i % 2 ? "#ff4fa3" : "#3cf2c6"} transparent toneMapped={false} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </>
  );
}

function CameraRig({ clock, height }: { clock: React.RefObject<number>; height: number }) {
  const { camera } = useThree();
  useFrame(() => {
    const t = clock.current;
    const size = Math.max(1.4, height * 1.3);
    let dist = size * 2.2 + 1.5;
    if (t < T.seq) dist *= 1.15 - (t / T.seq) * 0.25;
    else if (t < T.collapse) dist *= 0.95;
    else if (t < T.flash) dist *= 0.9 + Math.sin((t - T.collapse) * 0.6) * 0.06;
    const ang = 0.6 + t * 0.22;
    const y = height * 0.55 + (t > T.unzip && t < T.collapse ? 1.1 : 0.5);
    camera.position.set(Math.sin(ang) * dist, y, Math.cos(ang) * dist);
    camera.lookAt(0, height * 0.45, 0);
  });
  return null;
}

function Clock({ clock, playing }: { clock: React.RefObject<number>; playing: boolean }) {
  useFrame((_, dt) => {
    if (playing) clock.current = Math.min(T.end, clock.current + Math.min(dt, 0.25));
  });
  return null;
}

/* ------------------------------------------------------------------ */
/*  Public component                                                   */
/* ------------------------------------------------------------------ */
export interface DonorInfo {
  name: string;
  pct: number;
  color: string;
}

export function EvolutionSequence({ from, to, baseName, donors, onDone }: { from: Genome; to: Genome; baseName: string; donors: DonorInfo[]; onDone: () => void }) {
  const clock = useRef(0);
  const [height, setHeight] = useState(1);
  const [now, setNow] = useState(0);
  const doneRef = useRef(false);

  useEffect(() => {
    const id = setInterval(() => {
      setNow(clock.current);
      if (clock.current >= T.end && !doneRef.current) {
        doneRef.current = true;
        onDone();
      }
    }, 100);
    return () => clearInterval(id);
  }, [onDone]);

  const { diffs, discrete } = useMemo(() => geneDiffs(from, to), [from, to]);
  const captions = useMemo(() => {
    const lines = diffs.slice(0, 9).map((d) => {
      const info = GENE_INFO.find((g) => g.key === d.key)!;
      return { locus: info.locus, text: `${info.label} ${d.delta > 0 ? "▲" : "▼"} ${Math.round(d.from * 100)} → ${Math.round(d.to * 100)}`, up: d.delta > 0 };
    });
    for (const d of discrete.slice(0, 3)) lines.push({ locus: d.key.toUpperCase(), text: `${d.from} → ${d.to}`, up: true });
    return lines;
  }, [diffs, discrete]);

  const phase =
    now < T.seq
      ? { title: `Sequencing ${baseName} genome`, sub: "Reading 50 trait loci" }
      : now < T.unzip
        ? { title: "Unzipping the double helix", sub: "Hydrogen bonds breaking between base pairs" }
        : now < T.splice
          ? { title: donors.length ? `Splicing ${donors.map((d) => `${Math.round(d.pct * 100)}% ${d.name}`).join(" + ")}` : "Rewriting genes", sub: "CRISPR-style insertion at target loci" }
          : now < T.morphEnd
            ? { title: "Expressing new genes", sub: "Proteins folding · tissues remodelling" }
            : { title: "Hybrid stabilised", sub: "A new organism has emerged" };

  const shownCaptions = now < T.unzip ? 0 : Math.min(captions.length, Math.floor((now - T.unzip) / 0.65) + 1);
  const donorFrac = useMemo(() => donors.map((d) => d.pct), [donors]);
  const donorColors = useMemo(() => (donors.length ? donors.map((d) => d.color) : ["#ffc861"]), [donors]);

  return (
    <div className="fixed inset-0 z-40 bg-ink">
      <StageCanvas>
        <StudioLights />
        <Clock clock={clock} playing />
        <CameraRig clock={clock} height={height} />
        <MorphingCreature from={from} to={to} clock={clock} onBounds={setHeight} />
        <Helix clock={clock} donorFrac={donors.length ? donorFrac : [0.2]} donorColors={donorColors} height={height} />
        <Particles clock={clock} height={height} colors={donorColors} />
        <Rings clock={clock} />
      </StageCanvas>

      {/* flash */}
      <div
        className="pointer-events-none absolute inset-0 bg-white"
        style={{ opacity: now > T.morphEnd && now < T.flash + 0.6 ? Math.max(0, 1 - Math.abs(now - (T.flash - 0.2)) / 0.7) : 0, transition: "opacity 120ms" }}
      />

      <div className="pointer-events-none absolute inset-x-0 top-0 p-6 sm:p-10 flex flex-col items-center text-center">
        <AnimatePresence mode="wait">
          <motion.div key={phase.title} initial={{ opacity: 0, y: -10, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: 10 }} transition={{ duration: 0.45 }}>
            <div className="font-mono text-[11px] tracking-[0.35em] text-helix uppercase">{phase.sub}</div>
            <h2 className="text-2xl sm:text-4xl font-semibold mt-2 tracking-tight">{phase.title}</h2>
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="pointer-events-none absolute left-4 sm:left-8 bottom-24 w-[min(360px,80vw)] space-y-1.5">
        <AnimatePresence>
          {captions.slice(0, shownCaptions).map((c, i) => (
            <motion.div key={i} initial={{ opacity: 0, x: -24 }} animate={{ opacity: now > T.end - 0.6 ? 0 : 1, x: 0 }} className="glass rounded-md px-3 py-1.5 flex items-center gap-3 text-xs">
              <span className="font-mono text-[10px] text-mute w-20 shrink-0">{c.locus}</span>
              <span className={c.up ? "text-helix" : "text-splice"}>{c.text}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <div className="absolute inset-x-0 bottom-0 p-6 flex items-center gap-4">
        <div className="flex-1 h-1 rounded-full bg-line overflow-hidden">
          <div className="h-full bg-gradient-to-r from-helix to-splice" style={{ width: `${(now / T.end) * 100}%` }} />
        </div>
        <span className="font-mono text-xs text-mute tabular-nums w-14 text-right">{now.toFixed(1)}s</span>
        <button onClick={() => (clock.current = T.end)} className="text-xs px-3 py-1.5 rounded-full border border-line text-mute hover:text-white hover:border-helix">
          Skip
        </button>
      </div>
    </div>
  );
}
