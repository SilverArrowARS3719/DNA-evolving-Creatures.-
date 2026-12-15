"use client";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls, Sky } from "@react-three/drei";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { OrbitControls as OrbitImpl } from "three-stdlib";
import { deriveStats, type Genome } from "@/lib/genome";
import { mulberry32 } from "@/lib/rng";
import { bakeCreature } from "@/three/bakeCreature";
import { buildCreature } from "@/three/buildCreature";
import { HALF, WORLD, biomeAt, heightAt } from "@/sim/terrain";
import { World } from "@/sim/engine";

/** Mutable state shared between the worker listener and the render loop (no React re-renders per frame). */
export interface LiveState {
  seed: number;
  mode: "battle" | "ecosystem";
  buf: Float32Array;
  lineages: { idx: number; name: string; genome: Genome }[];
  zone: { x: number; z: number; r: number };
  display: Map<number, { x: number; z: number; h: number; y: number; move: number; seen: number }>;
  follow: number;
  frameNo: number;
}

const STRIDE = World.STRIDE;
/** Creatures are drawn larger than life so they read at world scale. */
export const DRAW_SCALE = 1.7;
const MAX_PER_LINEAGE = 420;

function ground(x: number, z: number, seed: number) {
  return heightAt(x, z, seed);
}

/* ---------------- terrain ---------------- */
function Terrain({ seed }: { seed: number }) {
  const geo = useMemo(() => {
    const seg = 180;
    const g = new THREE.PlaneGeometry(WORLD * 1.25, WORLD * 1.25, seg, seg);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const rng = mulberry32(seed);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const h = ground(x, z, seed);
      pos.setY(i, h);
      const b = biomeAt(x, z, seed);
      const n = rng() * 0.06;
      if (h < -0.2) c.set("#2c4a4f").offsetHSL(0, 0, -Math.min(0.15, -h * 0.03));
      else if (b === 1 || h < 0.4) c.set("#d9c58f");
      else if (b === 4) c.set(h > 9 ? "#eef2f5" : "#8c8a86");
      else if (b === 3) c.set("#3f6b34");
      else c.set("#6f9a45");
      c.offsetHSL(0, 0, n - 0.03);
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }, [seed]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <mesh geometry={geo} receiveShadow>
      <meshStandardMaterial vertexColors roughness={0.95} flatShading />
    </mesh>
  );
}

function Water() {
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={-0.05} receiveShadow>
      <planeGeometry args={[WORLD * 1.25, WORLD * 1.25]} />
      <meshStandardMaterial color="#2f86a6" transparent opacity={0.72} roughness={0.12} metalness={0.1} />
    </mesh>
  );
}

function Trees({ seed }: { seed: number }) {
  const { trunks, crowns, rocks } = useMemo(() => {
    const rng = mulberry32(seed + 99);
    const t: THREE.Matrix4[] = [], r: THREE.Matrix4[] = [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    for (let i = 0; i < 9000 && t.length < 900; i++) {
      const x = (rng() - 0.5) * WORLD * 0.95, z = (rng() - 0.5) * WORLD * 0.95;
      const b = biomeAt(x, z, seed);
      if (b === 3 || (b === 2 && rng() < 0.05)) {
        const k = 0.7 + rng() * 0.9;
        t.push(m.compose(p.set(x, ground(x, z, seed), z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * 6), s.set(k, k * (0.8 + rng() * 0.5), k)).clone());
      } else if (b === 4 && rng() < 0.08 && r.length < 200 && Math.hypot(x, z) < HALF * 0.8) {
        const k = 0.6 + rng() * 1.6;
        r.push(m.compose(p.set(x, ground(x, z, seed) - 0.2, z), q.setFromEuler(new THREE.Euler(rng(), rng() * 6, rng())), s.set(k, k * 0.7, k)).clone());
      }
    }
    return { trunks: t, crowns: t, rocks: r };
  }, [seed]);
  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const crownRef = useRef<THREE.InstancedMesh>(null);
  const rockRef = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    trunks.forEach((m, i) => trunkRef.current!.setMatrixAt(i, m));
    crowns.forEach((m, i) => crownRef.current!.setMatrixAt(i, m));
    rocks.forEach((m, i) => rockRef.current!.setMatrixAt(i, m));
    for (const r of [trunkRef, crownRef, rockRef]) r.current!.instanceMatrix.needsUpdate = true;
  }, [trunks, crowns, rocks]);
  return (
    <>
      <instancedMesh ref={trunkRef} args={[undefined, undefined, trunks.length]} castShadow>
        <cylinderGeometry args={[0.12, 0.2, 1.6, 6]} />
        <meshStandardMaterial color="#5b4030" roughness={1} />
      </instancedMesh>
      <instancedMesh ref={crownRef} args={[undefined, undefined, crowns.length]} castShadow receiveShadow>
        <coneGeometry args={[1.1, 3.2, 7]} />
        <meshStandardMaterial color="#2f5a2c" roughness={0.9} flatShading />
      </instancedMesh>
      <instancedMesh ref={rockRef} args={[undefined, undefined, Math.max(1, rocks.length)]} castShadow receiveShadow>
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color="#77736d" roughness={1} flatShading />
      </instancedMesh>
    </>
  );
}

