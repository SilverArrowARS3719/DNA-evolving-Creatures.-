import { legPairCount, type Genome } from "@/lib/genome";
import { cone, ell, Region, rotTo, type Prim, type V3 } from "./sdf";

/* ------------------------------------------------------------------ */
/*  Small vector helpers (tuples keep the layout code compact)         */
/* ------------------------------------------------------------------ */
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => mul(a, 1 / (len(a) || 1));
const madd = (...terms: [V3, number][]): V3 => terms.reduce<V3>((acc, [v, s]) => add(acc, mul(v, s)), [0, 0, 0]);
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/* ------------------------------------------------------------------ */
/*  Layout types                                                       */
/* ------------------------------------------------------------------ */
export interface BoneDef {
  name: string;
  parent: number;
  pos: V3;
}

export type FootKind = "paw" | "hoof" | "pillar" | "bird" | "reptile" | "hand" | "insect" | "claw" | "flipper";

export interface LegInfo {
  side: 1 | -1;
  pair: number;
  hind: boolean;
  arm: boolean;
  /** Joint positions: hip, knee, ankle, foot (ground contact). */
  joints: [V3, V3, V3, V3];
  bones: [number, number, number];
  radius: number;
  thin: boolean;
  foot: FootKind;
  phase: number;
  sprawl: number;
}

export interface Anatomy {
  g: Genome;
  bones: BoneDef[];
  prims: Prim[];
  /** body measurements */
  L: number;
  W: number;
  H: number;
  hr: number;
  kind: "quad" | "serpent" | "fish" | "ceph" | "jelly" | "insect";
  pitch: number;
  spine: { R: V3; F: V3; dir: V3; up: V3; bones: number[] };
  head: { bone: number; c: V3; f: V3; u: V3; muzzleTip: V3; muzzleBase: V3; tipR: number; snoutLen: number; beakBase: V3; beak: number };
  eyes: { pos: V3; r: number; dir: V3 };
  ears: { base: V3; h: number; w: number } | null;
  neck: { bones: number[]; base: V3; top: V3; r: number };
  legs: LegInfo[];
  tail: { bones: number[]; pts: V3[]; radii: number[]; tip: V3; tipDir: V3; aquatic: boolean };
  trunk: number[];
  tentacles: number[][];
  shoulder: V3; // wing root (right side)
  hip: V3;
  backPts: { p: V3; n: V3; bone: number }[]; // points along the dorsal line, for spikes / crest / fins
  /** distance from ground to where a legless creature should float (fish) */
  floatY: number;
}

