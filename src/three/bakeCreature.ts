import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Genome } from "@/lib/genome";
import { buildCreature } from "./buildCreature";

const KEEP = new Set(["position", "normal", "uv", "color", "aReg0", "aReg1", "aReg2"]);

export interface BakedCreature {
  /** One merged geometry per material, in creature root space, ready for InstancedMesh. */
  parts: { geometry: THREE.BufferGeometry; material: THREE.Material }[];
  height: number;
  length: number;
  dispose: () => void;
}

/** Collapse a low-LOD creature into a handful of static meshes so hundreds can be instanced. */
export function bakeCreature(g: Genome): BakedCreature {
  const rig = buildCreature(g, { lod: "low", local: true });
  rig.group.updateMatrixWorld(true);
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  rig.group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material)) return;
    let geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    for (const k of Object.keys(geo.attributes)) if (!KEEP.has(k)) geo.deleteAttribute(k);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const n = geo.attributes.position.count;
    // every part of one material must carry the same attributes to merge
    for (const [k, size] of [["uv", 2], ["aReg0", 4], ["aReg1", 4], ["aReg2", 3]] as const)
      if (!geo.attributes[k]) geo.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * size), size));
    geo.morphAttributes = {};
    geo.clearGroups();
    geo.applyMatrix4(m.matrixWorld);
    if (m.matrixWorld.determinant() < 0) {
      // mirrored parts flip winding; swap two vertices per triangle to restore it
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i += 3)
        for (const a of Object.values(geo.attributes)) {
          const s = a.itemSize, arr = a.array as Float32Array;
          for (let c = 0; c < s; c++) {
            const t = arr[(i + 1) * s + c];
            arr[(i + 1) * s + c] = arr[(i + 2) * s + c];
            arr[(i + 2) * s + c] = t;
          }
        }
    }
    const list = byMat.get(m.material) ?? [];
    list.push(geo);
    byMat.set(m.material, list);
  });
  const parts: BakedCreature["parts"] = [];
  for (const [material, geos] of byMat) {
    const merged = mergeGeometries(geos, false);
    geos.forEach((x) => x.dispose());
    if (merged) parts.push({ geometry: merged, material });
  }
  return {
    parts,
    height: rig.height,
    length: rig.length,
    dispose: () => {
      parts.forEach((p) => p.geometry.dispose());
      rig.dispose();
    },
  };
}