/* ---------------- battle zone ---------------- */
function ZoneWall({ live }: { live: LiveState }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const z = live.zone;
    ref.current!.position.set(z.x, 10, z.z);
    ref.current!.scale.set(Math.max(0.1, z.r), 1, Math.max(0.1, z.r));
  });
  return (
    <mesh ref={ref} renderOrder={10}>
      <cylinderGeometry args={[1, 1, 40, 96, 1, true]} />
      <meshBasicMaterial color="#ff4fa3" transparent opacity={0.13} side={THREE.DoubleSide} depthWrite={false} />
    </mesh>
  );
}

/* ---------------- creatures ---------------- */
const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3();
const tmpP = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

function placement(live: LiveState, lin: number, x: number, z: number, t: number, id: number, move: number, fly: boolean, swim: number) {
  const g = ground(x, z, live.seed);
  let y = Math.max(g, 0);
  if (g < 0) y = swim > 0.85 ? -0.35 : -0.15; // swimmers sit in the water, waders splash
  if (fly) y = Math.max(g, 0) + 2.2 + Math.sin(t * 1.5 + id) * 0.35;
  else y += Math.abs(Math.sin(t * 8 + id)) * 0.06 * move;
  return y;
}

function Herd({ live, lin, genome, onPick }: { live: LiveState; lin: number; genome: Genome; onPick: (id: number) => void }) {
  const baked = useMemo(() => bakeCreature(genome), [genome]);
  const refs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const ids = useRef<number[]>([]);
  useEffect(() => () => baked.dispose(), [baked]);
  useFrame(() => {
    const buf = live.buf;
    let n = 0;
    for (let i = 0; i < buf.length; i += STRIDE) {
      if (buf[i + 1] !== lin) continue;
      const id = buf[i];
      const d = live.display.get(id);
      if (!d || n >= MAX_PER_LINEAGE) continue;
      const hidden = id === live.follow;
      const sc = hidden ? 0.0001 : buf[i + 7] * DRAW_SCALE;
      tmpQ.setFromAxisAngle(UP, -d.h);
      tmpP.set(d.x, d.y, d.z);
      tmpS.setScalar(sc);
      tmpM.compose(tmpP, tmpQ, tmpS);
      for (const r of refs.current) r?.setMatrixAt(n, tmpM);
      ids.current[n] = id;
      n++;
    }
    for (const r of refs.current) {
      if (!r) continue;
      r.count = n;
      r.instanceMatrix.needsUpdate = true;
      r.computeBoundingSphere();
    }
  });
  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.instanceId != null) onPick(ids.current[e.instanceId]);
  };
  return (
    <>
      {baked.parts.map((p, k) => (
        <instancedMesh
          key={k}
          ref={(r) => void (refs.current[k] = r)}
          args={[p.geometry, p.material, MAX_PER_LINEAGE]}
          castShadow
          frustumCulled={false}
          onClick={click}
        />
      ))}
    </>
  );
}

/** Smoothly move displayed positions toward the latest snapshot. */
function Interpolator({ live, meta }: { live: LiveState; meta: Map<number, { fly: boolean; swim: number }> }) {
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    const buf = live.buf;
    const k = 1 - Math.exp(-dt * 12);
    live.frameNo++;
    for (let i = 0; i < buf.length; i += STRIDE) {
      const id = buf[i], lin = buf[i + 1], x = buf[i + 2], z = buf[i + 3], h = buf[i + 4], move = buf[i + 8];
      const m = meta.get(lin) ?? { fly: false, swim: 0 };
      let d = live.display.get(id);
      if (!d) {
        d = { x, z, h, y: 0, move, seen: live.frameNo };
        live.display.set(id, d);
      }
      const jump = Math.hypot(x - d.x, z - d.z) > 12; // teleport after big time skips
      d.x = jump ? x : d.x + (x - d.x) * k;
      d.z = jump ? z : d.z + (z - d.z) * k;
      let dh = h - d.h;
      dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      d.h += dh * Math.min(1, k * 0.8);
      d.move += (move - d.move) * k;
      d.y = placement(live, lin, d.x, d.z, t, id, d.move, m.fly, m.swim);
      d.seen = live.frameNo;
    }
    if (live.frameNo % 120 === 0) for (const [id, d] of live.display) if (live.frameNo - d.seen > 5) live.display.delete(id);
  });
  return null;
}