/* ------------------------------------------------------------------ */
/*  Anatomy                                                            */
/* ------------------------------------------------------------------ */
/** `cells` is the mesher resolution: limbs too thin to survive it are drawn as tubes instead. */
export function layoutCreature(g: Genome, cells = 92): Anatomy {
  const bones: BoneDef[] = [];
  const prims: Prim[] = [];
  const bone = (name: string, parent: number, pos: V3) => (bones.push({ name, parent, pos }), bones.length - 1);
  const P = (p: Prim) => (prims.push(p), p);

  const legN = legPairCount(g.legPairs);
  const chitin = g.covering === "chitin";
  const feathers = g.covering === "feathers";
  const legless = legN === 0;
  const tent = g.tentacles;
  const serpent = legless && g.bodyLength > 0.72 && g.finSize < 0.35 && tent < 0.3;
  const jelly = legless && tent >= 0.4 && g.upright >= 0.8;
  const ceph = legless && tent >= 0.4 && !jelly;
  const fish = legless && !serpent && !ceph && !jelly;
  const insect = chitin && !legless;
  const kind: Anatomy["kind"] = serpent ? "serpent" : jelly ? "jelly" : ceph ? "ceph" : fish ? "fish" : insect ? "insect" : "quad";

  const L = serpent ? 2.6 + g.bodyLength * 2.4 : 0.7 + g.bodyLength * 1.3;
  const W = (0.1 + g.bodyGirth * 0.3) * (serpent ? 0.7 : 1);
  const H = W * (0.78 + g.bodyHeight * 0.65);
  const hr = (0.095 + g.headSize * 0.18) * (0.85 + g.bodyGirth * 0.35) * (serpent ? 1.2 : 1);
  const mass = g.frontMass - 0.5;
  const root = bone("root", -1, [0, 0, 0]);

  /* ---------------- legs: compute geometry first, the body sits on them ---------------- */
  const upright = g.upright;
  const hasArms = legN >= 2 && upright > 0.38 && !chitin;
  const pillar = smooth(0.55, 0.88, g.legThickness) * (1 - upright);
  const sprawl = chitin ? 1 : smooth(0.35, 0.75, g.legSplay);
  const plantigrade = clamp(Math.max(pillar * 0.6, smooth(0.3, 0.55, upright), sprawl));
  const crouch = clamp(Math.max(smooth(0.55, 0.8, g.legLength) * smooth(0.2, 0.45, upright) * (feathers ? 0 : 1), smooth(0.4, 0.6, g.legSplay) * smooth(0.5, 0.7, g.legLength) * (1 - g.tailLength) * (chitin ? 0 : 1)));
  // birds tuck most of the leg into their feathers; only waders and runners show long legs
  const legLen = feathers ? 0.05 + Math.pow(g.legLength, 1.5) * 1.25 : 0.14 + g.legLength * 1.32;
  const legR = (0.026 + g.legThickness * 0.1) * (0.7 + W * 0.8);

  /** 2D leg chain (forward, up) relative to the hip, foot on the ground at y = -drop. */
  function legChain(hind: boolean, total: number): [number, number][] {
    if (hind) {
      const a1 = mix(0.5, 0.05, pillar) + crouch * 0.75;
      const a2 = mix(-0.8, -0.05, pillar) - crouch * 0.75;
      const footFlat = Math.max(plantigrade, crouch);
      const a3 = mix(mix(0.3, 0.0, pillar), Math.PI / 2 - 0.05, footFlat);
      const segs: [number, number][] = [
        [0.4, a1],
        [0.4 + crouch * 0.05, a2],
        [mix(0.22, 0.3, footFlat) * (1 + crouch * 0.8), a3],
      ];
      return chain(segs, total);
    }
    const a1 = mix(-0.28, 0, pillar);
    const a2 = mix(0.12, 0, pillar);
    const a3 = mix(mix(0.3, 0.02, pillar), Math.PI / 2 - 0.2, plantigrade * 0.7);
    return chain(
      [
        [0.44, a1],
        [0.42, a2],
        [mix(0.16, 0.2, plantigrade), a3],
      ],
      total,
    );
  }
  function chain(segs: [number, number][], total: number) {
    const pts: [number, number][] = [[0, 0]];
    let x = 0, y = 0;
    for (const [f, a] of segs) {
      x += Math.sin(a) * f * total;
      y -= Math.cos(a) * f * total;
      pts.push([x, y]);
    }
    return pts;
  }

  const hindChain = legChain(true, legLen);
  const hindDrop = -hindChain[3][1];
  // sprawled legs keep the body low; the knee sits out to the side
  const sprawlDrop = legLen * (chitin ? 0.45 : 0.42);
  const hipDrop = legless ? 0 : mix(hindDrop, sprawlDrop, sprawl);

  /* ---------------- spine ---------------- */
  let pitch = upright * (feathers && !hasArms ? mix(0.75, 1.4, smooth(0.6, 0.85, upright)) : 1.42) + (hasArms ? 0 : mass * 0.18);
  if (fish || serpent || ceph) pitch = 0;
  const floatY = fish ? H + 0.25 + g.finSize * 0.15 : 0;
  const rearY = legless ? (fish ? floatY : jelly ? 1.1 + H : H * (serpent ? 0.95 : 1)) : hipDrop + H * (0.28 + plantigrade * 0.05);
  const R: V3 = [-(L / 2) * Math.cos(pitch), rearY, 0];
  const dir: V3 = [Math.cos(pitch), Math.sin(pitch), 0];
  const up: V3 = [-Math.sin(pitch), Math.cos(pitch), 0];
  const F: V3 = add(R, mul(dir, L));
  const spineAt = (t: number): V3 => add(R, mul(dir, L * t));
  const spineBones: number[] = [];
  const s0 = bone("spine0", root, R);
  const s1 = bone("spine1", s0, spineAt(0.5));
  const s2 = bone("spine2", s1, F);
  spineBones.push(s0, s1, s2);

  /* ---------------- torso ---------------- */
  const backPts: Anatomy["backPts"] = [];
  let serpentPts: V3[] = [];
  if (serpent) {
    // S-curve lying on the ground
    const n = 18;
    const amp = 0.22 + g.bodyLength * 0.25;
    serpentPts = Array.from({ length: n }, (_, i) => {
      const t = i / (n - 1);
      // S-curve on the ground; the front straightens onto the centre line and rears up (alert pose),
      // so the head stays symmetric about z = 0 like every other body plan
      const z = Math.sin(t * Math.PI * 2.2) * amp * (0.4 + t * 0.6) * (1 - smooth(0.62, 0.82, t));
      return [(t - 0.6) * L * 0.62, H * 0.95 + smooth(0.74, 1, t) * hr * 2.4, z] as V3;
    });
    spineBones.length = 0;
    bones.length = 1;
    let parent = root;
    const sb: number[] = [];
    for (let i = 0; i < n; i += 3) sb.push((parent = bone(`spine${i}`, parent, serpentPts[i])));
    spineBones.push(...sb);
    for (let i = 0; i < n - 1; i++) {
      const t = i / (n - 1);
      const r = W * (0.75 + Math.sin(Math.min(1, t * 1.6) * Math.PI) * 0.3);
      P(cone(serpentPts[i], serpentPts[i + 1], r, r * 0.98, W * 0.5, sb[Math.min(sb.length - 1, Math.floor(i / 3))], Region.Torso, { tA: t, tB: (i + 1) / (n - 1) }));
      backPts.push({ p: add(serpentPts[i], [0, r, 0]), n: [0, 1, 0], bone: sb[Math.min(sb.length - 1, Math.floor(i / 3))] });
    }
  } else if (insect || (chitin && legless)) {
    const thorax = spineAt(0.66), abdomen = spineAt(0.25);
    P(ell(abdomen, [L * 0.3 * (0.8 + g.tailThickness * 0.3), H * 1.05, W * 1.05], 0, s0, Region.Torso, { tA: 0.2, rot: rotTo(dir) }));
    P(ell(thorax, [L * 0.17, H * 0.78, W * 0.8], W * 0.12, s2, Region.Torso, { tA: 0.7, rot: rotTo(dir) }));
    P(cone(spineAt(0.45), spineAt(0.55), W * 0.35, W * 0.4, W * 0.15, s1, Region.Torso, { tA: 0.5 }));
    for (let t = 0.1; t <= 0.8; t += 0.1) backPts.push({ p: add(spineAt(t), mul(up, H * 0.9)), n: up, bone: t < 0.5 ? s0 : s2 });
  } else if (jelly) {
    const c = spineAt(0.5);
    P(ell(c, [W * 1.5, H * 1.1, W * 1.5], 0, s1, Region.Torso, { tA: 0.5 }));
    P(ell(add(c, [0, -H * 0.55, 0]), [W * 1.35, H * 0.35, W * 1.35], W * 0.3, s1, Region.Torso, { tA: 0.5 }));
    P({ ...ell(add(c, [0, -H * 1.05, 0]), [W * 1.25, H * 0.6, W * 1.25], W * 0.2, s1, Region.Torso), subtract: true });
  } else {
    const prof = [0.78, 0.94, 1.0, 0.98, 0.86];
    const tuck = clamp(g.speed - g.bodyGirth - 0.05, 0, 0.55);
    for (let i = 0; i < 5; i++) {
      const t = 0.14 + (i / 4) * 0.72;
      let s = prof[i] * (1 + mass * (t - 0.5) * 1.1);
      if (fish) s = [0.45, 0.82, 1.0, 1.0, 0.92][i];
      let ry = H * s * (i === 3 ? 1.08 : 1);
      let c = spineAt(t);
      if (i === 1 && !fish) {
        ry *= 1 - tuck * 0.4;
        c = add(c, mul(up, H * tuck * 0.2));
      }
      if (i === 2 && !fish) c = add(c, mul(up, -H * 0.06 * g.bodyHeight));
      P(ell(c, [L * (fish ? 0.22 : 0.19), ry, W * s], W * 0.85, i < 2 ? s0 : i === 2 ? s1 : s2, Region.Torso, { tA: t, rot: rotTo(dir) }));
    }
    if (g.hump > 0.05) {
      const hc = add(spineAt(0.62), mul(up, H * (0.55 + g.hump * 0.45)));
      P(ell(hc, [L * 0.15, H * 0.5 * g.hump + 0.01, W * 0.55], W * 0.6, s2, Region.Torso, { tA: 0.62 }));
    }
    for (let t = 0.05; t <= 0.95; t += 0.075) {
      const top = add(spineAt(t), mul(up, H * (t > 0.5 && g.hump > 0.05 ? 1 + g.hump * 0.6 * smooth(0.4, 0.62, t) * (1 - smooth(0.62, 0.85, t)) : 1)));
      backPts.push({ p: top, n: up, bone: t < 0.4 ? s0 : t < 0.7 ? s1 : s2 });
    }
  }

  /* ---------------- neck & head ---------------- */
  const neckLen = fish || serpent || ceph || jelly ? 0 : g.neckLength * (0.22 + L * 0.55);
  let neckBase: V3, headC: V3, f: V3, u: V3;
  const neckBones: number[] = [];
  let neckR = W * (0.32 + g.neckThickness * 0.5) * (1 - g.neckLength * 0.3);
  if (serpent) {
    const last = serpentPts[serpentPts.length - 1];
    const prev = serpentPts[serpentPts.length - 2];
    void prev;
    f = [1, 0, 0];
    u = [0, 1, 0];
    headC = add(last, mul(f, hr * 0.7));
    neckBase = last;
  } else if (fish || ceph || jelly || chitin) {
    f = fish ? [1, 0, 0] : dir;
    u = fish ? [0, 1, 0] : up;
    if (jelly) {
      f = [1, 0, 0];
      u = [0, 1, 0];
    }
    headC = fish ? add(spineAt(1), mul(f, -hr * 0.2)) : jelly ? spineAt(0.5) : add(spineAt(1), mul(dir, hr * (ceph ? 0.2 : 0.9)));
    if (ceph) headC = add(spineAt(0.85), [0, -H * 0.3, 0]);
    neckBase = headC;
  } else {
    const angle = Math.max(0.35 + g.neckLength * 0.95, hasArms ? Math.min(1.45, pitch + 0.12) : 0) + (feathers ? 0.25 : 0);
    // neckless animals (frogs, hippos) carry the head in line with the body, not perched on top
    neckBase = add(F, add(mul(up, H * (0.08 + 0.32 * smooth(0.04, 0.3, g.neckLength))), mul(dir, -L * 0.04)));
    const nd: V3 = [Math.cos(angle), Math.sin(angle), 0];
    const mid = add(neckBase, mul(nd, neckLen * 0.5));
    // birds carry the head over an S-curved neck
    const bend: V3 = feathers ? [neckLen * 0.12, 0, 0] : [0, 0, 0];
    const top = add(add(neckBase, mul(nd, neckLen)), bend);
    const nb0 = bone("neck0", s2, neckBase);
    const nb1 = bone("neck1", nb0, mid);
    neckBones.push(nb0, nb1);
    // head looks forward, tilting down a little on long necks
    const tilt = -0.12 - g.neckLength * (g.diet < 0.3 && !feathers ? 0.6 : 0.25) + (hasArms ? 0.12 : 0);
    f = [Math.cos(tilt), Math.sin(tilt), 0];
    u = [-Math.sin(tilt), Math.cos(tilt), 0];
    headC = add(top, add(mul(f, hr * 0.45), mul(u, hr * 0.35)));
    const nr1 = hr * (0.5 + g.neckThickness * 0.3);
    if (neckLen > 0.02) {
      P(cone(neckBase, mid, neckR, mix(neckR, nr1, 0.5), W * 0.55, nb0, Region.Neck, { boneB: nb1, tA: 0.85, tB: 0.95 }));
      P(cone(mid, headC, mix(neckR, nr1, 0.5), nr1, hr * 0.5, nb1, Region.Neck, { tA: 0.95, tB: 1 }));
    } else {
      P(cone(neckBase, headC, neckR * 1.1, hr * 0.8, W * 0.6, nb0, Region.Neck, { tA: 0.9, tB: 1 }));
    }
  }
  const headBone = bone("head", neckBones.length ? neckBones[neckBones.length - 1] : spineBones[spineBones.length - 1], headC);
  const side: V3 = [0, 0, 1];

  // cranium
  const beakAmt = smooth(0.08, 0.55, g.beak);
  if (!jelly) {
    const cr: V3 = fish ? [hr * 1.15, hr * 0.95, hr * 0.85] : serpent ? [hr * 1.25, hr * 0.62, hr * 0.85] : [hr * 1.02, hr * 0.92, hr * 0.9];
    P(ell(headC, cr, ceph ? W * 0.4 : hr * 0.45, headBone, Region.Head, { rot: rotTo(f) }));
  }
  // snout fades away as a beak grows in
  const snoutLen = jelly || ceph ? 0 : hr * (0.12 + g.snoutLength * 2.0) * (1 - beakAmt * 0.92) * (chitin ? 0.4 : 1);
  const mw = 0.72 + g.muzzleWidth * 0.55;
  const muzzleBase = add(headC, add(mul(f, hr * 0.4), mul(u, -hr * 0.2)));
  const grazer = g.diet < 0.3 && g.covering === "fur";
  const tipR = hr * (0.24 + g.muzzleWidth * 0.2) * (snoutLen > hr * 1.2 ? (grazer ? 1.25 : 0.82) : 1) * (fish ? 1.2 : 1);
  const muzzleTip = add(muzzleBase, add(mul(f, snoutLen + hr * 0.08), mul(u, -snoutLen * 0.1)));
  if (snoutLen > hr * 0.05) {
    P(cone(muzzleBase, muzzleTip, hr * 0.58 * mw, tipR * mw, hr * 0.38, headBone, Region.Muzzle));
    // lower jaw / chin
    const jawA = add(muzzleBase, mul(u, -hr * 0.22));
    const jawB = add(muzzleTip, add(mul(u, -tipR * 0.55), mul(f, -snoutLen * 0.12)));
    P(cone(jawA, jawB, hr * 0.45 * mw, tipR * 0.62 * mw, hr * 0.25, headBone, Region.Muzzle));
    // mouth line
    if (snoutLen > hr * 0.35 && beakAmt < 0.5) {
      const m0 = add(muzzleTip, add(mul(f, tipR * 0.4), mul(u, -tipR * 0.42)));
      const m1 = add(muzzleBase, add(mul(f, hr * 0.05), mul(u, -hr * 0.2)));
      for (const s of [1, -1]) {
        P({ ...cone(m0, add(m1, mul(side, s * hr * 0.32 * mw)), hr * 0.022, hr * 0.03, hr * 0.05, headBone, Region.Muzzle), subtract: true });
      }
    }
  }
  // whisker pads give cats and rodents their face
  if (g.covering === "fur" && g.snoutLength < 0.42 && beakAmt < 0.3 && g.trunk < 0.2 && !hasArms) {
    for (const s of [1, -1]) {
      const c = add(muzzleTip, add(mul(f, -tipR * 0.25), add(mul(side, s * tipR * 0.55), mul(u, -tipR * 0.2))));
      P(ell(c, [tipR * 0.62, tipR * 0.55, tipR * 0.62], hr * 0.12, headBone, Region.Muzzle));
    }
  }
  const beakBase = add(headC, add(mul(f, hr * 0.78), mul(u, -hr * 0.12)));

  // eyes: predators look forward, prey look sideways
  let front = clamp(g.diet * 0.55 + (hasArms ? 0.3 : 0) - (fish || serpent ? 0.45 : 0) - (feathers ? 0.25 : 0) + (feathers && g.diet > 0.9 && g.nocturnal > 0.7 ? 0.45 : 0), 0.05, 0.82);
  if (chitin) front = 0.35;
  const eyeUp = g.covering === "skin" && g.neckLength < 0.1 && g.eyeSize > 0.7 && !fish ? 0.85 : chitin ? 0.35 : 0.28;
  const eyeDir = norm(add(add(mul(f, front), mul(side, 1 - front)), mul(u, eyeUp)));
  const eyeR = hr * (0.12 + g.eyeSize * 0.19);
  const eyePos = add(headC, add(mul(eyeDir, hr * 0.86), mul(f, hr * 0.1)));
  if (g.eyeSize > 0.01 && !jelly) P({ ...ell(eyePos, [eyeR * 1.05, eyeR * 1.05, eyeR * 1.05], eyeR * 0.7, headBone, Region.Head), subtract: true });
  if (g.eyeSize > 0.01 && !jelly) P({ ...ell([eyePos[0], eyePos[1], -eyePos[2]], [eyeR * 1.05, eyeR * 1.05, eyeR * 1.05], eyeR * 0.7, headBone, Region.Head), subtract: true });
  // brow ridge for forward-facing hunters
  if (front > 0.45 && !feathers && !chitin && g.eyeSize > 0.05) {
    for (const s of [1, -1]) {
      const b = add(eyePos, add(mul(u, eyeR * 0.85), mul(f, -eyeR * 0.2)));
      P(ell([b[0], b[1], b[2] * s], [eyeR * 0.9, eyeR * 0.35, eyeR * 0.9], eyeR * 0.6, headBone, Region.Head));
    }
  }

  // ears
  const earH = g.earSize < 0.02 || fish || serpent || chitin || ceph || jelly ? 0 : hr * (0.15 + g.earSize * 1.55) * (g.earType === "long" ? 1.6 : 1);
  const ears = earH > 0 ? { base: add(headC, add(mul(u, hr * 0.72), add(mul(side, hr * 0.48), mul(f, -hr * 0.18)))), h: earH, w: earH * (g.earType === "round" ? 0.85 : g.earType === "long" ? 0.38 : 0.58) } : null;

  // mane: extra volume round the neck and the back of the head
  // long-necked grazers (horse, zebra) get a crest along the neck; everything else a lion-style ruff
  if (g.mane > 0.05 && !fish && !serpent && g.neckLength > 0.38 && neckBones.length) {
    // horse-style: a crest of hair along the top of the neck
    const nd = norm(sub(headC, neckBase));
    const back = norm([-nd[1], nd[0], 0]); // perpendicular, toward the top of the neck
    for (let i = 0; i <= 4; i++) {
      const t = 0.1 + i * 0.2;
      const p = add(lerp3(neckBase, headC, t), mul(back, neckR * (0.75 + g.mane * 0.25) * (1 - t * 0.35)));
      P(ell(p, [neckLen * 0.16, neckR * (0.35 + g.mane * 0.45), neckR * 0.3], neckR * 0.5, i < 3 ? neckBones[0] : neckBones[1], Region.Mane, { rot: rotTo(nd) }));
    }
  } else if (g.mane > 0.05 && !fish && !serpent) {
    const m = g.mane;
    P(ell(add(headC, add(mul(f, -hr * 0.35), mul(u, hr * 0.05))), [hr * (0.7 + m * 0.45), hr * (0.9 + m * 0.7), hr * (0.95 + m * 0.75)], hr * 0.4, headBone, Region.Mane));
    P(ell(lerp3(neckBase, headC, 0.45), [hr * 0.9 + neckLen * 0.4, hr * (0.8 + m * 0.75), hr * (0.85 + m * 0.75)], hr * 0.5, neckBones[0] ?? headBone, Region.Mane, { rot: rotTo(norm(sub(headC, neckBase))) }));
  }

  // trunk
  const trunk: number[] = [];
  if (g.trunk > 0.05 && snoutLen > 0) {
    const tl = g.trunk * (hr * 4.2 + 0.25);
    const n = 7;
    let p = muzzleTip;
    let parent = headBone;
    let ang = -0.25;
    for (let i = 0; i < n; i++) {
      ang -= 0.2 + (i > n - 3 ? -0.45 : 0);
      const q = add(p, mul(norm(add(mul(f, Math.cos(ang)), mul(u, Math.sin(ang)))), tl / n));
      const r0 = tipR * 1.05 * (1 - (i / n) * 0.55), r1 = tipR * 1.05 * (1 - ((i + 1) / n) * 0.55);
      parent = bone(`trunk${i}`, parent, p);
      trunk.push(parent);
      P(cone(p, q, r0, r1, tipR * 0.3, parent, Region.Muzzle));
      p = q;
    }
  }

  /* ---------------- legs ---------------- */
  const legs: LegInfo[] = [];
  const cell = (L * 1.25 + legLen * 0.8 + g.neckLength * 0.8) / cells;
  const thin = legR < cell * 1.3 || chitin;
  for (let i = 0; i < legN; i++) {
    const arm = hasArms && i === legN - 1;
    const hind = legN === 1 ? true : i === 0;
    const t = legN === 1 ? (feathers ? 0.42 : 0.35) : chitin ? 0.5 + (i / Math.max(1, legN - 1)) * 0.32 : 0.1 + (i / (legN - 1)) * 0.78;
    const attachBone = t < 0.4 ? spineBones[0] : t < 0.7 ? spineBones[Math.min(1, spineBones.length - 1)] : spineBones[spineBones.length - 1];
    for (const s of [1, -1] as const) {
      const sidePush = W * (chitin ? 0.75 : 0.62) * (1 + sprawl * 0.35);
      const hip = add(add(spineAt(t), mul(up, -H * (arm ? 0.05 : 0.32))), [0, 0, s * sidePush]);
      let joints: [V3, V3, V3, V3];
      let foot: FootKind;
      let r = legR * (arm ? 0.82 : 1) * (hind && !arm && legN === 2 ? 1.08 : 1);
      if (arm) {
        const armLen = 0.14 + g.armLength * 1.05;
        const reach = hip[1];
        const knuckle = armLen * 0.95 > reach * 0.85;
        const handY = knuckle ? r * 0.8 : hip[1] - armLen * 0.92;
        const hand: V3 = [hip[0] + armLen * (knuckle ? 0.25 : 0.12), handY, hip[2] + s * armLen * 0.08];
        const elbow: V3 = add(lerp3(hip, hand, 0.48), [-armLen * 0.12, 0, s * armLen * 0.06]);
        joints = [hip, elbow, lerp3(elbow, hand, 0.85), hand];
        foot = "hand";
      } else if (chitin) {
        const fan = legN > 1 ? (i / (legN - 1) - 0.5) * 1.2 : 0;
        const span = legLen * 0.95;
        const knee: V3 = [hip[0] + Math.sin(fan) * span * 0.45, hip[1] + span * 0.38, hip[2] + s * Math.cos(fan) * span * 0.5];
        const tip: V3 = [knee[0] + Math.sin(fan) * span * 0.35, 0, knee[2] + s * Math.cos(fan) * span * 0.45];
        joints = [hip, knee, lerp3(knee, tip, 0.65), tip];
        foot = g.mandibles > 0.6 && i === legN - 1 && g.shell > 0.25 ? "claw" : "insect";
        r = legR * 0.9;
      } else {
        const ch = hind ? hindChain : legChain(false, legLen);
        // front legs stretch to meet the ground under the chest
        const drop = -ch[3][1];
        const need = hip[1];
        const sc = clamp(need / Math.max(0.01, drop), 0.55, 1.9);
        const upright2: V3[] = ch.map(([x, y]) => [hip[0] + x * sc, hip[1] + y * sc, hip[2] + s * Math.abs(y * sc) * 0.04] as V3);
        // sprawled pose: elbow out to the side, foot below and outward
        const kneeS: V3 = [hip[0] + 0.02, hip[1] + legLen * 0.04, hip[2] + s * legLen * 0.5];
        const ankS: V3 = [hip[0] + 0.03, legLen * 0.1, hip[2] + s * legLen * 0.62];
        const footS: V3 = [hip[0] + legLen * 0.16, 0, hip[2] + s * legLen * 0.64];
        const sp = [kneeS, ankS, footS];
        joints = [hip, lerp3(upright2[1], sp[0], sprawl), lerp3(upright2[2], sp[1], sprawl), lerp3(upright2[3], sp[2], sprawl)];
        joints[3][1] = 0;
        const hoofed = g.diet < 0.2 && g.legLength > 0.38 && (g.covering === "fur" || g.covering === "skin") && pillar < 0.6 && sprawl < 0.3;
        foot = feathers ? "bird" : pillar > 0.6 ? "pillar" : hoofed ? "hoof" : sprawl > 0.4 || g.covering === "scales" || g.covering === "skin" && g.aquatic > 0.5 ? "reptile" : "paw";
      }
      const bU = bone(`leg${i}${s > 0 ? "R" : "L"}0`, attachBone, joints[0]);
      const bL = bone(`leg${i}${s > 0 ? "R" : "L"}1`, bU, joints[1]);
      const bF = bone(`leg${i}${s > 0 ? "R" : "L"}2`, bL, joints[2]);
      const legThin = thin || (feathers && !arm);
      if (!legThin) {
        const hy = Math.max(0.001, joints[0][1]);
        const ty = (p: V3) => clamp(p[1] / hy);
        // thigh / shoulder muscle melting into the body
        const muscle = arm ? 1.45 : hind ? 1.9 + g.speed * 0.4 : 1.6;
        P(ell(add(joints[0], [0, r * 0.4, -s * r * 0.2]), [r * muscle * 1.15, r * muscle * 1.3, r * muscle * 0.85], W * 0.5, bU, Region.Leg, { tA: 1 }));
        P(cone(joints[0], joints[1], r * 1.35, r * 0.95, r * 0.9, bU, Region.Leg, { boneB: bL, tA: 1, tB: ty(joints[1]) }));
        P(cone(joints[1], joints[2], r * 0.95, r * 0.72, r * 0.6, bL, Region.Leg, { boneB: bF, tA: ty(joints[1]), tB: ty(joints[2]) }));
        P(cone(joints[2], add(joints[3], [0, r * 0.6, 0]), r * 0.72, r * 0.66, r * 0.4, bF, Region.Leg, { tA: ty(joints[2]), tB: 0 }));
        if (foot === "paw" || foot === "hand" || foot === "pillar" || foot === "reptile") {
          const big = foot === "pillar" ? 1.35 : foot === "hand" ? 1.05 : 1.15;
          const fc = add(joints[3], [r * (foot === "pillar" ? 0.1 : 0.45), r * 0.55, 0]);
          P(ell(fc, [r * big * (foot === "reptile" ? 1.3 : 1.15), r * 0.65 * big, r * big * 0.95], r * 0.5, bF, Region.Leg, { tA: 0 }));
        }
      }
      legs.push({ side: s, pair: i, hind: hind && !arm, arm, joints, bones: [bU, bL, bF], radius: r, thin: legThin, foot, phase: (i % 2) * Math.PI + (s > 0 ? 0 : Math.PI), sprawl });
    }
  }

  /* ---------------- tail ---------------- */
  const tailBones: number[] = [];
  const tailPts: V3[] = [];
  const tailRadii: number[] = [];
  const aquaticTail = fish || ((g.tailType === "fluke" || g.tailType === "fin") && g.aquatic > 0.6);
  let tipDir: V3 = mul(dir, -1);
  const birdTail = feathers && (g.tailType === "fan" || g.tailType === "normal");
  const beetle = chitin && legN >= 3 && g.shell > 0.3;
  if (!serpent && !jelly && !ceph && !beetle && g.tailLength > 0.03) {
    const TL = g.tailLength * (0.25 + L * 0.85) * (birdTail ? 0.25 : 1) * (fish ? 0.7 : 1);
    const n = 7;
    const tr0 = (fish ? H * 0.42 : W * (0.12 + g.tailThickness * 0.55)) * (chitin ? 1.1 : 1);
    const tr1 = tr0 * (fish ? 0.32 : 0.1 + g.tailThickness * 0.38);
    let p = add(spineAt(0), add(mul(dir, -L * (fish ? 0.12 : 0.1)), mul(up, fish ? 0 : H * 0.28)));
    // direction is (-cos θ, sin θ): θ = 0 points straight back, positive bends upward
    let theta = -pitch + (aquaticTail || chitin ? 0 : -0.6 + g.tailThickness * 0.2);
    if (g.tailType === "stinger") theta = -pitch + 0.5;
    const curl = g.tailType === "stinger" ? 0.42 : aquaticTail ? 0 : g.tailLength > 0.6 && g.tailThickness < 0.5 ? 0.13 : 0.05;
    let parent = spineBones[0];
    for (let i = 0; i <= n; i++) {
      tailPts.push(p);
      tailRadii.push(tr0 + (tr1 - tr0) * Math.pow(i / n, 0.9));
      if (i === n) break;
      parent = bone(`tail${i}`, parent, p);
      tailBones.push(parent);
      theta += curl * (i > 0 ? 1 : 0.3);
      let q = add(p, mul([-Math.cos(theta), Math.sin(theta), 0], TL / n));
      const r = tailRadii[i + 1] ?? tailRadii[i];
      if (q[1] < r * 0.95) {
        // heavy tails rest along the ground
        q = [q[0], r * 0.95, q[2]];
        theta = Math.max(theta, 0);
      }
      tipDir = norm(sub(q, p));
      p = q;
    }
    for (let i = 0; i < n; i++)
      P(cone(tailPts[i], tailPts[i + 1], tailRadii[i], tailRadii[i + 1], i === 0 ? W * 0.5 : tailRadii[i] * 0.6, tailBones[i], Region.Tail, { boneB: tailBones[i + 1] ?? tailBones[i], tA: i / n, tB: (i + 1) / n }));
  } else if (serpent) {
    tailPts.push(...serpentPts.slice(0, 2));
    tipDir = norm(sub(serpentPts[0], serpentPts[1]));
  }

  /* ---------------- tentacles ---------------- */
  const tentacles: number[][] = [];
  if (ceph || jelly) {
    const count = jelly ? 12 : 8;
    const base = jelly ? add(spineAt(0.5), [0, -H * 0.5, 0]) : add(headC, [0, -hr * 0.6, 0]);
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 + 0.2;
      const chainB: number[] = [];
      let p: V3 = add(base, [Math.cos(a) * hr * 0.5, 0, Math.sin(a) * hr * 0.5]);
      let parent = headBone;
      const segs = 7;
      const tl = (jelly ? 1.2 + H * 2 : 0.6 + L * 0.8) * (0.4 + g.tentacles * 0.6);
      const r0 = jelly ? hr * 0.12 : hr * 0.32;
      for (let i = 0; i < segs; i++) {
        const tt = i / segs;
        const outward = jelly ? 0.08 : 0.85 - tt * 0.3;
        const down = jelly ? -1 : -0.6 + tt * 0.75;
        const curl = jelly ? 0 : tt * tt * 0.9;
        const d = norm([Math.cos(a) * (outward - curl * 0.5), down + curl, Math.sin(a) * (outward - curl * 0.5)]);
        let q = add(p, mul(d, tl / segs));
        if (!jelly && q[1] < r0 * (1 - tt) * 0.6) q = [q[0], r0 * (1 - tt) * 0.6 + 0.01, q[2]];
        parent = bone(`tent${k}_${i}`, parent, p);
        chainB.push(parent);
        if (!jelly) P(cone(p, q, r0 * (1 - tt * 0.85), r0 * (1 - (tt + 1 / segs) * 0.85), r0 * 0.4, parent, Region.Other));
        p = q;
      }
      tentacles.push(chainB);
    }
  }

  const shoulder = add(add(spineAt(chitin ? 0.66 : 0.78), mul(up, H * (feathers ? 0.55 : 0.65))), [0, 0, W * (feathers ? 0.82 : 0.6)]);
  const hip = add(spineAt(0.05), mul(up, H * 0.3));

  return {
    g, bones, prims, L, W, H, hr, kind, pitch,
    spine: { R, F, dir, up, bones: spineBones },
    head: { bone: headBone, c: headC, f, u, muzzleTip, muzzleBase, tipR, snoutLen, beakBase, beak: beakAmt },
    eyes: { pos: eyePos, r: eyeR, dir: eyeDir },
    ears,
    neck: { bones: neckBones, base: neckBase, top: headC, r: neckR },
    legs,
    tail: { bones: tailBones, pts: tailPts, radii: tailRadii, tip: tailPts[tailPts.length - 1] ?? spineAt(0), tipDir, aquatic: aquaticTail },
    trunk,
    tentacles,
    shoulder,
    hip,
    backPts,
    floatY,
  };
}
