import { finalize, primDist, Region, smax, smin, type Prim } from "./sdf";

/** Plain typed arrays, so the mesher can run in a worker as well as on the main thread. */
export interface SkinMesh {
  position: Float32Array;
  normal: Float32Array;
  index: Uint32Array;
  skinIndex: Uint16Array;
  skinWeight: Float32Array;
  /** (legW, legH, tailW, tailT) */
  reg0: Float32Array;
  /** (headW, muzzleW, torsoW, earW) */
  reg1: Float32Array;
  /** (torsoT, maneW, earW) */
  reg2: Float32Array;
  min: [number, number, number];
  max: [number, number, number];
}

const BS = 6; // block size in grid points, for culling primitives

/**
 * Surface-nets isosurface of the smooth union of `prims`.
 * `cells` = number of grid cells along the longest axis (resolution).
 */
export function meshSkin(prims: Prim[], cells: number): SkinMesh {
  prims.forEach(finalize);
  const add = prims.filter((p) => !p.subtract);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const p of add)
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], p.min![i]);
      max[i] = Math.max(max[i], p.max![i]);
    }
  const longest = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  const h = longest / cells;
  for (let i = 0; i < 3; i++) {
    min[i] -= h * 2;
    max[i] += h * 2;
  }
  const nx = Math.ceil((max[0] - min[0]) / h) + 1;
  const ny = Math.ceil((max[1] - min[1]) / h) + 1;
  const nz = Math.ceil((max[2] - min[2]) / h) + 1;
  const field = new Float32Array(nx * ny * nz);
  const bx = Math.ceil(nx / BS), by = Math.ceil(ny / BS), bz = Math.ceil(nz / BS);
  const blockPrims: Prim[][] = new Array(bx * by * bz);

  // 1. sample the field, only evaluating primitives near each block
  for (let k = 0; k < bz; k++)
    for (let j = 0; j < by; j++)
      for (let i = 0; i < bx; i++) {
        const x0 = min[0] + i * BS * h, y0 = min[1] + j * BS * h, z0 = min[2] + k * BS * h;
        const x1 = x0 + (BS + 1) * h, y1 = y0 + (BS + 1) * h, z1 = z0 + (BS + 1) * h;
        const list = prims.filter((p) => p.max![0] >= x0 && p.min![0] <= x1 && p.max![1] >= y0 && p.min![1] <= y1 && p.max![2] >= z0 && p.min![2] <= z1);
        blockPrims[i + bx * (j + by * k)] = list;
        const hasAdd = list.some((p) => !p.subtract);
        // narrow band: a block whose centre is far from the surface is entirely inside or outside
        if (hasAdd) {
          const half = (BS * h * Math.sqrt(3)) / 2;
          const dc = evalField(list, (x0 + x1 - h) / 2, (y0 + y1 - h) / 2, (z0 + z1 - h) / 2);
          if (Math.abs(dc) > half * 1.25 + h) {
            for (let zz = k * BS; zz < Math.min(nz, (k + 1) * BS); zz++)
              for (let yy = j * BS; yy < Math.min(ny, (j + 1) * BS); yy++)
                for (let xx = i * BS; xx < Math.min(nx, (i + 1) * BS); xx++) field[xx + nx * (yy + ny * zz)] = dc;
            continue;
          }
        }
        for (let zz = k * BS; zz < Math.min(nz, (k + 1) * BS); zz++)
          for (let yy = j * BS; yy < Math.min(ny, (j + 1) * BS); yy++)
            for (let xx = i * BS; xx < Math.min(nx, (i + 1) * BS); xx++) {
              const idx = xx + nx * (yy + ny * zz);
              field[idx] = hasAdd ? evalField(list, min[0] + xx * h, min[1] + yy * h, min[2] + zz * h) : h * 4;
            }
      }

  // 2. one vertex per cell that straddles the surface
  const cx = nx - 1, cy = ny - 1, cz = nz - 1;
  const cellVert = new Int32Array(cx * cy * cz).fill(-1);
  const pos: number[] = [];
  const cellOfVert: number[] = [];
  const corner = new Float32Array(8);
  const EDGES = [
    [0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  const at = (x: number, y: number, z: number) => field[x + nx * (y + ny * z)];
  for (let z = 0; z < cz; z++)
    for (let y = 0; y < cy; y++)
      for (let x = 0; x < cx; x++) {
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const v = at(x + (c & 1), y + ((c >> 1) & 1), z + ((c >> 2) & 1));
          corner[c] = v;
          if (v < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0, sy = 0, sz = 0, n = 0;
        for (const [a, b] of EDGES) {
          const va = corner[a], vb = corner[b];
          if (va < 0 === vb < 0) continue;
          const t = va / (va - vb);
          sx += (a & 1) + ((b & 1) - (a & 1)) * t;
          sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
          sz += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t;
          n++;
        }
        cellVert[x + cx * (y + cy * z)] = pos.length / 3;
        cellOfVert.push(x + cx * (y + cy * z));
        pos.push(min[0] + (x + sx / n) * h, min[1] + (y + sy / n) * h, min[2] + (z + sz / n) * h);
      }

  // 3. quads across every grid edge with a sign change
  const idx: number[] = [];
  const cv = (x: number, y: number, z: number) => cellVert[x + cx * (y + cy * z)];
  for (let z = 1; z < cz; z++)
    for (let y = 1; y < cy; y++)
      for (let x = 1; x < cx; x++) {
        const inside = at(x, y, z) < 0;
        // edge along +x from point (x,y,z): cells (x, y-1..y, z-1..z)
        if (inside !== at(x + 1, y, z) < 0) quad(cv(x, y, z), cv(x, y - 1, z), cv(x, y - 1, z - 1), cv(x, y, z - 1), inside);
        if (inside !== at(x, y + 1, z) < 0) quad(cv(x, y, z), cv(x, y, z - 1), cv(x - 1, y, z - 1), cv(x - 1, y, z), inside);
        if (inside !== at(x, y, z + 1) < 0) quad(cv(x, y, z), cv(x - 1, y, z), cv(x - 1, y - 1, z), cv(x, y - 1, z), inside);
      }
  function quad(a: number, b: number, c: number, d: number, flip: boolean) {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, b, c, a, c, d);
    else idx.push(a, d, c, a, c, b);
  }

  // 4. per-vertex normals, bone weights and body-region data
  const nv = pos.length / 3;
  const normal = new Float32Array(nv * 3);
  const skinIndex = new Uint16Array(nv * 4);
  const skinWeight = new Float32Array(nv * 4);
  const reg0 = new Float32Array(nv * 4);
  const reg1 = new Float32Array(nv * 4);
  const reg2 = new Float32Array(nv * 3);
  const tmp = new Float32Array(1);
  const e = h * 0.5;
  const boneW = new Map<number, number>();
  for (let v = 0; v < nv; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    const c = cellOfVert[v];
    const gx = c % cx, gy = Math.floor(c / cx) % cy, gz = Math.floor(c / (cx * cy));
    const list = blockPrims[Math.floor(gx / BS) + bx * (Math.floor(gy / BS) + by * Math.floor(gz / BS))];
    let ddx = evalField(list, x + e, y, z) - evalField(list, x - e, y, z);
    let ddy = evalField(list, x, y + e, z) - evalField(list, x, y - e, z);
    let ddz = evalField(list, x, y, z + e) - evalField(list, x, y, z - e);
    const l = Math.hypot(ddx, ddy, ddz) || 1;
    ddx /= l;
    ddy /= l;
    ddz /= l;
    normal.set([ddx, ddy, ddz], v * 3);

    // influence of each nearby primitive falls off with distance beyond the closest one
    let dmin = Infinity;
    const ds: { p: Prim; d: number; t: number }[] = [];
    for (const p of list) {
      if (p.subtract) continue;
      const d = primDist(p, x, y, z, tmp);
      ds.push({ p, d, t: tmp[0] });
      if (d < dmin) dmin = d;
    }
    boneW.clear();
    let wsum = 0;
    let legW = 0, legH = 0, tailW = 0, tailT = 0, headW = 0, muzW = 0, torsoW = 0, torsoT = 0, maneW = 0;
    for (const { p, d, t } of ds) {
      const s = Math.max(h * 1.2, p.k * 0.3);
      const w = Math.exp(-(d - dmin) / s);
      if (w < 0.01) continue;
      wsum += w;
      const param = (p.tA ?? 0) + ((p.tB ?? p.tA ?? 0) - (p.tA ?? 0)) * t;
      if (p.boneB != null) {
        const tb = t * t * (3 - 2 * t);
        boneW.set(p.boneA, (boneW.get(p.boneA) ?? 0) + w * (1 - tb));
        boneW.set(p.boneB, (boneW.get(p.boneB) ?? 0) + w * tb);
      } else boneW.set(p.boneA, (boneW.get(p.boneA) ?? 0) + w);
      switch (p.region) {
        case Region.Leg: legW += w; legH += w * param; break;
        case Region.Tail: tailW += w; tailT += w * param; break;
        case Region.Head: headW += w; break;
        case Region.Muzzle: headW += w; muzW += w; break;
        case Region.Torso: torsoW += w; torsoT += w * param; break;
        case Region.Neck: torsoW += w * 0.5; torsoT += w * 0.5 * param; break;
        case Region.Mane: maneW += w; torsoW += w * 0.3; torsoT += w * 0.3; break;
      }
    }
    if (wsum <= 0) wsum = 1;
    reg0.set([legW / wsum, legW > 0 ? legH / legW : 0, tailW / wsum, tailW > 0 ? tailT / tailW : 0], v * 4);
    reg1.set([headW / wsum, muzW / wsum, torsoW / wsum, 0], v * 4);
    reg2.set([torsoW > 0 ? torsoT / torsoW : 0, maneW / wsum, 0], v * 3);
    const top = [...boneW.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const tw = top.reduce((s, [, w]) => s + w, 0) || 1;
    top.forEach(([bone, w], i) => {
      skinIndex[v * 4 + i] = bone;
      skinWeight[v * 4 + i] = w / tw;
    });
  }

  return {
    position: new Float32Array(pos),
    normal,
    index: new Uint32Array(idx),
    skinIndex,
    skinWeight,
    reg0,
    reg1,
    reg2,
    min: [min[0], min[1], min[2]],
    max: [max[0], max[1], max[2]],
  };
}

function evalField(list: Prim[], x: number, y: number, z: number) {
  let d = 1e9;
  for (const p of list) {
    const di = primDist(p, x, y, z);
    d = p.subtract ? smax(d, -di, p.k) : smin(d, di, p.k);
  }
  return d;
}