/** The followed creature is rendered with its full animated high-detail rig. */
function FollowedCreature({ live, genome, scale }: { live: LiveState; genome: Genome; scale: number }) {
  const rig = useMemo(() => buildCreature(genome, { lod: "high" }), [genome]);
  useEffect(() => () => rig.dispose(), [rig]);
  const ring = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const d = live.display.get(live.follow);
    if (!d) return;
    rig.group.position.set(d.x, d.y, d.z);
    rig.group.rotation.y = -d.h;
    rig.group.scale.setScalar(scale * DRAW_SCALE);
    rig.animate(clock.elapsedTime, d.move);
    ring.current!.position.set(d.x, Math.max(0, ground(d.x, d.z, live.seed)) + 0.08, d.z);
    ring.current!.scale.setScalar(scale * DRAW_SCALE * (1.6 + Math.sin(clock.elapsedTime * 3) * 0.1));
  });
  return (
    <>
      <primitive object={rig.group} />
      <mesh ref={ring} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.9, 1.05, 48]} />
        <meshBasicMaterial color="#3cf2c6" transparent opacity={0.85} depthWrite={false} />
      </mesh>
    </>
  );
}

function FollowCamera({ live }: { live: LiveState }) {
  const controls = useThree((s) => s.controls) as unknown as OrbitImpl | null;
  const last = useRef<THREE.Vector3 | null>(null);
  const followed = useRef(-1);
  useFrame(({ camera }) => {
    if (!controls) return;
    const d = live.display.get(live.follow);
    if (!d) {
      last.current = null;
      followed.current = -1;
      return;
    }
    const p = new THREE.Vector3(d.x, d.y, d.z);
    if (followed.current !== live.follow || !last.current) {
      // swoop the camera in on a newly selected creature
      followed.current = live.follow;
      last.current = p.clone();
      controls.target.copy(p);
      camera.position.set(p.x + 9, p.y + 7, p.z + 9);
    }
    const delta = p.clone().sub(last.current);
    camera.position.add(delta);
    controls.target.add(delta);
    last.current.copy(p);
    controls.update();
  });
  return null;
}

export function WorldScene({ live, version, onPick }: { live: LiveState; version: number; onPick: (id: number) => void }) {
  // `version` changes when new lineages appear, so herds re-render
  const lineages = live.lineages;
  const meta = useMemo(() => {
    const m = new Map<number, { fly: boolean; swim: number; scale: number }>();
    for (const l of lineages) {
      const s = deriveStats(l.genome);
      m.set(l.idx, { fly: s.canFly, swim: s.swim, scale: 1 });
    }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
  const followLin = useMemo(() => {
    for (let i = 0; i < live.buf.length; i += STRIDE) if (live.buf[i] === live.follow) return { lin: live.buf[i + 1], scale: live.buf[i + 7] };
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live.follow, version]);
  const active = useMemo(() => {
    const s = new Set<number>();
    for (let i = 0; i < live.buf.length; i += STRIDE) s.add(live.buf[i + 1]);
    return s;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
  return (
    <Canvas shadows dpr={[1, 1.5]} camera={{ fov: 45, position: [42, 34, 48], near: 0.5, far: 600 }} gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping }}>
      <Sky sunPosition={[80, 40, 30]} turbidity={6} rayleigh={1.2} />
      <fog attach="fog" args={["#bcd3e6", 110, 260]} />
      <hemisphereLight args={["#dfefff", "#4a5a3a", 0.9]} />
      <directionalLight
        position={[60, 80, 30]}
        intensity={2.2}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-90}
        shadow-camera-right={90}
        shadow-camera-top={90}
        shadow-camera-bottom={-90}
        shadow-camera-far={250}
        shadow-bias={-0.0004}
      />
      <Terrain seed={live.seed} />
      <Water />
      <Trees seed={live.seed} />
      {live.mode === "battle" && <ZoneWall live={live} />}
      <Interpolator live={live} meta={meta} />
      {lineages.filter((l) => active.has(l.idx)).map((l) => (
        <Herd key={l.idx} live={live} lin={l.idx} genome={l.genome} onPick={onPick} />
      ))}
      {followLin && <FollowedCreature key={live.follow} live={live} genome={lineages[followLin.lin].genome} scale={followLin.scale} />}
      <FollowCamera live={live} />
      <OrbitControls makeDefault maxPolarAngle={Math.PI * 0.47} minDistance={3} maxDistance={220} target={[0, 0, 0]} enableDamping />
    </Canvas>
  );
}

