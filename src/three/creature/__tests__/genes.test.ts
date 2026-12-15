import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { ANIMAL_BY_ID } from "@/data/animals";
import { CONTINUOUS_GENES, DISCRETE_GENES, DISCRETE_OPTIONS, type ContinuousGene, type Genome } from "@/lib/genome";
import { buildCreature } from "@/three/buildCreature";

// Genes that change behaviour or the world simulation rather than the body itself.
const BEHAVIOUR = new Set<ContinuousGene>(["size", "speed", "aggression", "stamina", "intelligence", "sociability", "venom", "armor", "camouflage", "fertility", "lifespan", "senses"]);

/** A fingerprint of everything visible: geometry extents, vertex counts and shader parameters. */
function look(g: Genome, lod: "low" | "high" = "low") {
  const rig = buildCreature(g, { lod });
  rig.group.updateMatrixWorld(true);
  const parts: string[] = [];
  rig.group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const b = new THREE.Box3().setFromObject(m);
    parts.push(`${m.name}:${m.geometry.attributes.position.count}:${b.min.toArray().map((v) => v.toFixed(3))}:${b.max.toArray().map((v) => v.toFixed(3))}`);
  });
  const u = rig.uniforms;
  parts.push([u.uMark0.value.toArray(), u.uMark1.value.toArray(), u.uMark2.value.toArray(), u.uIntensity.value, u.uScale.value, u.uGlow.value, u.uPattern.value, u.uCovering.value].join(","));
  const names = new Set<string>();
  rig.group.traverse((o) => o.name && names.add(o.name));
  rig.dispose();
  return { sig: parts.sort().join("|"), names };
}

const set = (g: Genome, k: ContinuousGene, v: number): Genome => ({ ...g, [k]: v });

describe("every DNA change shows on the creature", () => {
  const bases = ["house-cat", "ostrich", "great-white-shark", "western-honey-bee", "chimpanzee"].map((id) => ANIMAL_BY_ID[id].genome);
  for (const k of CONTINUOUS_GENES.filter((k) => !BEHAVIOUR.has(k))) {
    it(`${k} changes the model`, () => {
      // fur is drawn as shells, which only the close-up model has
      const lod = k === "furLength" ? "high" : "low";
      const changed = bases.some((g) => look(set(g, k, 0.05), lod).sig !== look(set(g, k, 0.95), lod).sig);
      expect(changed).toBe(true);
    });
  }

  // Added parts must already be clearly there at 30%, on any animal.
  const PARTS: [ContinuousGene, string][] = [["beak", "beak"], ["hornLength", "horn"], ["tuskLength", "tusk"]];
  for (const [k, name] of PARTS)
    for (const id of ["house-cat", "white-rhinoceros", "african-elephant", "bald-eagle", "red-deer"])
      it(`${k} at 30% shows on a ${id}`, () => {
        expect(look(set(ANIMAL_BY_ID[id].genome, k, 0.3)).names.has(name)).toBe(true);
      });

  // each choice of a discrete gene must look different from every other choice
  const showing: Partial<Record<(typeof DISCRETE_GENES)[number], Partial<Genome>>> = {
    hornType: { hornLength: 0.8 },
    tailType: { tailLength: 0.7 },
    wingType: { wingSpan: 0.8 },
    pattern: { patternIntensity: 0.9 },
    earType: { earSize: 0.7 },
  };
  for (const k of DISCRETE_GENES)
    it(`every ${k} option looks different`, () => {
      const g = { ...ANIMAL_BY_ID["house-cat"].genome, ...showing[k] };
      const sigs = DISCRETE_OPTIONS[k].map((v) => look({ ...g, [k]: v } as Genome).sig);
      expect(new Set(sigs).size).toBe(sigs.length);
    });

  it("a beak still grows when the animal already has a horn", () => {
    const rhino = ANIMAL_BY_ID["white-rhinoceros"].genome;
    const n = look(set(rhino, "beak", 0.35)).names;
    expect(n.has("beak")).toBe(true);
    expect(n.has("horn")).toBe(true);
  });
});
