import * as THREE from "three";

/* ------------------------------------------------------------------ */
/*  Generic geometry helpers                                           */
/* ------------------------------------------------------------------ */

/** Tube along a curve whose radius tapers from r0 to r1. */
export function taperTube(points: THREE.Vector3[], r0: number, r1: number, segs = 12, radial = 8, cap = true) {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(segs, false);
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const p = curve.getPointAt(t);
    const r = r0 + (r1 - r0) * t;
    const N = frames.normals[i], B = frames.binormals[i];
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      pos.push(p.x + r * (c * N.x + s * B.x), p.y + r * (c * N.y + s * B.y), p.z + r * (c * N.z + s * B.z));
    }
  }
  for (let i = 0; i < segs; i++)
    for (let j = 0; j < radial; j++) {
      const a = i * radial + j, b = i * radial + ((j + 1) % radial), c = (i + 1) * radial + j, d = (i + 1) * radial + ((j + 1) % radial);
      idx.push(a, c, b, b, c, d);
    }
  if (cap) {
    const p0 = curve.getPointAt(0);
    const ci = pos.length / 3;
    pos.push(p0.x, p0.y, p0.z);
    for (let j = 0; j < radial; j++) idx.push(ci, j, (j + 1) % radial);
    const p1 = curve.getPointAt(1);
    const ce = pos.length / 3;
    pos.push(p1.x, p1.y, p1.z);
    const last = segs * radial;
    for (let j = 0; j < radial; j++) idx.push(ce, last + ((j + 1) % radial), last + j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export interface Section {
  x: number;
  y: number;
  w: number; // half width (z)
  h: number; // half height (y)
  /** extra squash of the lower half (0 = ellipse, 1 = flat bottom) */
  flat?: number;
}

/** Loft elliptical cross-sections along +x (beaks, fins with thickness, claws). */
export function loftX(sections: Section[], radial = 14) {
  const pos: number[] = [];
  const idx: number[] = [];
  for (const s of sections)
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const sn = Math.sin(a);
      pos.push(s.x, s.y + s.h * sn * (sn < 0 ? 1 - (s.flat ?? 0) : 1), s.w * Math.cos(a));
    }
  for (let i = 0; i < sections.length - 1; i++)
    for (let j = 0; j < radial; j++) {
      const a = i * radial + j, b = i * radial + ((j + 1) % radial), c = (i + 1) * radial + j, d = (i + 1) * radial + ((j + 1) % radial);
      idx.push(a, b, c, b, d, c);
    }
  const c0 = pos.length / 3;
  pos.push(sections[0].x, sections[0].y, 0);
  for (let j = 0; j < radial; j++) idx.push(c0, (j + 1) % radial, j);
  const c1 = pos.length / 3;
  const last = sections[sections.length - 1];
  pos.push(last.x, last.y, 0);
  const lr = (sections.length - 1) * radial;
  for (let j = 0; j < radial; j++) idx.push(c1, lr + j, lr + ((j + 1) % radial));
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Thin flat shape in the XY plane with a little thickness, from an outline. */
export function slab(outline: [number, number][], thickness: number) {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: true, bevelThickness: thickness * 0.6, bevelSize: thickness * 0.8, bevelSegments: 1, curveSegments: 6 });
  g.translate(0, 0, -thickness / 2);
  g.computeVertexNormals();
  return g;
}

/** Smooth outline helper: sample a closed Catmull-Rom curve through control points. */
export function smoothOutline(pts: [number, number][], samples = 48): [number, number][] {
  const c = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0)), true, "centripetal");
  return c.getSpacedPoints(samples).slice(0, -1).map((p) => [p.x, p.y]);
}

/* ------------------------------------------------------------------ */
/*  Creature parts                                                      */
/* ------------------------------------------------------------------ */

export const LID_OPEN = 1.2;

export type PupilShape = "round" | "slit" | "bar" | "compound";

