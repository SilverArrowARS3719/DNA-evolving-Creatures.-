import { describe, expect, it } from "vitest";
import { ANIMALS, ANIMAL_BY_ID } from "@/data/animals";
import { CONTINUOUS_GENES, DISCRETE_GENES, DISCRETE_OPTIONS, deriveStats, mutate, splice } from "@/lib/genome";

describe("animal database", () => {
  it("has 150+ unique animals with valid genes", () => {
    expect(ANIMALS.length).toBeGreaterThanOrEqual(150);
    expect(new Set(ANIMALS.map((a) => a.id)).size).toBe(ANIMALS.length);
    for (const a of ANIMALS) {
      for (const k of CONTINUOUS_GENES) {
        expect(a.genome[k], `${a.name}.${k}`).toBeGreaterThanOrEqual(0);
        expect(a.genome[k], `${a.name}.${k}`).toBeLessThanOrEqual(1);
      }
      for (const k of DISCRETE_GENES) expect(DISCRETE_OPTIONS[k]).toContain(a.genome[k]);
      expect(a.genome.primary).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
});

describe("splice", () => {
  const cat = ANIMAL_BY_ID["house-cat"].genome;
  const ostrich = ANIMAL_BY_ID["ostrich"].genome;

  it("is deterministic for a seed and moves genes toward the donor", () => {
    const a = splice(cat, [{ genome: ostrich, pct: 0.2 }], 42);
    const b = splice(cat, [{ genome: ostrich, pct: 0.2 }], 42);
    expect(a).toEqual(b);
    expect(a.legLength).toBeCloseTo(cat.legLength * 0.8 + ostrich.legLength * 0.2);
    expect(a.neckLength).toBeGreaterThan(cat.neckLength);
  });

  it("0% donor keeps the base, 100% becomes the donor's continuous genes", () => {
    expect(splice(cat, [{ genome: ostrich, pct: 0 }], 1).legLength).toBe(cat.legLength);
    expect(splice(cat, [{ genome: ostrich, pct: 1 }], 1).legLength).toBeCloseTo(ostrich.legLength);
  });

  it("mutations stay in range and stats are finite", () => {
    let g = cat;
    for (let i = 0; i < 50; i++) g = mutate(g, 0.3, i);
    for (const k of CONTINUOUS_GENES) expect(g[k]).toBeGreaterThanOrEqual(0);
    const s = deriveStats(g);
    for (const v of Object.values(s)) if (typeof v === "number") expect(Number.isFinite(v)).toBe(true);
  });
});
