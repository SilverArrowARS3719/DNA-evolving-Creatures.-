import { describe, expect, it } from "vitest";
import { meshSkin } from "../mesher";
import { cone, ell, Region } from "../sdf";

function windingAgreement(m: ReturnType<typeof meshSkin>) {
  let good = 0, n = 0;
  const p = m.position, nr = m.normal;
  for (let i = 0; i < m.index.length; i += 3) {
    const [a, b, c] = [m.index[i], m.index[i + 1], m.index[i + 2]];
    const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2];
    const vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    const d = fx * (nr[a * 3] + nr[b * 3] + nr[c * 3]) + fy * (nr[a * 3 + 1] + nr[b * 3 + 1] + nr[c * 3 + 1]) + fz * (nr[a * 3 + 2] + nr[b * 3 + 2] + nr[c * 3 + 2]);
    if (d > 0) good++;
    n++;
  }
  return good / n;
}

describe("surface nets mesher", () => {
  it("meshes a sphere with outward normals and matching winding", () => {
    const m = meshSkin([ell([0, 0, 0], [1, 1, 1], 0, 0, Region.Torso)], 40);
    expect(m.index.length).toBeGreaterThan(1000);
    for (let v = 0; v < m.position.length / 3; v += 37) {
      const r = Math.hypot(m.position[v * 3], m.position[v * 3 + 1], m.position[v * 3 + 2]);
      expect(Math.abs(r - 1)).toBeLessThan(0.05);
      const dot = m.position[v * 3] * m.normal[v * 3] + m.position[v * 3 + 1] * m.normal[v * 3 + 1] + m.position[v * 3 + 2] * m.normal[v * 3 + 2];
      expect(dot).toBeGreaterThan(0.8);
    }
    expect(windingAgreement(m)).toBeGreaterThan(0.99);
  });
  it("blends limbs into a body and is fast enough", () => {
    const prims = [ell([0, 1, 0], [1, 0.5, 0.4], 0, 0, Region.Torso)];
    for (const x of [-0.7, 0.7]) for (const z of [-0.3, 0.3]) prims.push(cone([x, 0.9, z], [x, 0, z], 0.12, 0.07, 0.15, 1, Region.Leg, { tA: 1, tB: 0 }) as never);
    const t0 = performance.now();
    const m = meshSkin(prims, 110);
    const ms = performance.now() - t0;
    console.log("mesh ms", ms.toFixed(1), "verts", m.position.length / 3);
    expect(windingAgreement(m)).toBeGreaterThan(0.99);
    expect(ms).toBeLessThan(400);
  });
});
