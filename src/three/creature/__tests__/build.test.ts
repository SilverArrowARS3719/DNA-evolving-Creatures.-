import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { ANIMALS } from "@/data/animals";
import { buildCreature } from "@/three/buildCreature";
import { bakeCreature } from "@/three/bakeCreature";

describe("creature builder", () => {
  it("builds every animal cleanly", () => {
    const times: Record<string, number[]> = { high: [], mid: [], low: [] };
    const slow: string[] = [];
    for (const a of ANIMALS) {
      for (const lod of ["high", "mid", "low"] as const) {
        const t0 = performance.now();
        const rig = buildCreature(a.genome, { lod });
        const ms = performance.now() - t0;
        times[lod].push(ms);
        if (lod === "high" && ms > 400) slow.push(`${a.id} ${ms.toFixed(0)}`);
        let tris = 0;
        rig.group.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          const p = m.geometry.attributes.position.array as Float32Array;
          for (let i = 0; i < p.length; i++) if (!Number.isFinite(p[i])) throw new Error(`${a.id} NaN in ${o.name || m.geometry.type}`);
          tris += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3;
        });
        expect(tris, a.id).toBeGreaterThan(200);
        expect(rig.height, a.id).toBeGreaterThan(0.1);
        rig.animate(1.3, 0.6);
        rig.dispose();
      }
    }
    const avg = (x: number[]) => (x.reduce((s, v) => s + v, 0) / x.length).toFixed(0);
    const max = (x: number[]) => Math.max(...x).toFixed(0);
    console.log(`high avg ${avg(times.high)} max ${max(times.high)} | mid avg ${avg(times.mid)} max ${max(times.mid)} | low avg ${avg(times.low)} max ${max(times.low)}`);
    console.log("slow:", slow.join(", "));
  }, 600_000);
  it("bakes for instancing", () => {
    const b = bakeCreature(ANIMALS[0].genome);
    expect(b.parts.length).toBeGreaterThan(1);
    b.dispose();
  });
});
