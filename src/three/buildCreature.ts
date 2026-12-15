import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { mixColor, type Genome } from "@/lib/genome";
import { createFurMaterial, createSkinMaterial, makeSkinUniforms, setRegions, type SkinUniforms } from "./skinMaterial";
import { add, layoutCreature, lerp3, mul, norm, smooth, sub } from "./creature/anatomy";
import { meshSkin } from "./creature/mesher";
import { beakGeometry, earGeometry, featherGeometry, finOutline, LID_OPEN, makeEye, slab, smoothOutline, tailFinOutline, taperTube, type PupilShape } from "./creature/parts";
import type { V3 } from "./creature/sdf";

export interface CreatureRig {
  group: THREE.Group;
  uniforms: SkinUniforms;
  /** Advance animation. `move` 0..1 = how fast it is walking. */
  animate: (time: number, move?: number) => void;
  /** Height of the creature's bounding box, for camera framing. */
  height: number;
  length: number;
  dispose: () => void;
}

export interface BuildOptions {
  /** high: lab close-ups · mid: morph frames · low: crowds in the open world */
  lod?: "high" | "mid" | "low";
  /** Kept for callers of the old builder; markings now always live in bind space. */
  local?: boolean;
}

const RES = { high: 92, mid: 58, low: 38 } as const;
const X1 = new THREE.Vector3(1, 0, 0);
const v3 = (p: V3) => new THREE.Vector3(p[0], p[1], p[2]);
const mirrorZ = (p: V3): V3 => [p[0], p[1], -p[2]];
const SIDE: V3 = [0, 0, 1];

/** Matrix whose x axis is `x`, y axis is as close to `y` as possible, placed at `o`. */
function frame(o: V3, x: V3, y: V3) {
  const X = v3(x).normalize();
  const Z = X.clone().cross(v3(y)).normalize();
  const Y = Z.clone().cross(X).normalize();
  return new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(o[0], o[1], o[2]);
}

/* ------------------------------------------------------------------ */
/*  Builder                                                            */
/* ------------------------------------------------------------------ */

