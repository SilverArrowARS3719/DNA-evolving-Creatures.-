import { describe, expect, it } from "vitest";
import { ANIMALS } from "@/data/animals";
import { splice } from "@/lib/genome";
import { World, ECO_YEAR, type LineageIn } from "../engine";

function roster(n: number, seed = 1): LineageIn[] {
  return Array.from({ length: n }, (_, i) => {
    const a = ANIMALS[(i * 7 + seed) % ANIMALS.length];
    const b = ANIMALS[(i * 13 + 5) % ANIMALS.length];
    return { id: `c${i}`, name: `${a.name}-${b.name}`, genome: splice(a.genome, [{ genome: b.genome, pct: 0.3 }], i) };
  });
}

function runUntilDone(w: World, maxSteps: number) {
  for (let i = 0; i < maxSteps && !w.finished; i++) w.step();
}

describe("open world simulation", () => {
  it("battle royale is deterministic and ends with a single winner", () => {
    const a = new World({ mode: "battle", lineages: roster(25), seed: 42 });
    const b = new World({ mode: "battle", lineages: roster(25), seed: 42 });
    runUntilDone(a, 60000);
    runUntilDone(b, 60000);
    expect(a.finished).toBe(true);
    expect(a.winner).toBe(b.winner);
    expect(a.t).toBeCloseTo(b.t);
    expect(a.alive().length).toBeLessThanOrEqual(1);
  });

  it("ecosystem breeds offspring that inherit from their parents", () => {
    const w = new World({ mode: "ecosystem", lineages: roster(25, 3), seed: 7 });
    const start = w.nextId;
    for (let i = 0; i < (ECO_YEAR * 3) / 0.1 && !w.finished; i++) w.step();
    const kids = w.agents.filter((a) => a.id >= start && a.gen > 0);
    expect(kids.length).toBeGreaterThan(0);
    for (const k of kids.slice(0, 20)) {
      const base = w.lineages[k.lin].genome;
      // a child stays close to its lineage's founding genome
      expect(Math.abs(k.genome.size - base.size)).toBeLessThan(0.45);
    }
  });
});
