// Deterministic terrain shared by the simulation worker and the 3D renderer.
export const WORLD = 160; // world spans -80..80 on x and z
export const HALF = WORLD / 2;

function hash(x: number, z: number, seed: number) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x: number, z: number, seed: number) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi, seed), b = hash(xi + 1, zi, seed), c = hash(xi, zi + 1, seed), d = hash(xi + 1, zi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x: number, z: number, seed: number) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < 4; i++) {
    s += a * vnoise(x * f, z * f, seed + i * 97);
    f *= 2.1;
    a *= 0.5;
  }
  return s;
}

/** Height in world units. Below 0 is water. */
export function heightAt(x: number, z: number, seed: number) {
  const n = fbm(x / 38 + 10, z / 38 + 10, seed);
  const ridge = fbm(x / 16, z / 16, seed + 7) * 0.35;
  const r = Math.sqrt(x * x + z * z) / HALF;
  const edge = Math.max(0, r - 0.82) * 30; // rises at the rim so the world feels enclosed
  return (n + ridge - 0.52) * 14 + edge;
}

export type Biome = 0 | 1 | 2 | 3 | 4; // water, sand, grass, forest, rock
export function biomeAt(x: number, z: number, seed: number): Biome {
  const h = heightAt(x, z, seed);
  if (h < 0) return 0;
  if (h < 0.6) return 1;
  if (h > 6.5) return 4;
  return fbm(x / 14 + 50, z / 14 + 50, seed + 31) > 0.55 ? 3 : 2;
}
