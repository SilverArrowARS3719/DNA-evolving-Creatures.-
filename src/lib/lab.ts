"use client";
import { create } from "zustand";
import { ANIMAL_BY_ID } from "@/data/animals";
import { CONTINUOUS_GENES, mutate, splice, type ContinuousGene, type DonorShare, type Genome } from "./genome";

export type LabStage = "choose" | "engineer" | "evolve" | "name";

interface LabState {
  stage: LabStage;
  baseId: string | null;
  donors: DonorShare[];
  edits: Partial<Genome>;
  mutations: number; // number of times "mutate" was pressed
  seed: number;
  setStage: (s: LabStage) => void;
  pickBase: (id: string) => void;
  setDonor: (i: number, d: DonorShare) => void;
  addDonor: (animalId: string) => void;
  removeDonor: (i: number) => void;
  setGene: <K extends keyof Genome>(k: K, v: Genome[K]) => void;
  resetGene: (k: keyof Genome) => void;
  mutateNow: () => void;
  reset: () => void;
}

export const MAX_DONORS = 3;

export const useLab = create<LabState>((set) => ({
  stage: "choose",
  baseId: null,
  donors: [],
  edits: {},
  mutations: 0,
  seed: 1,
  setStage: (stage) => set({ stage }),
  pickBase: (id) => set({ baseId: id, donors: [], edits: {}, mutations: 0, seed: Math.floor(Math.random() * 1e9), stage: "engineer" }),
  setDonor: (i, d) => set((s) => ({ donors: s.donors.map((x, j) => (j === i ? d : x)) })),
  addDonor: (animalId) => set((s) => (s.donors.length >= MAX_DONORS ? s : { donors: [...s.donors, { animalId, pct: 0.2 }] })),
  removeDonor: (i) => set((s) => ({ donors: s.donors.filter((_, j) => j !== i) })),
  setGene: (k, v) => set((s) => ({ edits: { ...s.edits, [k]: v } })),
  resetGene: (k) =>
    set((s) => {
      const e = { ...s.edits };
      delete e[k];
      return { edits: e };
    }),
  mutateNow: () => set((s) => ({ mutations: s.mutations + 1 })),
  reset: () => set({ stage: "choose", baseId: null, donors: [], edits: {}, mutations: 0 }),
}));

/** The genome the lab currently describes: base ⊕ donors, then mutations, then manual edits on top. */
export function computeGenome(baseId: string, donors: DonorShare[], edits: Partial<Genome>, mutations: number, seed: number): Genome {
  const base = ANIMAL_BY_ID[baseId].genome;
  let g = splice(
    base,
    donors.filter((d) => ANIMAL_BY_ID[d.animalId]).map((d) => ({ genome: ANIMAL_BY_ID[d.animalId].genome, pct: d.pct })),
    seed,
  );
  for (let i = 0; i < mutations; i++) g = mutate(g, 0.12, seed + i * 7919);
  return { ...g, ...edits };
}

/** Which parent each gene mostly came from — used to colour the DNA strand. */
export function geneSources(baseId: string, donors: DonorShare[], edits: Partial<Genome>, final: Genome) {
  const parents = [{ id: baseId, g: ANIMAL_BY_ID[baseId].genome }, ...donors.map((d) => ({ id: d.animalId, g: ANIMAL_BY_ID[d.animalId]?.genome }))].filter((p) => p.g);
  const out: Record<ContinuousGene, string> = {} as Record<ContinuousGene, string>;
  for (const k of CONTINUOUS_GENES) {
    if (k in edits) {
      out[k] = "edited";
      continue;
    }
    let best = parents[0].id;
    let bestD = Infinity;
    for (const p of parents) {
      const d = Math.abs(p.g[k] - final[k]);
      if (d < bestD - 1e-6) {
        bestD = d;
        best = p.id;
      }
    }
    out[k] = bestD > 0.08 ? "mutated" : best;
  }
  return out;
}

export function suggestName(baseId: string, donors: DonorShare[]) {
  const word = (id: string) => ANIMAL_BY_ID[id].name.split(" ").pop()!;
  const a = word(baseId);
  if (!donors.length) return `Neo-${a}`;
  const top = [...donors].sort((x, y) => y.pct - x.pct)[0];
  const b = word(top.animalId);
  return a.slice(0, Math.ceil(a.length / 2)) + b.slice(Math.floor(b.length / 2)).toLowerCase();
}

export const PARENT_COLORS = ["#3cf2c6", "#ff4fa3", "#ffc861", "#7aa8ff"];
