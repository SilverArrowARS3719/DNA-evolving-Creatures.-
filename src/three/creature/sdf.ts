/**
 * Signed-distance primitives for building one seamless creature skin (the approach Spore used:
 * blend simple volumes along a skeleton, then extract a single mesh and skin it to bones).
 */

export type V3 = [number, number, number];

export const enum Region {
  Torso = 0,
  Neck = 1,
  Head = 2,
  Muzzle = 3,
  Leg = 4,
  Tail = 5,
  Mane = 6,
  Other = 7,
}

interface PrimBase {
  /** Blend radius used when merging into what came before (0 = hard union). */
  k: number;
  /** Carve this shape out instead of adding it. */
  subtract?: boolean;
  boneA: number;
  /** Optional second bone; weight slides from A to B along a round cone. */
  boneB?: number;
  region: Region;
  /** Region parameter at each end (leg height, tail position, torso position). */
  tA?: number;
  tB?: number;
  /** Bounding box, filled by finalize(). */
  min?: V3;
  max?: V3;
}

export interface RoundCone extends PrimBase {
  kind: "cone";
  a: V3;
  b: V3;
  ra: number;
  rb: number;
}

export interface Ellipsoid extends PrimBase {
  kind: "ell";
  c: V3;
  r: V3;
  /** Row-major 3x3 world→local rotation, optional. */
  rot?: number[];
}

export type Prim = RoundCone | Ellipsoid;

export function cone(a: V3, b: V3, ra: number, rb: number, k: number, boneA: number, region: Region, extra: Partial<RoundCone> = {}): RoundCone {
  return { kind: "cone", a, b, ra: Math.max(1e-4, ra), rb: Math.max(1e-4, rb), k, boneA, region, ...extra };
}
export function ell(c: V3, r: V3, k: number, boneA: number, region: Region, extra: Partial<Ellipsoid> = {}): Ellipsoid {
  return { kind: "ell", c, r: [Math.max(1e-4, r[0]), Math.max(1e-4, r[1]), Math.max(1e-4, r[2])], k, boneA, region, ...extra };
}

/** Rotation (world→local) that maps local +x onto `dir`. */
export function rotTo(dir: V3): number[] {
  const l = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const x: V3 = [dir[0] / l, dir[1] / l, dir[2] / l];
  const up: V3 = Math.abs(x[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
  // z = x × up, y = z × x
  let z: V3 = [x[1] * up[2] - x[2] * up[1], x[2] * up[0] - x[0] * up[2], x[0] * up[1] - x[1] * up[0]];
  const zl = Math.hypot(...z) || 1;
  z = [z[0] / zl, z[1] / zl, z[2] / zl];
  const y: V3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  return [...x, ...y, ...z];
}

export function finalize(p: Prim) {
  const pad = p.k * 0.5 + 1e-3;
  if (p.kind === "cone") {
    const r = Math.max(p.ra, p.rb) + pad;
    p.min = [Math.min(p.a[0], p.b[0]) - r, Math.min(p.a[1], p.b[1]) - r, Math.min(p.a[2], p.b[2]) - r];
    p.max = [Math.max(p.a[0], p.b[0]) + r, Math.max(p.a[1], p.b[1]) + r, Math.max(p.a[2], p.b[2]) + r];
  } else {
    const r = Math.max(...p.r) + pad;
    p.min = [p.c[0] - r, p.c[1] - r, p.c[2] - r];
    p.max = [p.c[0] + r, p.c[1] + r, p.c[2] + r];
  }
}

/** Distance from (x,y,z) to the primitive. Writes the axis parameter (0..1) into out[0] for cones. */
export function primDist(p: Prim, x: number, y: number, z: number, out?: Float32Array): number {
  if (p.kind === "ell") {
    let px = x - p.c[0], py = y - p.c[1], pz = z - p.c[2];
    if (p.rot) {
      const m = p.rot;
      const lx = m[0] * px + m[1] * py + m[2] * pz;
      const ly = m[3] * px + m[4] * py + m[5] * pz;
      const lz = m[6] * px + m[7] * py + m[8] * pz;
      px = lx;
      py = ly;
      pz = lz;
    }
    const k0 = Math.hypot(px / p.r[0], py / p.r[1], pz / p.r[2]);
    const k1 = Math.hypot(px / (p.r[0] * p.r[0]), py / (p.r[1] * p.r[1]), pz / (p.r[2] * p.r[2]));
    if (out) out[0] = 0.5;
    return k1 < 1e-9 ? -Math.min(...p.r) : (k0 * (k0 - 1)) / k1;
  }
  // iq's exact round cone
  const { a, b, ra: r1, rb: r2 } = p;
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
  const l2 = bax * bax + bay * bay + baz * baz;
  const pax = x - a[0], pay = y - a[1], paz = z - a[2];
  if (l2 < 1e-10) {
    if (out) out[0] = 0;
    return Math.hypot(pax, pay, paz) - r1;
  }
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  const yy = pax * bax + pay * bay + paz * baz;
  const zz = yy - l2;
  const qx = pax * l2 - bax * yy, qy = pay * l2 - bay * yy, qz = paz * l2 - baz * yy;
  const x2 = qx * qx + qy * qy + qz * qz;
  const y2 = yy * yy * l2;
  const z2 = zz * zz * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (out) out[0] = Math.min(1, Math.max(0, yy * il2));
  if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1;
}

/** Polynomial smooth minimum (iq). */
export function smin(a: number, b: number, k: number) {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
export function smax(a: number, b: number, k: number) {
  return -smin(-a, -b, k);
}