/** Glossy eye looking along +x, with a separate eyelid that can blink. */
export function makeEye(r: number, iris: THREE.Color, pupil: PupilShape, lidMat: THREE.Material, lo: boolean) {
  const g = new THREE.Group();
  const seg = lo ? 10 : 24;
  if (pupil === "compound") {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, seg), new THREE.MeshStandardMaterial({ color: iris, roughness: 0.25, metalness: 0.3 }));
    g.add(m);
    return { group: g, lid: null as THREE.Object3D | null };
  }
  const ball = new THREE.Mesh(new THREE.SphereGeometry(r, seg, seg), new THREE.MeshPhysicalMaterial({ color: iris, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 }));
  g.add(ball);
  const pupilMesh = new THREE.Mesh(new THREE.SphereGeometry(r * 0.55, seg, seg), new THREE.MeshStandardMaterial({ color: "#050507", roughness: 0.1 }));
  pupilMesh.position.x = r * 0.62;
  pupilMesh.scale.set(0.35, pupil === "bar" ? 0.38 : 1.05, pupil === "slit" ? 0.3 : pupil === "bar" ? 1.15 : 1);
  g.add(pupilMesh);
  if (!lo) {
    const hl = new THREE.Mesh(new THREE.SphereGeometry(r * 0.16, 8, 8), new THREE.MeshBasicMaterial({ color: "#ffffff" }));
    hl.position.set(r * 0.86, r * 0.32, r * 0.22);
    g.add(hl);
  }
  // eyelid: an upper hemisphere shell that rotates down to blink
  let lid: THREE.Object3D | null = null;
  if (!lo) {
    const lidGeo = new THREE.SphereGeometry(r * 1.07, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const lidMesh = new THREE.Mesh(lidGeo, lidMat);
    lidMesh.rotation.z = -Math.PI * 0.5; // dome faces forward = closed
    const pivot = new THREE.Group();
    pivot.add(lidMesh);
    pivot.rotation.z = LID_OPEN; // open: rolled up over the top of the eye
    g.add(pivot);
    lid = pivot;
  }
  return { group: g, lid };
}