export function buildCreature(g: Genome, opts: BuildOptions = {}): CreatureRig {
  const lod = opts.lod ?? "high";
  const hi = lod === "high";
  const lo = lod === "low";
  const A = layoutCreature(g, RES[lod]);
  const { hr, head, kind } = A;
  const feathers = g.covering === "feathers";
  const chitin = g.covering === "chitin";

  /* ---------------- materials ---------------- */
  const uniforms = makeSkinUniforms(g);
  const owned: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(x: T) => (owned.push(x), x);
  const skin = own(createSkinMaterial(g, uniforms));
  const skinDouble = own(createSkinMaterial(g, uniforms));
  skinDouble.side = THREE.DoubleSide;
  if (kind === "jelly") {
    for (const m of [skin, skinDouble]) {
      m.transparent = true;
      m.opacity = 0.72;
    }
  }
  const plain = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) => own(new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...extra }));
  const darkSecondary = mixColor(g.secondary, "#000000", 0.35);
  const hornMat = plain(mixColor("#e9e0c8", g.secondary, 0.35), { roughness: 0.4 });
  const ivory = plain(mixColor("#f1ead6", g.secondary, 0.08), { roughness: 0.3 });
  const beakMat = plain(feathers && g.diet > 0.75 ? "#e2b23a" : mixColor("#e3a63a", g.secondary, 0.45), { roughness: 0.32 });
  const hoofMat = plain(mixColor("#2a2420", g.secondary, 0.2), { roughness: 0.55 });
  const scaleLegMat = plain(feathers ? mixColor("#c9a35a", g.secondary, 0.35) : mixColor(g.primary, g.secondary, 0.5), { roughness: chitin ? 0.3 : 0.55, metalness: chitin ? 0.15 : 0 });
  const lidMat = plain((g.hood ?? 0) > 0.5 ? g.accent : g.primary, { roughness: 0.8 });
  const noseMat = plain(g.snoutLength < 0.3 && g.covering === "fur" && g.diet > 0.5 ? "#c98a8a" : "#1b1515", { roughness: 0.22 });
  const innerEarMat = plain(mixColor(g.belly, "#d99a9a", 0.45), { roughness: 0.85, side: THREE.DoubleSide });
  const tuftMat = plain(mixColor(g.accent ?? g.secondary, "#000000", 0.15), { roughness: 1 });
  const glowMat = plain("#c8ffe8", { emissive: "#9fffd5", emissiveIntensity: 2.2 * Math.max(0.3, g.glow) });
  const finMat = plain(mixColor(g.primary, g.secondary, 0.4), { side: THREE.DoubleSide, transparent: true, opacity: 0.9, roughness: 0.45 });
  const membraneMat = plain(mixColor(g.primary, darkSecondary, 0.5), { side: THREE.DoubleSide, roughness: 0.7, transparent: true, opacity: 0.94 });
  const insectWingMat = own(new THREE.MeshPhysicalMaterial({ color: "#dff4ff", roughness: 0.1, transparent: true, opacity: 0.32, side: THREE.DoubleSide, iridescence: 1, iridescenceIOR: 1.6, depthWrite: false }));
  const featherMat = own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }));

  /* ---------------- skin mesh + skeleton ---------------- */
  const root = new THREE.Group();
  root.name = "creature";
  const body = new THREE.Group();
  root.add(body);

  const bones = A.bones.map((b) => Object.assign(new THREE.Bone(), { name: b.name }));
  A.bones.forEach((b, i) => {
    const p = b.parent >= 0 ? A.bones[b.parent].pos : ([0, 0, 0] as V3);
    bones[i].position.set(b.pos[0] - p[0], b.pos[1] - p[1], b.pos[2] - p[2]);
    if (b.parent >= 0) bones[b.parent].add(bones[i]);
  });
  body.add(bones[0]);
  const skeleton = new THREE.Skeleton(bones);

  const sm = meshSkin(A.prims, RES[lod]);
  const geo = own(new THREE.BufferGeometry());
  geo.setAttribute("position", new THREE.BufferAttribute(sm.position, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(sm.normal, 3));
  geo.setIndex(new THREE.BufferAttribute(sm.index, 1));
  geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(sm.skinIndex, 4));
  geo.setAttribute("skinWeight", new THREE.BufferAttribute(sm.skinWeight, 4));
  geo.setAttribute("aReg0", new THREE.BufferAttribute(sm.reg0, 4));
  geo.setAttribute("aReg1", new THREE.BufferAttribute(sm.reg1, 4));
  geo.setAttribute("aReg2", new THREE.BufferAttribute(sm.reg2, 3));
  const skinMesh = new THREE.SkinnedMesh(geo, skin);
  skinMesh.castShadow = true;
  skinMesh.receiveShadow = hi;
  skinMesh.frustumCulled = false;
  body.add(skinMesh);
  body.updateMatrixWorld(true);
  skinMesh.bind(skeleton);

  if (hi && g.covering === "fur" && g.furLength > 0.06) {
    const layers = 7;
    const furLen = (0.006 + g.furLength * 0.04) * (0.8 + A.W * 0.6);
    for (let i = 1; i <= layers; i++) {
      const fur = new THREE.SkinnedMesh(geo, own(createFurMaterial(uniforms, (furLen * i) / layers, i / (layers + 1))));
      fur.frustumCulled = false;
      body.add(fur);
      fur.bind(skeleton, skinMesh.bindMatrix);
    }
  }

  /* ---------------- attaching parts to bones ---------------- */
  const holders = new Map<number, THREE.Group>();
  /** A group on `bone` whose local space is creature (bind) space. */
  const holder = (bone: number) => {
    let h = holders.get(bone);
    if (!h) {
      h = new THREE.Group();
      const p = A.bones[bone].pos;
      h.position.set(-p[0], -p[1], -p[2]);
      bones[bone].add(h);
      holders.set(bone, h);
    }
    return h;
  };
  /** A rotatable pivot at bind-space point `p` on `bone`; returns the pivot and a child in bind space. */
  const pivotAt = (bone: number, p: V3, mirror = false) => {
    const pv = new THREE.Group();
    pv.position.set(p[0], p[1], p[2]);
    const inner = new THREE.Group();
    inner.position.set(-p[0], -p[1], -p[2]);
    pv.add(inner);
    if (mirror) {
      const m = new THREE.Group();
      m.scale.z = -1;
      m.add(pv);
      holder(bone).add(m);
    } else holder(bone).add(pv);
    return { pivot: pv, inner };
  };
  const put = (geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D, shadow = true) => {
    own(geometry);
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = shadow;
    parent.add(m);
    return m;
  };
  /** Add a right-side part and its mirror image on the left. */
  const putPair = (geometry: THREE.BufferGeometry, material: THREE.Material, bone: number) => {
    put(geometry, material, holder(bone));
    const m = new THREE.Group();
    m.scale.z = -1;
    holder(bone).add(m);
    const left = new THREE.Mesh(geometry, material);
    left.castShadow = true;
    m.add(left);
  };
  const tube = (pts: V3[], r0: number, r1: number, segs = 10, radial = 8) => taperTube(pts.map(v3), r0, r1, lo ? Math.max(3, segs >> 1) : segs, lo ? 5 : radial);
  const ell = (r: V3, seg = 16) => new THREE.SphereGeometry(1, lo ? 8 : seg, lo ? 6 : Math.round(seg * 0.7)).scale(r[0], r[1], r[2]);

  const { f, u, c: hc } = head;
  const hb = head.bone;
  const mw = 0.72 + g.muzzleWidth * 0.55;

  /* ---------------- eyes ---------------- */
  const lids: THREE.Object3D[] = [];
  const iris = new THREE.Color(
    chitin ? "#141416" : feathers && g.diet > 0.75 ? "#e6b422" : g.diet > 0.6 && g.nocturnal > 0.45 && !feathers ? "#c8b540" : (g.covering === "scales" || g.covering === "skin") && g.diet > 0.5 ? "#b9a04a" : "#2b1d14",
  );
  const pupil: PupilShape = chitin ? "compound" : g.diet > 0.6 && g.nocturnal > 0.45 && !feathers ? "slit" : g.diet < 0.2 && g.covering === "fur" && g.legLength > 0.4 ? "bar" : "round";
  if (g.eyeSize > 0.01 && kind !== "jelly") {
    const r = A.eyes.r * (chitin ? 1.25 : 1);
    for (const s of [1, -1]) {
      const e = makeEye(r, iris, pupil, lidMat, lo);
      own({ dispose: () => e.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose()) });
      const p = s > 0 ? A.eyes.pos : mirrorZ(A.eyes.pos);
      const d = s > 0 ? A.eyes.dir : mirrorZ(A.eyes.dir);
      e.group.position.set(...p);
      e.group.quaternion.setFromUnitVectors(X1, v3(d).normalize());
      holder(hb).add(e.group);
      if (e.lid) lids.push(e.lid);
    }
    uniforms.uEye.value.set(...A.eyes.pos);
    uniforms.uEyeR.value = A.eyes.r;
  }

  /* ---------------- nose ---------------- */
  const furOrSkin = g.covering === "fur" || g.covering === "skin";
  if (furOrSkin && head.snoutLen > hr * 0.05 && head.beak < 0.35 && g.trunk < 0.2 && kind === "quad" && g.aquatic < 0.75) {
    const n = add(head.muzzleTip, add(mul(f, head.tipR * 0.72), mul(u, head.tipR * 0.18)));
    const geo = ell([head.tipR * 0.32, head.tipR * 0.28, head.tipR * 0.46 * mw]);
    geo.applyMatrix4(frame(n, f, u));
    put(geo, noseMat, holder(hb));
  }

  /* ---------------- ears ---------------- */
  const earPivots: { pivot: THREE.Group; s: number }[] = [];
  if (A.ears) {
    const { h, w } = A.ears;
    let base = A.ears.base;
    let up: V3, face: V3, depth: number;
    const big = g.earSize > 0.75 && g.earType === "floppy";
    switch (g.earType) {
      case "round":
        if (A.legs.some((l) => l.arm)) {
          // primates: ears on the sides of the head
          base = add(hc, add(mul(SIDE, hr * 0.9), add(mul(u, hr * 0.08), mul(f, -hr * 0.1))));
          up = norm(add(u, mul(SIDE, 0.25)));
          face = norm(add(SIDE, mul(f, 0.5)));
          depth = 0.3;
          break;
        }
        up = norm(add(u, mul(SIDE, 0.55)));
        face = norm(add(f, mul(SIDE, 0.25)));
        depth = 0.3;
        break;
      case "long":
        up = norm(add(add(u, mul(SIDE, 0.18)), mul(f, -0.42)));
        face = norm(add(f, mul(SIDE, 0.6)));
        depth = 0.35;
        break;
      case "floppy":
        base = add(hc, add(mul(SIDE, hr * (big ? 0.95 : 0.92)), add(mul(u, hr * (big ? 0.55 : 0.3)), mul(f, -hr * (big ? 0.55 : 0.12)))));
        up = norm(add(add(mul(u, -0.85), mul(SIDE, big ? 0.15 : 0.4)), mul(f, -0.25)));
        face = norm(add(SIDE, mul(f, big ? -0.1 : 0.25)));
        depth = big ? 0.05 : 0.12;
        break;
      default:
        up = norm(add(add(u, mul(SIDE, 0.3)), mul(f, -0.08)));
        face = norm(add(f, mul(SIDE, 0.4)));
        depth = 0.38;
    }
    const scale = big ? 1.45 : 1;
    // the ear's open face points along `face`; its length runs along `up`
    const m = frame(base, face, up);
    for (const s of [1, -1]) {
      const { pivot, inner } = pivotAt(hb, base, s < 0);
      const outer = earGeometry(h * scale, w * scale * (big ? 1.7 : 1), g.earType === "floppy" ? "round" : g.earType, depth, lo ? 5 : 10);
      // ear colour runs base → tip
      const uv = outer.attributes.uv;
      const ew = new Float32Array(uv.count * 3);
      for (let i = 0; i < uv.count; i++) ew[i * 3 + 2] = uv.getY(i);
      setRegions(outer, [0, 0, 0, 0], [1, 0, 0, 0]);
      outer.setAttribute("aReg2", new THREE.BufferAttribute(ew, 3));
      outer.applyMatrix4(m);
      put(outer, skinDouble, inner);
      if (g.earType !== "floppy" && !lo && g.covering === "fur") {
        const inn = earGeometry(h * 0.78, w * 0.62, g.earType, depth * 0.9, 8);
        inn.translate(0.006 + w * 0.04, h * 0.06, 0);
        inn.applyMatrix4(m);
        put(inn, innerEarMat, inner, false);
      }
      earPivots.push({ pivot, s });
    }
  }

  /* ---------------- beak ---------------- */
  if (head.beak > 0.01) {
    const b = head.beak;
    const len = hr * (0.5 + g.snoutLength * 2.3) * (0.4 + 0.6 * b);
    const w = hr * 0.3 * (0.7 + g.muzzleWidth * 0.9) * (0.6 + 0.4 * b);
    const h = hr * 0.44 * (0.6 + 0.4 * b);
    // raptors and parrots (short, deep seed-cracking beaks) have hooked tips
    const hook = Math.max(smooth(0.62, 0.9, g.diet), g.diet < 0.25 && g.snoutLength < 0.3 ? 0.9 : 0) * (feathers ? 1 : 0.4);
    const duck = smooth(0.62, 0.82, g.muzzleWidth);
    const { upper, lower } = beakGeometry(len, w, h, hook, duck);
    const m = frame(add(head.beakBase, mul(f, -hr * 0.18)), norm(add(f, mul(u, -0.12))), u);
    upper.applyMatrix4(m);
    lower.applyMatrix4(m);
    put(upper, beakMat, holder(hb)).name = "beak";
    put(lower, beakMat, holder(hb)).name = "beak";
  }

  /* ---------------- horns ---------------- */
  if (g.hornLength > 0.04 && kind !== "jelly") {
    const hl = g.hornLength * hr * 3.1;
    const hR = hr * 0.15 * (0.55 + g.hornLength * 0.6);
    const pair = (pts: V3[], r0: number, r1: number, mat: THREE.Material = hornMat) => {
      put(tube(pts, r0, r1, 14, 9), mat, holder(hb)).name = "horn";
      put(tube(pts.map(mirrorZ), r0, r1, 14, 9), mat, holder(hb)).name = "horn";
    };
    switch (g.hornType) {
      case "pair": {
        const b0 = add(hc, add(mul(u, hr * 0.78), add(mul(SIDE, hr * 0.4), mul(f, -hr * 0.12))));
        pair([b0, add(b0, add(mul(SIDE, hl * 0.45), mul(u, hl * 0.2))), add(b0, add(mul(SIDE, hl * 0.62), add(mul(u, hl * 0.6), mul(f, hl * 0.12)))), add(b0, add(mul(SIDE, hl * 0.5), add(mul(u, hl * 0.95), mul(f, hl * 0.25))))], hR, hR * 0.12);
        break;
      }
      case "single": {
        let pts: V3[];
        let r = hR * 1.5;
        if (g.aquatic > 0.7) {
          // narwhal tusk-horn straight out of the face
          const b0 = head.snoutLen > hr * 0.1 ? head.muzzleTip : add(hc, mul(f, hr * 0.9));
          pts = [b0, add(b0, mul(f, hl * 0.6)), add(b0, add(mul(f, hl * 1.3), mul(u, hl * 0.05)))];
          r = hR * 0.75;
        } else if (head.beak > 0.3) {
          // a casque riding on top of the beak, so beak and horn are both visible
          const b0 = add(head.beakBase, add(mul(u, hr * 0.32), mul(f, -hr * 0.1)));
          pts = [b0, add(b0, add(mul(f, hl * 0.3), mul(u, hl * 0.35))), add(b0, add(mul(f, hl * 0.42), mul(u, hl * 0.7)))];
        } else {
          // rhino horn on the bridge of the nose
          const onSnout = head.snoutLen > hr * 0.2;
          if (chitin) {
            // rhinoceros / Hercules beetle: a long horn sweeping forward off the head
            const b0 = add(hc, add(mul(u, hr * 0.6), mul(f, hr * 0.5)));
            const L2 = hl * 1.3;
            put(tube([b0, add(b0, add(mul(f, L2 * 0.55), mul(u, L2 * 0.35))), add(b0, add(mul(f, L2), mul(u, L2 * 0.2)))], hR * 2.6, hR * 0.5, 12, 8), plain(mixColor(g.primary, "#000000", 0.4), { roughness: 0.25 }), holder(hb)).name = "horn";
            break;
          }
          const b0 = onSnout ? add(lerp3(head.muzzleBase, head.muzzleTip, 0.62), mul(u, head.tipR * 0.85 * mw)) : add(hc, add(mul(u, hr * 0.82), mul(f, hr * 0.3)));
          pts = [b0, add(b0, add(mul(u, hl * 0.5), mul(f, hl * 0.18))), add(b0, add(mul(u, hl * 0.95), mul(f, -hl * 0.02)))];
        }
        put(tube(pts, r, hR * 0.08, 12, 10), hornMat, holder(hb)).name = "horn";
        break;
      }
      case "antlers": {
        const b0 = add(hc, add(mul(u, hr * 0.82), add(mul(SIDE, hr * 0.32), mul(f, -hr * 0.2))));
        const b1 = add(b0, add(mul(u, hl * 0.5), add(mul(SIDE, hl * 0.35), mul(f, -hl * 0.22))));
        const b2 = add(b0, add(mul(u, hl * 1.05), add(mul(SIDE, hl * 0.62), mul(f, -hl * 0.2))));
        pair([b0, b1, b2], hR * 0.85, hR * 0.2);
        for (const [from, k] of [[lerp3(b0, b1, 0.35), 0.45], [b1, 0.4], [lerp3(b1, b2, 0.55), 0.32], [b2, 0.28]] as [V3, number][])
          pair([from, add(from, add(mul(u, hl * k * 0.75), add(mul(f, hl * k * 0.55), mul(SIDE, hl * k * 0.08))))], hR * 0.42, hR * 0.12);
        break;
      }
      case "spiral": {
        const b0 = add(hc, add(mul(u, hr * 0.72), add(mul(SIDE, hr * 0.42), mul(f, -hr * 0.05))));
        const pts: V3[] = [];
        for (let i = 0; i <= 14; i++) {
          const t = i / 14;
          const a = t * Math.PI * 1.6;
          const rr = hr * (0.25 + t * 0.45) * (0.6 + g.hornLength * 0.7);
          pts.push(add(b0, add(mul(u, Math.sin(a) * rr), add(mul(f, (Math.cos(a) - 1) * rr), mul(SIDE, t * hl * 0.32)))));
        }
        pair(pts, hR * 1.25, hR * 0.25);
        break;
      }
    }
  }

  /* ---------------- tusks ---------------- */
  if (g.tuskLength > 0.05 && head.snoutLen > 0) {
    const tl = g.tuskLength * hr * 3;
    const b0 = add(lerp3(head.muzzleBase, head.muzzleTip, 0.3), add(mul(u, -head.tipR * 0.55), mul(SIDE, head.tipR * 0.75 * mw)));
    const pts: V3[] =
      g.aquatic > 0.6
        ? [b0, add(b0, add(mul(u, -tl * 0.55), mul(f, tl * 0.08))), add(b0, add(mul(u, -tl), mul(f, -tl * 0.02)))]
        : [b0, add(b0, add(mul(f, tl * 0.45), add(mul(u, -tl * 0.35), mul(SIDE, tl * 0.05)))), add(b0, add(mul(f, tl * 0.92), add(mul(u, tl * 0.02), mul(SIDE, tl * 0.12))))];
    const r0 = hr * 0.08 + g.tuskLength * hr * 0.07;
    put(tube(pts, r0, r0 * 0.2), ivory, holder(hb)).name = "tusk";
    put(tube(pts.map(mirrorZ), r0, r0 * 0.2), ivory, holder(hb));
  }

  /* ---------------- trunk tip / mandibles / antennae / whiskers ---------------- */
  if (g.mandibles > 0.05) {
    const big = g.mandibles > 0.75 && g.shell > 0.3;
    const ml = g.mandibles * hr * (big ? 2.6 : 1.6);
    const pinMat = plain(mixColor(g.primary, "#000000", 0.3), { roughness: 0.3 });
    const b0 = add(hc, add(mul(f, hr * 0.82), add(mul(u, -hr * 0.25), mul(SIDE, hr * 0.3))));
    const pts: V3[] = [b0, add(b0, add(mul(f, ml * 0.55), mul(SIDE, ml * 0.3))), add(b0, add(mul(f, ml), mul(SIDE, -ml * 0.08)))];
    const r0 = hr * 0.11 * (0.6 + g.mandibles * 0.6);
    put(tube(pts, r0, r0 * 0.25), pinMat, holder(hb));
    put(tube(pts.map(mirrorZ), r0, r0 * 0.25), pinMat, holder(hb));
  }
  if (g.antennae > 0.05) {
    const al = g.antennae * hr * 4.5;
    const lure = g.glow > 0.5 && !chitin;
    for (const s of lure ? [0] : [1, -1]) {
      const b0 = add(hc, add(mul(u, hr * 0.7), add(mul(f, hr * 0.4), mul(SIDE, s * hr * 0.22))));
      const end = add(b0, add(mul(f, al * 0.75), add(mul(u, al * (lure ? 0.15 : 0.45)), mul(SIDE, s * al * 0.4))));
      const mid = add(b0, add(mul(f, al * 0.25), add(mul(u, al * 0.55), mul(SIDE, s * al * 0.15))));
      put(tube([b0, mid, end], hr * 0.05, hr * 0.018, 10, 5), lure ? skin : scaleLegMat, holder(hb), false);
      if (lure) {
        const gg = ell([hr * 0.15, hr * 0.15, hr * 0.15], 12);
        gg.translate(...end);
        put(gg, glowMat, holder(hb), false);
      }
    }
  }
  if (hi && g.covering === "fur" && head.beak < 0.3 && g.trunk < 0.2 && head.snoutLen > 0 && head.snoutLen < hr * 1.7 && kind === "quad" && !A.legs.some((l) => l.arm)) {
    const pts: number[] = [];
    const pad = add(head.muzzleTip, add(mul(f, -head.tipR * 0.25), add(mul(u, -head.tipR * 0.15), mul(SIDE, head.tipR * 0.75 * mw))));
    const wl = hr * (0.9 + g.snoutLength * 0.3);
    for (const s of [1, -1])
      for (let i = 0; i < 4; i++) {
        const a = -0.35 + i * 0.22;
        const p = s > 0 ? pad : mirrorZ(pad);
        const d = norm(add(add(mul(SIDE, s), mul(f, -0.15)), mul(u, a)));
        pts.push(...p, ...add(p, mul(d, wl)));
      }
    const wg = own(new THREE.BufferGeometry());
    wg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    holder(hb).add(new THREE.LineSegments(wg, own(new THREE.LineBasicMaterial({ color: "#f5f0e6", transparent: true, opacity: 0.7 }))));
  }

  /* ---------------- crest ---------------- */
  if (g.crest > 0.05 && kind !== "jelly") {
    const top = add(hc, add(mul(u, hr * 0.8), mul(f, hr * 0.05)));
    if (feathers) {
      const n = lo ? 4 : 7;
      const parts: THREE.BufferGeometry[] = [];
      for (let i = 0; i < n; i++) {
        const a = 0.35 + (i / (n - 1)) * 1.25; // from up-forward to back
        const len = hr * (0.5 + g.crest * 1.9) * (1 - Math.abs(i / (n - 1) - 0.45) * 0.4);
        const fg = featherGeometry(len, len * 0.22, new THREE.Color(g.primary), new THREE.Color(g.accent ?? g.secondary), 0.35);
        const dir = norm(add(mul(u, Math.sin(a)), mul(f, Math.cos(a))));
        fg.applyMatrix4(frame(add(top, mul(f, -hr * 0.1 * i / n)), dir, SIDE));
        parts.push(fg);
      }
      const merged = mergeGeometries(parts);
      parts.forEach((p) => p.dispose());
      if (merged) put(merged, featherMat, holder(hb));
    } else {
      const ch = hr * g.crest * 1.3;
      const outline = smoothOutline([[hr * 0.55, 0], [hr * 0.2, ch * 0.8], [-hr * 0.35, ch], [-hr * 0.8, ch * 0.4], [-hr * 0.9, 0]], 30);
      const cg = setRegions(slab(outline, hr * 0.06), [0, 0, 0, 0], [1, 0, 0, 0]);
      cg.applyMatrix4(frame(add(hc, mul(u, hr * 0.6)), f, u));
      put(cg, skinDouble, holder(hb));
    }
  }

  /* ---------------- legs: feet, hooves, thin legs ---------------- */
  for (const leg of A.legs) {
    const [j0, j1, j2, j3] = leg.joints;
    const r = leg.radius;
    if (leg.thin) {
      const mat = feathers && !leg.arm ? scaleLegMat : skin;
      const t0 = tube([j0, lerp3(j0, j1, 0.5), j1], r * 1.05, r * 0.85, 4, 7);
      const t1 = tube([j1, lerp3(j1, j2, 0.5), j2], r * 0.85, r * 0.65, 4, 7);
      const t2 = tube([j2, lerp3(j2, j3, 0.5), j3], r * 0.65, r * 0.4, 4, 7);
      if (mat === skin) [t0, t1, t2].forEach((t, k) => setRegions(t, [1, [0.8, 0.45, 0.12][k], 0, 0]));
      put(t0, mat, holder(leg.bones[0]));
      put(t1, mat, holder(leg.bones[1]));
      put(t2, mat, holder(leg.bones[2]));
    }
    if (leg.foot === "bird") {
      const tl = 0.06 + g.legLength * 0.12 + A.W * 0.15;
      const toes: V3[] = [
        [1, 0, 0],
        [0.82, 0, 0.55],
        [0.82, 0, -0.55],
        [-0.8, 0, 0],
      ];
      for (const d of toes) {
        const end = add(j3, add(mul(norm(d), tl * (d[0] < 0 ? 0.45 : 1)), [0, -0.005, 0]));
        put(tube([add(j3, [0, r * 0.5, 0]), lerp3(j3, end, 0.5), end], r * 0.55, r * 0.25, 4, 6), scaleLegMat, holder(leg.bones[2]));
      }
    } else if (leg.foot === "hoof") {
      const hg = new THREE.CylinderGeometry(r * 0.78, r * 0.95, r * 1.1, lo ? 8 : 14).translate(j3[0] + r * 0.1, r * 0.55, j3[2]);
      put(hg, hoofMat, holder(leg.bones[2]));
    } else if (leg.foot === "pillar" && !lo) {
      for (const a of [-0.6, 0, 0.6]) {
        const ng = ell([r * 0.28, r * 0.24, r * 0.22], 10);
        ng.translate(j3[0] + Math.cos(a) * r * 1.3, r * 0.28, j3[2] + Math.sin(a) * r * 1.2);
        put(ng, ivory, holder(leg.bones[2]), false);
      }
    } else if (leg.foot === "reptile" && !lo) {
      for (const a of [-0.7, -0.2, 0.3, 0.8]) {
        const tip: V3 = add(j3, [Math.cos(a) * r * 2.1, r * 0.12, Math.sin(a) * r * 2.1 * leg.side]);
        put(tube([add(j3, [Math.cos(a) * r * 0.9, r * 0.35, Math.sin(a) * r * 0.9 * leg.side]), tip], r * 0.28, r * 0.08, 3, 6), hoofMat, holder(leg.bones[2]), false);
      }
    } else if (leg.foot === "claw") {
      // crab / scorpion pincer
      const cs = hr * (1 + g.mandibles * 1.4);
      const cg = ell([cs * 0.75, cs * 0.42, cs * 0.38], 14);
      const dir = norm(sub(j3, j1));
      cg.applyMatrix4(frame(add(j3, [0, cs * 0.35, 0]), add(dir, [0.6, 0.4, 0]), [0, 1, 0]));
      const fingers = [0.25, -0.25].map((dy) => {
        const base = add(j3, add([cs * 0.55, cs * 0.35 + dy * cs * 0.6, 0], [0, 0, 0]));
        return tube([base, add(base, [cs * 0.55, dy * cs * 0.2, 0]), add(base, [cs * 0.95, -dy * cs * 0.15, 0])], cs * 0.2, cs * 0.05, 5, 6);
      });
      put(cg, skin, holder(leg.bones[2]));
      setRegions(cg);
      for (const fg of fingers) put(setRegions(fg), skin, holder(leg.bones[2]));
    }
  }

  /* ---------------- tail tips & fins ---------------- */
  const tail = A.tail;
  const lastTail = tail.bones[tail.bones.length - 1] ?? A.spine.bones[0];
  const ts = (0.1 + g.tailThickness * 0.3 + A.W * 0.35) * (0.7 + g.tailLength * 0.5);
  if (tail.bones.length && g.tailLength > 0.03) {
    const tip = tail.tip;
    const back = tail.tipDir;
    const birdTail = feathers && (g.tailType === "fan" || g.tailType === "normal");
    if (birdTail) {
      const fan = g.tailType === "fan";
      const display = fan && g.tailLength > 0.82;
      const n = lo ? 5 : display ? 17 : 9;
      const parts: THREE.BufferGeometry[] = [];
      const len = (0.18 + g.tailLength * (display ? 1.3 : 0.7)) * (0.55 + A.W);
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1) - 0.5;
        let dir: V3;
        if (display) {
          const a = Math.PI * (0.5 + t * 0.85);
          dir = norm(add(add(mul(SIDE, Math.cos(a)), [0, Math.sin(a), 0]), [-0.35, 0, 0]));
        } else dir = norm(add(add(back, mul(SIDE, t * (fan ? 1.6 : 0.8))), [0, 0.12, 0]));
        const l = len * (1 - Math.abs(t) * (display ? 0.15 : 0.45));
        const fg = featherGeometry(l, l * (display ? 0.3 : 0.24), new THREE.Color(g.primary), new THREE.Color(g.accent ?? g.secondary), display ? 0.25 : 0.4);
        fg.applyMatrix4(frame(add(tip, [0, i * 0.0008, 0]), dir, display ? [1, 0, 0] : [0, 1, 0]));
        parts.push(fg);
      }
      const merged = mergeGeometries(parts);
      parts.forEach((p) => p.dispose());
      if (merged) put(merged, featherMat, holder(lastTail));
    } else
      switch (g.tailType) {
        case "tuft": {
          const tg = ell([ts * 0.32, ts * 0.18, ts * 0.18], 14);
          tg.applyMatrix4(frame(add(tip, mul(back, ts * 0.3)), back, [0, 1, 0]));
          put(tg, tuftMat, holder(lastTail));
          break;
        }
        case "club": {
          const cg = setRegions(ell([ts * 0.55, ts * 0.38, ts * 0.5], 14), [0, 0, 1, 1]);
          cg.applyMatrix4(frame(add(tip, mul(back, ts * 0.25)), back, [0, 1, 0]));
          put(cg, skin, holder(lastTail));
          break;
        }
        case "stinger": {
          const sp = [tip, add(tip, add(mul(back, ts * 0.35), [0, ts * 0.15, 0])), add(tip, add(mul(back, ts * 0.45), [0, -ts * 0.25, 0]))];
          put(tube(sp, ts * 0.22, ts * 0.02, 8, 8), plain("#2a2018", { roughness: 0.2 }), holder(lastTail));
          break;
        }
        case "fin":
        case "fluke":
        case "fan": {
          const s = (kind === "fish" ? A.H * 2.1 : ts * 2.4) * (0.75 + g.finSize * 0.5);
          const horizontal = g.tailType === "fluke";
          const out = tailFinOutline(horizontal ? "fluke" : g.tailType === "fan" ? "round" : g.diet > 0.7 && g.size > 0.45 ? "shark" : "forked", s);
          const fg = slab(out, s * 0.025);
          fg.applyMatrix4(frame(add(tip, mul(back, -s * 0.06)), mul(back, -1), horizontal ? SIDE : [0, 1, 0]));
          put(fg, horizontal ? skinDouble : finMat, holder(lastTail));
          if (horizontal) setRegions(fg, [0, 0, 1, 1]);
          break;
        }
      }
  }
  // pectoral fins
  if (g.finSize > 0.05 && A.legs.length === 0 && kind !== "jelly" && kind !== "ceph") {
    const s = g.finSize * (0.22 + A.H * 1.1);
    const base = add(lerp3(A.spine.R, A.spine.F, kind === "serpent" ? 0.95 : 0.7), add(mul(A.spine.up, -A.H * 0.35), [0, 0, A.W * 0.85]));
    const fg = slab(finOutline(s, s * 0.55, 0.4, g.aquatic > 0.8 && g.covering === "skin" ? "round" : "triangle"), s * 0.03);
    fg.applyMatrix4(frame(base, A.spine.dir, norm([0, -0.55, 1])));
    putPair(fg, g.covering === "skin" ? skinDouble : finMat, A.spine.bones[A.spine.bones.length - 1]);
    if (g.covering === "skin") setRegions(fg, [0, 0, 0, 0], [0, 0, 1, 0]);
  }
  // dorsal fin / sail
  if (g.dorsalFin > 0.05 && A.backPts.length) {
    const bp = A.backPts[Math.floor(A.backPts.length * 0.52)];
    const h = g.dorsalFin * (0.18 + A.H * 1.3);
    const sail = g.dorsalFin > 0.7 && g.covering !== "skin";
    const len = sail ? A.L * 0.55 : h * 1.1;
    const fg = slab(finOutline(h, len, 0.55, sail ? "long" : "triangle"), h * 0.035);
    fg.applyMatrix4(frame(add(bp.p, mul(bp.n, -A.H * 0.08)), A.spine.dir, bp.n));
    put(fg, g.covering === "skin" ? skinDouble : finMat, holder(bp.bone));
    if (g.covering === "skin") setRegions(fg, [0, 0, 0, 0], [0, 0, 1, 0], [0.5, 0, 0]);
  }

  /* ---------------- shell, spikes, glow ---------------- */
  const beetle = chitin && A.legs.length >= 6 && g.shell > 0.3;
  if ((g.shell > 0.05 && !chitin && kind !== "jelly") || beetle) {
    const c = beetle ? add(lerp3(A.spine.R, A.spine.F, 0.34), mul(A.spine.up, A.H * 0.05)) : add(lerp3(A.spine.R, A.spine.F, 0.5), mul(A.spine.up, -A.H * 0.15));
    const dome = new THREE.SphereGeometry(1, lo ? 14 : 36, lo ? 6 : 16, 0, Math.PI * 2, 0, Math.PI / 2).scale(
      ...((beetle ? [A.L * 0.36, A.H * (0.9 + g.shell * 0.5), A.W * 1.2] : [A.L * 0.5 * (0.78 + g.shell * 0.3), A.H * (1.0 + g.shell * 0.75), A.W * (1.12 + g.shell * 0.25)]) as V3),
    );
    setRegions(dome, [0, 0, 0, 0], [0, 0, 1, 0], [0.5, 0, 0]);
    dome.applyMatrix4(frame(c, A.spine.dir, A.spine.up));
    // tortoise / turtle shells get their own plated material so they read as a shell, not a belly
    const shellMat = beetle ? skin : own(createSkinMaterial({ ...g, covering: "shell" }, makeSkinUniforms({ ...g, covering: "shell", pattern: "solid", primary: mixColor(g.primary, g.secondary, 0.45) })));
    put(dome, shellMat, holder(A.spine.bones[Math.min(1, A.spine.bones.length - 1)]));
  }
  if (g.spikes > 0.05) {
    const quills = g.covering === "fur" && g.spikes > 0.4;
    const spikeMat = plain(quills ? mixColor("#f4ecdc", g.secondary, 0.35) : mixColor(g.secondary, "#f4ecdc", 0.35), { roughness: 0.4 });
    const byBone = new Map<number, THREE.BufferGeometry[]>();
    const addSpike = (p: V3, d: V3, len: number, r: number, bone: number) => {
      const cg = new THREE.ConeGeometry(r, len, lo ? 4 : 6).translate(0, len / 2, 0);
      cg.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v3(d).normalize())).setPosition(...p));
      cg.deleteAttribute("uv");
      const list = byBone.get(bone) ?? [];
      list.push(cg);
      byBone.set(bone, list);
    };
    if (quills) {
      // sample the skin itself: back half of the body, pointing out and backwards
      const pos = sm.position, nrm = sm.normal, reg = sm.reg1;
      const n = lo ? 70 : 260;
      const count = pos.length / 3;
      let placed = 0;
      for (let k = 0; k < count * 4 && placed < n; k++) {
        const i = Math.floor(((k * 7919) % count + (k * 104729) % 13) % count);
        if (nrm[i * 3 + 1] < -0.05 || reg[i * 4 + 2] < 0.5 || sm.reg0[i * 4] > 0.3) continue;
        const p: V3 = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
        const d = norm(add([nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]], mul(A.spine.dir, -1.3)));
        addSpike(p, d, (0.08 + g.spikes * 0.3) * (0.7 + ((k * 37) % 10) / 20), 0.008 + g.spikes * 0.006, sm.skinIndex[i * 4]);
        placed++;
      }
    } else {
      for (let i = 0; i < A.backPts.length; i++) {
        const bp = A.backPts[i];
        const t = i / Math.max(1, A.backPts.length - 1);
        const len = (0.05 + g.spikes * 0.28) * (0.5 + Math.sin(Math.PI * t) * 0.7);
        addSpike(add(bp.p, mul(bp.n, -0.01)), norm(add(bp.n, mul(A.spine.dir, -0.35))), len, len * 0.32, bp.bone);
        if (g.spikes > 0.6 && i % 2 === 0)
          for (const s of [1, -1]) addSpike(add(bp.p, [0, -A.H * 0.35, s * A.W * 0.75]), norm([0, 0.6, s]), len * 0.6, len * 0.22, bp.bone);
      }
    }
    for (const [bone, list] of byBone) {
      const merged = mergeGeometries(list);
      list.forEach((x) => x.dispose());
      if (merged) put(merged, spikeMat, holder(bone));
    }
  }
  if (g.glow > 0.3 && !lo) {
    const pos = sm.position, nrm = sm.normal;
    const count = pos.length / 3;
    const dots: THREE.BufferGeometry[] = [];
    const byBone = new Map<number, THREE.BufferGeometry[]>();
    for (let k = 0; k < count && dots.length < 28; k += Math.max(1, Math.floor(count / 400))) {
      if (Math.abs(nrm[k * 3 + 2]) < 0.75 || sm.reg1[k * 4 + 2] < 0.5) continue;
      const dg = ell([0.018, 0.018, 0.018], 8).translate(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]);
      dots.push(dg);
      const b = sm.skinIndex[k * 4];
      byBone.set(b, [...(byBone.get(b) ?? []), dg]);
    }
    for (const [bone, list] of byBone) {
      const merged = mergeGeometries(list);
      list.forEach((x) => x.dispose());
      if (merged) put(merged, glowMat, holder(bone), false);
    }
  }

  /* ---------------- jellyfish tentacles ---------------- */
  const jellyStrands: THREE.Group[] = [];
  if (kind === "jelly") {
    const c = lerp3(A.spine.R, A.spine.F, 0.5);
    const n = lo ? 6 : 14;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const rr = A.W * 1.1 * (0.55 + (k % 2) * 0.4);
      const b0: V3 = add(c, [Math.cos(a) * rr, -A.H * 0.65, Math.sin(a) * rr]);
      const len = (0.6 + g.tentacles * 1.3) * (0.7 + (k % 3) * 0.2);
      const { pivot, inner } = pivotAt(A.spine.bones[1] ?? 0, b0);
      put(tube([b0, add(b0, [0, -len * 0.5, 0]), add(b0, [0, -len, 0])], 0.012, 0.004, 8, 5), skin, inner, false);
      jellyStrands.push(pivot);
    }
  }

  /* ---------------- wings ---------------- */
  type Wing = { pivot: THREE.Group; fold: THREE.Quaternion; spread: THREE.Quaternion; kind: "feather" | "membrane" | "insect" | "butterfly" };
  const wings: Wing[] = [];
  const canFly = g.wingSpan > 0.35;
  if (g.wingSpan > 0.04 && kind !== "jelly") {
    const S = g.wingSpan * (0.6 + A.L * 0.9) * 0.55;
    const wingBone = A.spine.bones[A.spine.bones.length - 1];
    const wingGeos: { geo: THREE.BufferGeometry; mat: THREE.Material; kind: Wing["kind"]; offset: V3 }[] = [];
    if (g.wingType === "insect" && g.wingSpan > 0.7) {
      // butterfly: big patterned fore- and hindwings that fold up over the back
      const lobe = (pts: [number, number][]) => {
        const out = smoothOutline(pts.map(([x, z]) => [x * S, z * S]), 40);
        return setRegions(new THREE.ShapeGeometry(new THREE.Shape(out.map(([x, y]) => new THREE.Vector2(x, y)))).rotateX(Math.PI / 2));
      };
      wingGeos.push({ geo: lobe([[0.08, 0.02], [0.3, 0.55], [0.12, 1], [-0.32, 0.82], [-0.22, 0.3], [-0.06, 0.02]]), mat: skinDouble, kind: "butterfly", offset: [0, 0.002, 0] });
      wingGeos.push({ geo: lobe([[-0.04, 0.02], [-0.1, 0.42], [-0.42, 0.62], [-0.62, 0.36], [-0.42, 0.06]]), mat: skinDouble, kind: "butterfly", offset: [0, 0, 0] });
    } else if (g.wingType === "insect") {
      const ellipse = (len: number, wid: number) => {
        const pts: [number, number][] = [];
        for (let i = 0; i < 28; i++) {
          const a = (i / 28) * Math.PI * 2;
          pts.push([Math.sin(a) * wid * 0.5 - wid * 0.1 * Math.sin(a) ** 2, len * 0.5 + Math.cos(a) * len * 0.5]);
        }
        return new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)))).rotateX(Math.PI / 2);
      };
      wingGeos.push({ geo: ellipse(S, S * 0.36), mat: insectWingMat, kind: "insect", offset: [A.W * 0.15, 0, 0] });
      wingGeos.push({ geo: ellipse(S * 0.8, S * 0.3), mat: insectWingMat, kind: "insect", offset: [-A.W * 0.35, -0.004, 0] });
    } else if (g.wingType === "membrane") {
      const out: [number, number][] = [[0.12, 0], [0.2, 0.45], [0.1, 1], [-0.35, 0.82], [-0.5, 0.56], [-0.48, 0.28], [-0.32, 0]];
      const shape = smoothOutline(out.map(([x, y]) => [x * S * 0.8, y * S]), 48);
      const mg = new THREE.ShapeGeometry(new THREE.Shape(shape.map(([x, y]) => new THREE.Vector2(x, y)))).rotateX(Math.PI / 2);
      const parts: THREE.BufferGeometry[] = [mg];
      for (const tipP of [[0.1, 1], [-0.35, 0.82], [-0.5, 0.56]] as [number, number][])
        parts.push(taperTube([new THREE.Vector3(0.15 * S * 0.8, 0, 0.42 * S), new THREE.Vector3(tipP[0] * S * 0.8, 0, tipP[1] * S)], S * 0.018, S * 0.006, 4, 5));
      parts.push(taperTube([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.15 * S * 0.8, 0, 0.42 * S)], S * 0.035, S * 0.02, 4, 6));
      for (const p of parts) for (const k of Object.keys(p.attributes)) if (k !== "position" && k !== "normal") p.deleteAttribute(k);
      const merged = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)));
      parts.forEach((p) => p.dispose());
      if (merged) wingGeos.push({ geo: merged, mat: membraneMat, kind: "membrane", offset: [0, 0, 0] });
    } else {
      const base = new THREE.Color(g.primary);
      const tipC = new THREE.Color(mixColor(g.primary, g.secondary, 0.75));
      const parts: THREE.BufferGeometry[] = [];
      const np = lo ? 5 : 10, ns = lo ? 5 : 10;
      // primaries fan out from the wrist, secondaries line the forearm, coverts lie on top
      for (let i = 0; i < np; i++) {
        const t = i / (np - 1);
        const z = S * (0.55 + t * 0.45);
        const len = S * (0.48 + t * 0.32) * (1 - t * t * 0.25);
        const phi = t * 0.9;
        const fg = featherGeometry(len, (S * 0.45) / np * 2.4, base, tipC, 0.45);
        fg.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI + phi).setPosition(0, -0.002 * i, z));
        parts.push(fg);
      }
      for (let i = 0; i < ns; i++) {
        const t = i / (ns - 1);
        const len = S * (0.42 - t * 0.04);
        const fg = featherGeometry(len, (S * 0.55) / ns * 2.3, base, tipC, 0.35);
        fg.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI + 0.05).setPosition(0, -0.002 * (np + i), S * 0.04 + t * S * 0.52));
        parts.push(fg);
      }
      for (let i = 0; i < (lo ? 0 : 12); i++) {
        const t = i / 11;
        const len = S * 0.22;
        const fg = featherGeometry(len, (S * 0.9) / 12 * 2.2, base, base, 0);
        fg.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI + t * 0.25).setPosition(0, 0.01, S * 0.04 + t * S * 0.86));
        parts.push(fg);
      }
      const arm = taperTube([new THREE.Vector3(0, 0, 0), new THREE.Vector3(S * 0.04, 0.005, S * 0.55), new THREE.Vector3(0, 0, S * 0.98)], S * 0.04, S * 0.015, 6, 6);
      const ac = new Float32Array(arm.attributes.position.count * 3);
      for (let i = 0; i < ac.length; i += 3) ac.set([base.r, base.g, base.b], i);
      arm.setAttribute("color", new THREE.BufferAttribute(ac, 3));
      arm.deleteAttribute("uv");
      for (const p of parts) p.deleteAttribute("uv");
      const merged = mergeGeometries([...parts, arm].map((p) => (p.index ? p.toNonIndexed() : p)));
      [...parts, arm].forEach((p) => p.dispose());
      if (merged) wingGeos.push({ geo: merged, mat: featherMat, kind: "feather", offset: [0, 0, 0] });
    }
    const foldBasis = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0)));
    // folded wings lie along the body, so they follow its pitch
    const tiltUp = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), A.pitch + (feathers ? 0.22 : 0.1));
    for (const wg of wingGeos) {
      const isInsect = wg.kind === "insect";
      const fold = wg.kind === "butterfly"
        ? new THREE.Quaternion().setFromAxisAngle(X1, -Math.PI / 2 + 0.14)
        : isInsect
        ? new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2 + 0.22)
        : wg.kind === "membrane"
          ? new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -0.9).multiply(new THREE.Quaternion().setFromAxisAngle(X1, 0.9))
          : tiltUp.clone().multiply(foldBasis);
      const spread = new THREE.Quaternion().setFromAxisAngle(X1, -0.12);
      for (const s of [1, -1]) {
        const at = add(A.shoulder, wg.offset);
        const { pivot } = pivotAt(wingBone, at, s < 0);
        const m = new THREE.Mesh(own(wg.geo), wg.mat);
        m.castShadow = !isInsect;
        pivot.add(m);
        pivot.quaternion.copy(fold);
        wings.push({ pivot, fold, spread, kind: wg.kind });
      }
    }
  }

  /* ---------------- centre, measure ---------------- */
  body.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(body);
  body.position.set(-(box.max.x + box.min.x) / 2, 0, -(box.max.z + box.min.z) / 2);
  const height = box.max.y;
  const length = box.max.x - box.min.x;

  /* ---------------- animation ---------------- */
  const legBones = A.legs.map((l) => ({ l, b: l.bones.map((i) => bones[i]) }));
  const tailBones = A.tail.bones.map((i) => bones[i]);
  const spineBones = A.spine.bones.map((i) => bones[i]);
  const neckBones = A.neck.bones.map((i) => bones[i]);
  const trunkBones = A.trunk.map((i) => bones[i]);
  const tentBones = A.tentacles.map((ch) => ch.map((i) => bones[i]));
  const headBone = bones[hb];
  const rootBone = bones[0];
  const seed = (g.primary.charCodeAt(2) + g.primary.charCodeAt(4)) % 7;
  const spineBase = spineBones[0].position.clone();
  const fluke = g.tailType === "fluke" && A.tail.aquatic;
  const swimmer = kind === "fish" || kind === "serpent";
  const qa = new THREE.Quaternion();

  const animate = (time: number, move = 0.15) => {
    uniforms.uTime.value = time;
    const walkAmp = smooth(0.04, 0.5, move) * (0.35 + move * 0.25);
    const walk = time * (3 + g.speed * 5) * (0.5 + move * 0.9);
    const idle = 1 - smooth(0.2, 0.6, move);

    // body: breathing bob, bobbing gait, floating swimmers
    const breathe = Math.sin(time * 1.7) * 0.006;
    spineBones[0].position.y = spineBase.y + breathe + Math.abs(Math.sin(walk)) * 0.012 * walkAmp + (kind === "fish" || kind === "jelly" ? Math.sin(time * 1.1) * 0.04 : 0);
    if (kind === "jelly") spineBones[Math.min(1, spineBones.length - 1)].scale.set(1 + Math.sin(time * 2.2) * 0.05, 1 - Math.sin(time * 2.2) * 0.06, 1 + Math.sin(time * 2.2) * 0.05);

    // legs
    for (const { l, b } of legBones) {
      const ph = walk + l.phase;
      if (l.arm) {
        b[0].rotation.z = Math.sin(ph) * walkAmp * 0.8 + Math.sin(time * 0.9 + l.side) * 0.05 * idle;
        b[1].rotation.z = 0.1 + Math.max(0, Math.sin(ph)) * walkAmp * 0.6;
      } else if (l.sprawl > 0.5) {
        b[0].rotation.y = Math.sin(ph) * walkAmp * 0.9 * l.side;
        b[0].rotation.x = -l.side * Math.max(0, Math.cos(ph)) * walkAmp * 0.55;
      } else {
        b[0].rotation.z = Math.sin(ph) * walkAmp;
        b[1].rotation.z = -Math.max(0, Math.sin(ph + 1.3)) * walkAmp * 1.1;
        b[2].rotation.z = Math.max(0, Math.sin(ph + 1.8)) * walkAmp * 0.6;
      }
    }

    // spine & tail
    if (swimmer) {
      spineBones.forEach((s, i) => (s.rotation.y = Math.sin(time * (2 + move * 3) - i * 0.7) * (kind === "serpent" ? 0.12 : 0.06) * (0.6 + move)));
    } else if (kind === "ceph") {
      rootBone.rotation.z = Math.sin(time * 0.8) * 0.02;
    }
    tailBones.forEach((s, i) => {
      const k = (i + 1) / tailBones.length;
      if (fluke) s.rotation.z = Math.sin(time * (1.8 + move * 2) - i * 0.6) * 0.08 * (0.5 + move);
      else if (A.tail.aquatic) s.rotation.y = Math.sin(time * (2.4 + move * 4) - i * 0.6) * 0.13 * (0.5 + move) * k;
      else {
        s.rotation.y = Math.sin(time * (1.6 + move * 2.5) - i * 0.45) * (0.05 + walkAmp * 0.1) * (0.4 + k);
        s.rotation.z = Math.sin(time * 1.1 - i * 0.4) * 0.015;
      }
    });

    // head: look around, then glance back at the viewer
    const look = Math.sin(time * 0.43 + seed) * 0.28 + Math.sin(time * 1.37) * 0.05;
    const glance = smooth(0.6, 0.9, Math.sin(time * 0.21 + seed * 0.7));
    headBone.rotation.y = (look * (1 - glance) + 0.32 * glance) * idle * (swimmer ? 0.3 : 1);
    headBone.rotation.z = Math.sin(time * 0.37 + 1) * 0.06 * idle + breathe * 1.5;
    headBone.rotation.x = Math.sin(time * 0.29) * 0.06 * idle;
    neckBones.forEach((n, i) => (n.rotation.z = Math.sin(time * 0.8 - i * 0.6) * 0.03 + Math.sin(walk * 2) * 0.02 * walkAmp));
    trunkBones.forEach((t, i) => {
      t.rotation.z = Math.sin(time * 1.2 - i * 0.45) * 0.09;
      t.rotation.y = Math.sin(time * 0.7 - i * 0.3) * 0.06;
    });
    tentBones.forEach((ch, k) =>
      ch.forEach((t, i) => {
        t.rotation.z = Math.sin(time * 1.5 - i * 0.55 + k) * 0.1;
        t.rotation.x = Math.cos(time * 1.1 - i * 0.5 + k * 1.7) * 0.09;
      }),
    );
    jellyStrands.forEach((p, k) => {
      p.rotation.x = Math.sin(time * 1.3 + k) * 0.18;
      p.rotation.z = Math.cos(time * 1.1 + k * 1.3) * 0.18;
    });

    // ears twitch now and then
    const twitch = Math.max(0, Math.sin(time * 0.9 + seed * 2.1) - 0.93) * 12;
    for (const e of earPivots) e.pivot.rotation.x = Math.sin(time * 30) * 0.08 * twitch * (e.s > 0 ? 1 : 0.4);

    // blink every few seconds
    const period = 3.1 + seed * 0.37;
    const bt = (time + seed) % period;
    const closed = bt < 0.16 ? Math.sin((bt / 0.16) * Math.PI) : 0;
    for (const lid of lids) lid.rotation.z = LID_OPEN * (1 - closed);

    // wings: folded at rest, a proud stretch every few seconds, flapping when moving fast
    if (wings.length) {
      const cyc = (time + seed) % 9;
      const show = canFly ? Math.max(smooth(5.6, 6.2, cyc) * (1 - smooth(8.2, 8.8, cyc)), smooth(0.6, 0.85, move)) : 0;
      for (const w of wings) {
        const buzz = w.kind === "insect";
        const spreadAmt = buzz ? show : show * (w.kind === "membrane" ? 0.85 : 1);
        const flap = buzz ? Math.sin(time * 55) * 0.45 : w.kind === "butterfly" ? Math.sin(time * 7) * 0.75 - 0.2 : Math.sin(time * (6 + move * 4)) * 0.55;
        qa.setFromAxisAngle(X1, flap * spreadAmt).premultiply(w.spread);
        w.pivot.quaternion.copy(w.fold).slerp(qa, spreadAmt);
      }
    }
  };
  animate(0);

  return {
    group: root,
    uniforms,
    animate,
    height,
    length,
    dispose: () => {
      for (const o of owned) o.dispose();
      skeleton.dispose();
    },
  };
}