/** Cupped ear standing along +y, open face toward +x. uv.y runs base→tip. */
export function earGeometry(h: number, w: number, type: string, depth: number, segs = 10) {
  const cols = 9;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const v = i / segs;
    let half: number;
    if (type === "pointed") half = w * 0.5 * Math.pow(1 - v, 0.85) * (1 + 0.55 * v * (1 - v));
    else if (type === "round") half = w * 0.5 * Math.sqrt(Math.max(0, 1 - Math.pow((v - 0.42) / 0.58, 2)));
    else half = w * 0.5 * Math.sin(Math.PI * (0.12 + v * 0.86)) * (1 - v * 0.15);
    for (let j = 0; j <= cols; j++) {
      const u = (j / cols) * 2 - 1;
      const cup = -depth * (1 - u * u) * (0.35 + Math.sin(Math.PI * v) * 0.65) * w;
      pos.push(cup, v * h, u * half);
      uv.push(j / cols, v);
    }
  }
  for (let i = 0; i < segs; i++)
    for (let j = 0; j < cols; j++) {
      const a = i * (cols + 1) + j, b = a + 1, c = a + cols + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Upper + lower mandible along +x. hook bends the tip down (raptors, parrots), duck flattens it. */
export function beakGeometry(len: number, w: number, h: number, hook: number, duck: number) {
  const n = 10;
  const upper: Section[] = [], lower: Section[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const taper = duck > 0.5 ? 1 - t * 0.35 - Math.pow(t, 6) * 0.5 : Math.pow(1 - t, 0.75);
    const yc = -hook * len * 0.42 * Math.pow(t, 2.6) + (duck > 0.5 ? -len * 0.04 * t : 0);
    upper.push({ x: t * len, y: yc + h * 0.05, w: Math.max(0.002, w * taper), h: Math.max(0.002, h * (duck > 0.5 ? 0.35 : 0.62) * Math.pow(1 - t, duck > 0.5 ? 0.3 : 0.9)), flat: 0.85 });
    if (t <= 0.86) lower.push({ x: t * len * 0.92, y: -h * 0.18 - t * len * (duck > 0.5 ? 0.02 : 0.05), w: Math.max(0.002, w * 0.9 * taper), h: Math.max(0.002, h * 0.3 * (1 - t)), flat: 0 });
  }
  return { upper: loftX(upper, 14), lower: loftX(lower, 12) };
}

/** A single feather / leaf blade pointing along +x in the XZ plane, with tip colour in vertex colours. */
export function featherGeometry(len: number, width: number, base: THREE.Color, tip: THREE.Color, tipAmount: number) {
  const outline = smoothOutline(
    [
      [0, 0],
      [len * 0.15, width * 0.42],
      [len * 0.7, width * 0.5],
      [len, width * 0.12],
      [len * 0.98, -width * 0.1],
      [len * 0.6, -width * 0.42],
      [len * 0.12, -width * 0.35],
    ],
    20,
  );
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ShapeGeometry(shape, 4);
  g.rotateX(-Math.PI / 2); // into XZ
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getX(i) / len;
    c.copy(base).lerp(tip, Math.min(1, Math.max(0, (t - (1 - tipAmount)) / Math.max(0.05, tipAmount))));
    // subtle shaft darkening down the middle
    const shaft = Math.abs(pos.getZ(i)) < width * 0.05 ? 0.85 : 1;
    col.set([c.r * shaft, c.g * shaft, c.b * shaft], i * 3);
    // gentle camber so feathers aren't paper-flat
    pos.setY(i, Math.sin(t * Math.PI) * width * 0.12 - Math.pow(pos.getZ(i) / width, 2) * width * 0.08);
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** Fish tail fin (forked) / whale fluke / generic fin outline, in the XY plane pointing -x. */
export function tailFinOutline(kind: "forked" | "shark" | "fluke" | "round", s: number): [number, number][] {
  switch (kind) {
    case "shark":
      return smoothOutline([[0, 0.08 * s], [-0.45 * s, 0.85 * s], [-0.62 * s, 0.95 * s], [-0.42 * s, 0.3 * s], [-0.3 * s, 0], [-0.5 * s, -0.48 * s], [-0.38 * s, -0.5 * s], [0, -0.08 * s]], 40);
    case "fluke":
      return smoothOutline([[0.02 * s, 0], [-0.2 * s, 0.32 * s], [-0.48 * s, 0.62 * s], [-0.55 * s, 0.5 * s], [-0.36 * s, 0.05 * s], [-0.36 * s, -0.05 * s], [-0.55 * s, -0.5 * s], [-0.48 * s, -0.62 * s], [-0.2 * s, -0.32 * s]], 40);
    case "round":
      return smoothOutline([[0, 0.1 * s], [-0.35 * s, 0.45 * s], [-0.7 * s, 0.3 * s], [-0.75 * s, 0], [-0.7 * s, -0.3 * s], [-0.35 * s, -0.45 * s], [0, -0.1 * s]], 40);
    default:
      return smoothOutline([[0.02 * s, 0.1 * s], [-0.3 * s, 0.5 * s], [-0.62 * s, 0.72 * s], [-0.5 * s, 0.25 * s], [-0.36 * s, 0], [-0.5 * s, -0.25 * s], [-0.62 * s, -0.72 * s], [-0.3 * s, -0.5 * s], [0.02 * s, -0.1 * s]], 40);
  }
}

/** Fin outline in the XY plane rising from y=0, sweeping back toward -x. */
export function finOutline(height: number, length: number, sweep: number, kind: "triangle" | "long" | "round"): [number, number][] {
  if (kind === "long")
    return smoothOutline([[length * 0.5, 0], [length * 0.38, height * 0.85], [0, height], [-length * 0.4, height * 0.75], [-length * 0.5, 0]], 40);
  if (kind === "round")
    return smoothOutline([[length * 0.4, 0], [length * 0.2, height * 0.8], [-length * 0.2, height], [-length * 0.55, height * 0.5], [-length * 0.4, 0]], 40);
  return smoothOutline([[length * 0.5, 0], [length * 0.1, height * 0.55], [-sweep * length, height], [-length * 0.25 - sweep * length * 0.6, height * 0.92], [-length * 0.35, height * 0.25], [-length * 0.5, 0]], 40);
}
