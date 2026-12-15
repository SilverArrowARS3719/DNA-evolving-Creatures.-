import { deriveStats, mutate, splice, type Genome, type Stats } from "@/lib/genome";
import { mulberry32, type Rng } from "@/lib/rng";
import { HALF, biomeAt, heightAt, type Biome } from "./terrain";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */
export type Mode = "battle" | "ecosystem";

export const enum S {
  Roam = 0,
  Hunt = 1,
  Attack = 2,
  Flee = 3,
  Ambush = 4,
  Rest = 5,
  Graze = 6,
  Mate = 7,
  Kite = 8,
  Zone = 9,
}
export const STATE_LABEL = ["Roaming", "Hunting", "Fighting", "Fleeing", "Lying in ambush", "Resting", "Grazing", "Seeking a mate", "Hit-and-run", "Moving to safe zone"];

export interface LineageIn {
  id: string;
  name: string;
  genome: Genome;
}
export interface Lineage extends LineageIn {
  idx: number;
  parents?: [number, number];
  born: number;
}

export interface Agent {
  id: number;
  lin: number;
  genome: Genome;
  st: Stats;
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  hp: number;
  energy: number;
  age: number; // seconds
  lifespan: number; // seconds
  state: S;
  target: number; // agent id
  kills: number;
  gen: number;
  alive: boolean;
  poison: number;
  cooldown: number;
  ally: number; // alliance group id, -1 none
  wx: number; // waypoint
  wz: number;
  still: number; // seconds standing still (ambush)
  repro: number; // cooldown seconds
  lastHit: number; // agent id that last damaged it
  fear: Set<number>; // lineages that beat it
  scale: number;
  chase: number; // seconds spent chasing current prey
}

export interface SimEvent {
  t: number;
  text: string;
  kind: "kill" | "birth" | "species" | "alliance" | "betrayal" | "zone" | "death" | "info" | "win";
  lin?: number;
}

export interface SimOptions {
  mode: Mode;
  lineages: LineageIn[];
  seed: number;
  perLineage?: number;
}

export const DT = 0.1; // seconds per step
export const ECO_DAY = 0.6; // seconds of motion per in-world day
export const ECO_YEAR = ECO_DAY * 365;
const POP_CAP = 420;
export const ECO_MAX_YEARS = 200;
/** A species holding this share of all life for DOMINANCE_YEARS wins outright. */
const DOMINANCE = 0.9;
const DOMINANCE_YEARS = 25;
const MAX_LINEAGES = 80;

/* ------------------------------------------------------------------ */
/*  World                                                              */
/* ------------------------------------------------------------------ */
export class World {
  mode: Mode;
  seed: number;
  rng: Rng;
  t = 0; // seconds
  steps = 0;
  agents: Agent[] = [];
  byId = new Map<number, Agent>();
  lineages: Lineage[] = [];
  events: SimEvent[] = [];
  history: { t: number; pop: number[] }[] = [];
  winner: number | null = null; // lineage idx, -1 = everyone died
  finished = false;
  nextId = 1;
  eventSeq = 0;
  linKills = new Map<number, number>();
  dom = { lin: -1, since: 0 };
  popAlive = 0;
  popCarn = 0;
  zone = { x: 0, z: 0, r: 62, tx: 0, tz: 0, tr: 62, phase: 0, nextAt: 35 };
  grass: Float32Array;
  biome: Uint8Array;
  grid = new Map<number, Agent[]>();
  allianceBreakAt = 4;
  alliancesBroken = false;

  static GRASS_N = 64;

  constructor(o: SimOptions) {
    this.mode = o.mode;
    this.seed = o.seed;
    this.rng = mulberry32(o.seed);
    const N = World.GRASS_N;
    this.grass = new Float32Array(N * N);
    this.biome = new Uint8Array(N * N);
    for (let i = 0; i < N; i++)
      for (let j = 0; j < N; j++) {
        const [x, z] = this.cellCenter(i, j);
        const b = biomeAt(x, z, o.seed);
        this.biome[i * N + j] = b;
        this.grass[i * N + j] = b === 2 ? 1 : b === 3 ? 0.7 : b === 1 ? 0.2 : b === 0 ? 0.5 : 0;
      }
    o.lineages.forEach((l) => this.lineages.push({ ...l, idx: this.lineages.length, born: 0 }));
    const per = o.perLineage ?? (o.mode === "battle" ? 1 : 4);
    for (const l of this.lineages) {
      const [cx, cz] = this.randomLand(l.genome.aquatic > 0.75);
      for (let k = 0; k < per; k++) {
        const g = per > 1 ? mutate(l.genome, 0.03, o.seed + this.nextId * 13) : l.genome;
        this.spawn(l.idx, g, cx + (this.rng() - 0.5) * 6, cz + (this.rng() - 0.5) * 6, 0, this.rng() * 0.4);
      }
    }
    if (o.mode === "battle") this.formAlliances();
    this.log(o.mode === "battle" ? `${this.agents.length} hybrids enter the arena. Only one will leave.` : `${this.lineages.length} species released into the wild.`, "info");
    this.sample();
  }

  /* ---------------- helpers ---------------- */
  cellCenter(i: number, j: number): [number, number] {
    const s = (HALF * 2) / World.GRASS_N;
    return [-HALF + (i + 0.5) * s, -HALF + (j + 0.5) * s];
  }
  cellOf(x: number, z: number) {
    const s = (HALF * 2) / World.GRASS_N;
    const i = Math.min(World.GRASS_N - 1, Math.max(0, Math.floor((x + HALF) / s)));
    const j = Math.min(World.GRASS_N - 1, Math.max(0, Math.floor((z + HALF) / s)));
    return i * World.GRASS_N + j;
  }
  biomeAtFast(x: number, z: number): Biome {
    return this.biome[this.cellOf(x, z)] as Biome;
  }
  randomLand(water = false): [number, number] {
    // battle royale drops everyone inside the first safe zone
    const span = this.mode === "battle" ? 90 : HALF * 1.5;
    for (let k = 0; k < 200; k++) {
      const x = (this.rng() - 0.5) * span, z = (this.rng() - 0.5) * span;
      const b = biomeAt(x, z, this.seed);
      if (water ? b === 0 : b !== 0 && b !== 4) return [x, z];
    }
    return [0, 0];
  }
  log(text: string, kind: SimEvent["kind"], lin?: number) {
    this.eventSeq++;
    this.events.push({ t: this.t, text, kind, lin });
    if (this.events.length > 400) this.events.splice(0, this.events.length - 400);
  }
  name(a: Agent) {
    const l = this.lineages[a.lin];
    return this.mode === "battle" ? l.name : `${l.name}${a.gen > 0 ? ` (gen ${a.gen})` : ""}`;
  }

  spawn(lin: number, g: Genome, x: number, z: number, gen: number, ageFrac: number) {
    const st = deriveStats(g);
    const lifeYears = 1.5 + g.lifespan * 16;
    const a: Agent = {
      id: this.nextId++, lin, genome: g, st, x, z, vx: 0, vz: 0, heading: this.rng() * Math.PI * 2,
      hp: st.hp, energy: 70, age: ageFrac * lifeYears * ECO_YEAR, lifespan: lifeYears * ECO_YEAR, state: S.Roam, target: -1,
      kills: 0, gen, alive: true, poison: 0, cooldown: 0, ally: -1, wx: x, wz: z, still: 0, repro: ECO_YEAR * 0.3, lastHit: -1, fear: new Set(),
      chase: 0, scale: 0.45 + Math.min(1, Math.log10(st.massKg / 0.005) / 6.4) * 1.5,
    };
    this.agents.push(a);
    this.byId.set(a.id, a);
    return a;
  }

  formAlliances() {
    const social = this.agents.filter((a) => a.genome.sociability > 0.6).sort((a, b) => b.st.hp - a.st.hp);
    let group = 0;
    for (let i = 0; i + 1 < social.length; i += 2) {
      social[i].ally = social[i + 1].ally = group++;
      this.log(`${this.name(social[i])} and ${this.name(social[i + 1])} form a pack alliance.`, "alliance", social[i].lin);
    }
  }

  alive() {
    return this.agents.filter((a) => a.alive);
  }

  /* ---------------- spatial grid ---------------- */
  rebuildGrid() {
    for (const c of this.grid.values()) c.length = 0; // reuse cell arrays, no per-step garbage
    for (const a of this.agents) {
      if (!a.alive) continue;
      const k = (Math.floor((a.x + HALF) / 10) << 8) | Math.floor((a.z + HALF) / 10);
      let c = this.grid.get(k);
      if (!c) this.grid.set(k, (c = []));
      c.push(a);
    }
  }
  private seenBuf: Agent[] = [];
  private ambushBuf: Agent[] = [];
  near(x: number, z: number, r: number, out: Agent[] = [], limit = Infinity) {
    out.length = 0;
    const r2 = r * r;
    const i0 = Math.floor((x - r + HALF) / 10), i1 = Math.floor((x + r + HALF) / 10);
    const j0 = Math.floor((z - r + HALF) / 10), j1 = Math.floor((z + r + HALF) / 10);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const c = this.grid.get((i << 8) | j);
        if (!c) continue;
        for (const a of c) {
          const dx = a.x - x, dz = a.z - z;
          if (dx * dx + dz * dz <= r2 && out.push(a) >= limit) return out;
        }
      }
    return out;
  }

  /* ---------------- combat model ---------------- */
  dps(a: Agent, onWater: boolean) {
    const bonus = onWater ? (a.st.swim > 0.5 ? 1.25 : 0.7) : 1;
    return (a.st.attack * bonus) / this.attackInterval(a) + a.st.venom * a.st.attack * 0.12;
  }
  attackInterval(a: Agent) {
    return 1.4 - a.genome.speed * 0.6;
  }
  /** Probability-like estimate that `a` beats `b` in a straight fight. */
  winChance(a: Agent, b: Agent) {
    const water = this.biomeAtFast(b.x, b.z) === 0;
    const aT = b.hp / Math.max(0.5, this.dps(a, water) * (1 - b.st.defense));
    const bT = a.hp / Math.max(0.5, this.dps(b, water) * (1 - a.st.defense));
    return bT / (aT + bT);
  }
  perceivedWin(a: Agent, b: Agent) {
    let p = this.winChance(a, b);
    // dimmer creatures misjudge fights; trauma makes them cautious
    const noise = (1 - a.st.intelligence) * 0.35;
    p += (((a.id * 928371 + b.id * 1237) % 1000) / 1000 - 0.5) * noise;
    if (a.fear.has(b.lin)) p -= 0.15;
    return p;
  }

  hit(a: Agent, b: Agent, mult = 1) {
    const water = this.biomeAtFast(b.x, b.z) === 0;
    const crit = this.rng() < 0.08 + a.st.intelligence * 0.07 ? 1.7 : 1;
    const bonus = water ? (a.st.swim > 0.5 ? 1.25 : 0.7) : 1;
    const dmg = a.st.attack * (0.8 + this.rng() * 0.4) * (1 - b.st.defense) * crit * mult * bonus;
    b.hp -= dmg;
    b.lastHit = a.id;
    if (a.st.venom > 0.2) b.poison = Math.max(b.poison, a.st.venom * a.st.attack * 0.25);
    // spikes / armour hurt attackers
    if (b.genome.spikes > 0.3) a.hp -= dmg * b.genome.spikes * 0.25;
    a.cooldown = this.attackInterval(a);
    if (b.hp <= 0) this.kill(b, a);
  }

  kill(b: Agent, by: Agent | undefined, cause = "") {
    if (!b.alive) return;
    b.alive = false;
    b.hp = 0;
    if (by) {
      by.kills++;
      this.linKills.set(by.lin, (this.linKills.get(by.lin) ?? 0) + 1);
      b.fear.add(by.lin);
      if (this.mode === "ecosystem") {
        by.energy = Math.min(100, by.energy + 40 + Math.min(1, b.st.massKg / Math.max(0.01, by.st.massKg)) * 60);
        by.state = S.Rest;
        by.target = -1;
      }
      const verb = by.state === S.Ambush ? "ambushed" : by.genome.venom > 0.5 ? "envenomated" : "defeated";
      if (this.mode === "battle" || this.rng() < 0.25) this.log(`${this.name(by)} ${verb} ${this.name(b)}.`, "kill", by.lin);
      if (by.ally >= 0 && by.ally === b.ally) this.log(`Betrayal! ${this.name(by)} turned on its ally ${this.name(b)}.`, "betrayal", by.lin);
    } else if (cause && (this.mode === "battle" || this.rng() < 0.15)) this.log(`${this.name(b)} ${cause}.`, "death", b.lin);
  }

  /* ---------------- main step ---------------- */
  step() {
    if (this.finished) return;
    this.steps++;
    this.t += DT;
    this.rebuildGrid();
    this.popAlive = this.popCarn = 0;
    for (const a of this.agents) if (a.alive) {
      this.popAlive++;
      if (a.genome.diet > 0.6) this.popCarn++;
    }
    if (this.mode === "battle") this.updateZone();
    else this.growGrass();

    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      if (!a.alive) continue;
      // decisions are staggered so each creature thinks ~3x a second
      // battle creatures think ~3x a second, grazing herds ~2x
      if ((this.steps + a.id) % (this.mode === "battle" ? 3 : 5) === 0) {
        if (this.mode === "battle") this.thinkBattle(a);
        else this.thinkEco(a);
      }
      this.act(a);
      this.move(a);
      this.vitals(a);
    }
    if (this.steps % 50 === 0) {
      this.agents = this.agents.filter((a) => a.alive);
      for (const id of [...this.byId.keys()]) if (!this.byId.get(id)!.alive) this.byId.delete(id);
    }
    if (this.steps % (this.mode === "battle" ? 10 : 40) === 0) this.sample();
    this.checkEnd();
  }

  sample() {
    const pop = new Array(this.lineages.length).fill(0);
    for (const a of this.agents) if (a.alive) pop[a.lin]++;
    this.history.push({ t: this.t, pop });
    if (this.history.length > 1500) this.history = this.history.filter((_, i) => i % 2 === 0);
  }

  checkEnd() {
    const lins = new Set<number>();
    for (const a of this.agents) if (a.alive) lins.add(a.lin);
    if (lins.size <= 1) {
      this.finished = true;
      this.winner = lins.size ? [...lins][0] : -1;
      this.sample();
      if (this.winner >= 0) {
        const w = this.lineages[this.winner];
        this.log(this.mode === "battle" ? `🏆 ${w.name} is the last creature standing!` : `🏆 ${w.name} has inherited the world.`, "win", this.winner);
      } else this.log("Every lineage has gone extinct. Nature wins.", "win");
    } else if (this.mode === "ecosystem" && this.steps % 40 === 0) {
      const pop = this.history[this.history.length - 1].pop;
      const total = pop.reduce((a, b) => a + b, 0);
      const top = pop.indexOf(Math.max(...pop));
      if (total && pop[top] / total >= DOMINANCE) {
        if (this.dom.lin !== top) this.dom = { lin: top, since: this.t };
        else if (this.t - this.dom.since > DOMINANCE_YEARS * ECO_YEAR) {
          this.finished = true;
          this.winner = top;
          this.log(`🏆 ${this.lineages[top].name} has ruled ${Math.round(DOMINANCE * 100)}% of the world for ${DOMINANCE_YEARS} years. Evolution has a winner.`, "win", top);
          return;
        }
      } else this.dom.lin = -1;
    }
    if (!this.finished && this.mode === "ecosystem" && this.t > ECO_YEAR * ECO_MAX_YEARS) {
      // time limit: call it for the most populous lineage
      const pop = this.history[this.history.length - 1].pop;
      this.finished = true;
      this.winner = pop.indexOf(Math.max(...pop));
      this.log(`🏆 After ${ECO_MAX_YEARS} years, ${this.lineages[this.winner].name} dominates the world.`, "win", this.winner);
    }
  }

  /* ---------------- battle royale ---------------- */
  updateZone() {
    const z = this.zone;
    if (this.t >= z.nextAt) {
      z.phase++;
      z.tr = Math.max(0, 62 * Math.pow(0.64, z.phase) - (z.phase > 5 ? 4 : 0));
      const ang = this.rng() * Math.PI * 2, d = (z.r - z.tr) * 0.5 * this.rng();
      z.tx = z.x + Math.cos(ang) * d;
      z.tz = z.z + Math.sin(ang) * d;
      z.nextAt = this.t + Math.max(18, 45 - z.phase * 4);
      this.log(`The safe zone is shrinking (phase ${z.phase}).`, "zone");
    }
    z.r += (z.tr - z.r) * 0.004;
    z.x += (z.tx - z.x) * 0.004;
    z.z += (z.tz - z.z) * 0.004;
  }

  thinkBattle(a: Agent) {
    const aliveCount = this.agents.reduce((n, b) => n + (b.alive ? 1 : 0), 0);
    if (!this.alliancesBroken && aliveCount <= this.allianceBreakAt) {
      this.alliancesBroken = true;
      if (this.agents.some((b) => b.alive && b.ally >= 0)) this.log("Only a few remain — every alliance is off.", "alliance");
    }
    const perception = a.st.perception * 1.3 * (a.genome.nocturnal > 0.6 ? 1.1 : 1);
    const seen = this.near(a.x, a.z, perception, this.seenBuf);
    let threat: Agent | null = null, threatP = 1, prey: Agent | null = null, preyScore = -1;
    for (const b of seen) {
      if (b === a || !b.alive) continue;
      if (!this.alliancesBroken && a.ally >= 0 && a.ally === b.ally) continue;
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      // camouflaged creatures sitting still are hard to spot
      if (b.state === S.Ambush && d > perception * (1 - b.st.stealth * 0.85)) continue;
      const p = this.perceivedWin(a, b);
      if (p < threatP && d < perception * 0.75) {
        threatP = p;
        threat = b;
      }
      const wounded = b.hp / b.st.hp < 0.4 ? 0.2 : 0;
      const busy = b.target >= 0 && b.target !== a.id ? 0.15 * a.st.intelligence * 2 : 0; // third-partying
      const score = p + wounded + busy - d / (perception * 4);
      if (score > preyScore) {
        preyScore = score;
        prey = b;
      }
    }
    const hpFrac = a.hp / a.st.hp;
    const z = this.zone;
    // smart creatures rotate early toward the *announced* safe zone
    const outside = Math.hypot(a.x - z.tx, a.z - z.tz) > Math.max(3, z.tr * (0.85 - a.st.intelligence * 0.25)) || Math.hypot(a.x - z.x, a.z - z.z) > z.r - 3;
    // as the zone tightens, everyone has to take riskier fights
    const brave = 0.55 - a.genome.aggression * 0.3 - z.phase * 0.04;

    const inStorm = Math.hypot(a.x - z.x, a.z - z.z) > z.r - 2;
    // only run from something that is actually coming for us (or too close for comfort)
    const pressing = threat && (threat.target === a.id || Math.hypot(threat.x - a.x, threat.z - a.z) < 7);
    if (threat && pressing && !inStorm && (threatP < 0.35 || (hpFrac < 0.3 && threatP < 0.6))) {
      const faster = a.st.speed > threat.st.speed * 1.05 || a.st.canFly;
      const cornered = !faster && Math.hypot(threat.x - a.x, threat.z - a.z) < 4;
      if (cornered && a.genome.aggression > 0.4) return this.setTarget(a, threat, S.Attack);
      if (!faster && a.st.stealth > 0.55 && this.biomeAtFast(a.x, a.z) === 3) return this.setState(a, S.Ambush);
      if (a.state !== S.Flee && a.hp < a.st.hp * 0.5 && this.rng() < 0.25) this.log(`Wounded, ${this.name(a)} retreats from ${this.name(threat)}.`, "info", a.lin);
      a.state = S.Flee;
      a.target = threat.id;
      return;
    }
    if (outside) {
      if (a.state !== S.Zone) {
        a.state = S.Zone;
        a.target = -1;
        a.wx = z.tx + (this.rng() - 0.5) * z.tr * 0.5;
        a.wz = z.tz + (this.rng() - 0.5) * z.tr * 0.5;
      }
      return;
    }
    if (prey && this.perceivedWin(a, prey) > brave) {
      const kite = a.st.venom > 0.35 && a.st.speed > prey.st.speed * 1.1;
      return this.setTarget(a, prey, kite ? S.Kite : S.Attack);
    }
    if (hpFrac < 0.6) return this.setState(a, S.Rest);
    if (a.st.stealth > 0.5 && this.biomeAtFast(a.x, a.z) === 3) return this.setState(a, S.Ambush);
    if (a.state !== S.Roam || Math.hypot(a.wx - a.x, a.wz - a.z) < 3) {
      a.state = S.Roam;
      a.target = -1;
      const r = Math.min(z.tr * 0.7, 40);
      a.wx = z.tx + (this.rng() - 0.5) * 2 * r;
      a.wz = z.tz + (this.rng() - 0.5) * 2 * r;
    }
  }

  setTarget(a: Agent, b: Agent, s: S) {
    a.state = s;
    a.target = b.id;
  }
  setState(a: Agent, s: S) {
    a.state = s;
    a.target = -1;
  }

  /* ---------------- ecosystem ---------------- */
  growGrass() {
    if (this.steps % 10 !== 0) return;
    const g = this.grass, b = this.biome;
    for (let i = 0; i < g.length; i++) {
      const cap = b[i] === 2 ? 1 : b[i] === 3 ? 0.75 : b[i] === 1 ? 0.25 : b[i] === 0 ? 0.5 : 0;
      if (g[i] < cap) g[i] = Math.min(cap, g[i] + 0.012);
    }
  }

  thinkEco(a: Agent) {
    const g = a.genome;
    // in big herds an animal only pays attention to the first few dozen neighbours it notices
    const seen = this.near(a.x, a.z, Math.min(20, a.st.perception), this.seenBuf, 40);
    const hunger = 1 - a.energy / 100;
    // 1. danger
    let threat: Agent | null = null, tp = 1;
    for (const b of seen) {
      if (b === a || b.lin === a.lin || b.genome.diet < 0.6) continue;
      const p = this.perceivedWin(a, b);
      if (p < tp) {
        tp = p;
        threat = b;
      }
    }
    if (threat && tp < 0.35 && (threat.state === S.Hunt || threat.state === S.Attack || Math.hypot(threat.x - a.x, threat.z - a.z) < 8)) {
      if (a.st.stealth > 0.65 && this.biomeAtFast(a.x, a.z) === 3) return this.setState(a, S.Ambush);
      a.state = S.Flee;
      a.target = threat.id;
      return;
    }
    // 2. food
    if (hunger > 0.35) {
      const wantsMeat = (g.diet > 0.6 && hunger > 0.5) || (g.diet > 0.35 && hunger > 0.75);
      if (wantsMeat) {
        if (a.state === S.Hunt && a.target >= 0 && this.byId.get(a.target)?.alive && a.chase < 25) return;
        let best: Agent | null = null, bs = 0.68 - g.aggression * 0.12;
        for (const b of seen) {
          if (b === a || b.lin === a.lin || b.age < 0) continue;
          // predators rarely take on other predators
          const p = this.perceivedWin(a, b) - Math.hypot(b.x - a.x, b.z - a.z) / 200 - (b.genome.diet > 0.6 ? 0.25 : 0);
          if (p > bs) {
            bs = p;
            best = b;
          }
        }
        if (best) {
          a.chase = 0;
          return this.setTarget(a, best, S.Hunt);
        }
      }
      if (g.diet < 0.75) {
        // look for the lushest grass around
        let bx = a.x, bz = a.z, bg = this.grass[this.cellOf(a.x, a.z)];
        for (let k = 0; k < 8; k++) {
          const ang = (k / 8) * Math.PI * 2 + this.rng();
          const r = 6 + this.rng() * a.st.perception * 0.6;
          const x = a.x + Math.cos(ang) * r, z = a.z + Math.sin(ang) * r;
          const gv = this.grass[this.cellOf(x, z)];
          const wet = this.biomeAtFast(x, z) === 0;
          if (gv > bg + 0.05 && (wet ? a.st.swim > 0.6 : !(a.st.swim > 0.85 && g.legPairs < 0.2))) {
            bg = gv;
            bx = x;
            bz = z;
          }
        }
        a.state = S.Graze;
        a.wx = bx;
        a.wz = bz;
        a.target = -1;
        return;
      }
    }
    // 3. reproduction
    const mature = a.age > a.lifespan * 0.15;
    if (mature && a.energy > 55 && a.repro <= 0) {
      let mate: Agent | null = null, md = Infinity;
      let other: Agent | null = null;
      for (const b of seen) {
        if (b === a || b.repro > 0 || b.energy < 45 || b.age < b.lifespan * 0.15) continue;
        const d = Math.hypot(b.x - a.x, b.z - a.z);
        if (b.lin === a.lin && d < md) {
          md = d;
          mate = b;
        } else if (b.lin !== a.lin && !other && g.sociability > 0.5 && b.genome.sociability > 0.5) other = b;
      }
      if (!mate && other && this.rng() < 0.03) mate = other; // rare cross-species hybridisation
      if (mate) return this.setTarget(a, mate, S.Mate);
    }
    // 4. herd / wander
    if (a.state !== S.Roam || Math.hypot(a.wx - a.x, a.wz - a.z) < 3) {
      a.state = S.Roam;
      a.target = -1;
      let hx = 0, hz = 0, n = 0;
      if (g.sociability > 0.5)
        for (const b of seen)
          if (b.lin === a.lin && b !== a) {
            hx += b.x;
            hz += b.z;
            n++;
          }
      if (n) {
        a.wx = hx / n + (this.rng() - 0.5) * 8;
        a.wz = hz / n + (this.rng() - 0.5) * 8;
      } else {
        a.wx = a.x + (this.rng() - 0.5) * 40;
        a.wz = a.z + (this.rng() - 0.5) * 40;
      }
    }
  }

  breed(a: Agent, b: Agent) {
    const alive = this.popAlive;
    a.repro = b.repro = ECO_YEAR * (0.35 + (1 - a.genome.fertility) * 0.5) * (a.genome.diet > 0.6 ? 2.2 : 1);
    a.energy -= 22;
    b.energy -= 22;
    if (alive >= POP_CAP) return;
    // food chain: the land can only carry so many predators
    if (a.genome.diet > 0.6 && this.popCarn > POP_CAP * 0.22) return;
    let lin = a.lin;
    if (a.lin !== b.lin) {
      if (this.lineages.length >= MAX_LINEAGES) return;
      const la = this.lineages[a.lin], lb = this.lineages[b.lin];
      const stem = la.name.split(" ")[0].slice(0, Math.ceil(la.name.split(" ")[0].length / 2)) + lb.name.split(" ")[0].slice(Math.floor(lb.name.split(" ")[0].length / 2)).toLowerCase();
      const same = this.lineages.filter((l) => l.name === stem || l.name.startsWith(stem + " ")).length;
      const nm = same ? `${stem} ${["II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"][same - 1] ?? same + 1}` : stem;
      const g = splice(a.genome, [{ genome: b.genome, pct: 0.5 }], this.seed + this.nextId);
      lin = this.lineages.length;
      this.lineages.push({ id: `wild-${lin}`, name: nm, genome: g, idx: lin, parents: [a.lin, b.lin], born: this.t });
      for (const h of this.history) h.pop.push(0);
      this.log(`A new species emerges: ${nm} (${la.name} × ${lb.name}).`, "species", lin);
    }
    const litter = 1 + Math.floor(a.genome.fertility * 2.4 + this.rng() * 0.8);
    for (let k = 0; k < litter && alive + k < POP_CAP; k++) {
      this.popAlive++;
      const g = mutate(splice(a.genome, [{ genome: b.genome, pct: 0.5 }], this.seed + this.nextId * 7), 0.04, this.seed + this.nextId * 11);
      const c = this.spawn(lin, g, a.x + (this.rng() - 0.5) * 2, a.z + (this.rng() - 0.5) * 2, Math.max(a.gen, b.gen) + 1, 0);
      c.energy = 55;
    }
    if (this.rng() < 0.06) this.log(`${this.name(a)} had ${litter} offspring.`, "birth", lin);
  }

  /* ---------------- acting & movement ---------------- */
  act(a: Agent) {
    a.cooldown -= DT;
    const tgt = a.target >= 0 ? this.byId.get(a.target) : undefined;
    if (a.target >= 0 && (!tgt || !tgt.alive)) {
      a.target = -1;
      if (a.state !== S.Flee) a.state = S.Roam;
      return;
    }
    if (a.state === S.Graze) {
      const c = this.cellOf(a.x, a.z);
      const bite = Math.min(this.grass[c], 0.02 * (0.5 + a.scale));
      this.grass[c] -= bite;
      a.energy = Math.min(100, a.energy + bite * 70 * (1.1 - a.genome.diet));
    }
    if (a.state === S.Ambush) {
      // pounce on anything that wanders close
      for (const b of this.near(a.x, a.z, 4 + a.st.reach, this.ambushBuf)) {
        if (b === a || b.lin === a.lin || (!this.alliancesBroken && a.ally >= 0 && a.ally === b.ally)) continue;
        if (this.mode === "ecosystem" && a.genome.diet < 0.5) continue;
        if (this.perceivedWin(a, b) > 0.4) {
          this.hit(a, b, 2.2);
          this.setTarget(a, b, S.Attack);
          break;
        }
      }
      return;
    }
    if (!tgt) return;
    const d = Math.hypot(tgt.x - a.x, tgt.z - a.z);
    const reach = a.st.reach + tgt.st.reach * 0.3 + 0.6;
    if (a.state === S.Mate && d < 2.5 + a.scale) {
      this.breed(a, tgt);
      this.setState(a, S.Roam);
      return;
    }
    if ((a.state === S.Attack || a.state === S.Hunt || a.state === S.Kite) && d < reach && a.cooldown <= 0) {
      this.hit(a, tgt);
      tgt.target = tgt.state === S.Flee ? tgt.target : a.id;
      if (tgt.state !== S.Flee && this.mode === "battle") tgt.state = S.Attack;
    }
  }

  move(a: Agent) {
    let tx = a.wx, tz = a.wz, speedMul = 0.45;
    const tgt = a.target >= 0 ? this.byId.get(a.target) : undefined;
    switch (a.state) {
      case S.Ambush:
      case S.Rest:
        speedMul = 0;
        break;
      case S.Flee:
        if (tgt) {
          const dx = a.x - tgt.x, dz = a.z - tgt.z, d = Math.hypot(dx, dz) || 1;
          tx = a.x + (dx / d) * 10;
          tz = a.z + (dz / d) * 10;
          // fleers bend toward the safe zone / centre instead of running into a wall
          const c = this.mode === "battle" ? { x: this.zone.tx, z: this.zone.tz } : { x: 0, z: 0 };
          const cd = Math.hypot(c.x - a.x, c.z - a.z) || 1;
          const pull = (0.25 + a.st.intelligence * 0.5) * Math.min(1, cd / 30) * 10;
          tx += ((c.x - a.x) / cd) * pull;
          tz += ((c.z - a.z) / cd) * pull;
        }
        speedMul = 1;
        break;
      case S.Attack:
      case S.Hunt:
        if (tgt) {
          tx = tgt.x + tgt.vx * 0.5 * a.st.intelligence; // lead the target
          tz = tgt.z + tgt.vz * 0.5 * a.st.intelligence;
        }
        speedMul = a.state === S.Hunt && tgt && Math.hypot(tgt.x - a.x, tgt.z - a.z) > 12 ? 0.6 : 1;
        break;
      case S.Kite:
        if (tgt) {
          const d = Math.hypot(tgt.x - a.x, tgt.z - a.z) || 1;
          const back = a.cooldown > 0.2 || tgt.poison > 0;
          const dir = back ? -1 : 1;
          tx = a.x + ((tgt.x - a.x) / d) * 6 * dir;
          tz = a.z + ((tgt.z - a.z) / d) * 6 * dir;
        }
        speedMul = 1;
        break;
      case S.Mate:
        if (tgt) {
          tx = tgt.x;
          tz = tgt.z;
        }
        speedMul = 0.6;
        break;
      case S.Zone:
        speedMul = 0.9;
        break;
      case S.Graze:
        speedMul = Math.hypot(tx - a.x, tz - a.z) > 2 ? 0.4 : 0;
        break;
    }
    const b = this.biomeAtFast(a.x, a.z);
    let sp = a.st.speed * speedMul;
    if (b === 0 && !a.st.canFly) sp *= 0.3 + a.st.swim * 0.9;
    if (b !== 0 && a.st.swim > 0.85 && a.genome.legPairs < 0.2 && !a.st.canFly) sp *= 0.25; // fish out of water
    if (b === 3) sp *= 0.85;
    if (a.hp / a.st.hp < 0.25) sp *= 0.75;
    const dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz);
    const want = d > 0.3 ? sp : 0;
    const ux = d > 0 ? dx / d : 0, uz = d > 0 ? dz / d : 0;
    a.vx += (ux * want - a.vx) * 0.25;
    a.vz += (uz * want - a.vz) * 0.25;
    a.x += a.vx * DT;
    a.z += a.vz * DT;
    // keep inside the world; steep rim pushes back
    const r = Math.hypot(a.x, a.z), lim = HALF * 0.92;
    if (r > lim) {
      a.x *= lim / r;
      a.z *= lim / r;
    }
    if (a.vx * a.vx + a.vz * a.vz > 0.04) a.heading = Math.atan2(a.vz, a.vx);
  }

  vitals(a: Agent) {
    if (a.poison > 0) {
      a.hp -= a.poison * DT * (1 - a.st.defense * 0.5);
      a.poison = Math.max(0, a.poison - DT * 2);
      if (a.hp <= 0) return this.kill(a, this.byId.get(a.lastHit), "succumbed to venom");
    }
    if (this.mode === "battle") {
      const z = this.zone;
      if (Math.hypot(a.x - z.x, a.z - z.z) > z.r) {
        a.hp -= a.st.hp * (0.012 + z.phase * 0.01) * DT;
        if (a.hp <= 0) return this.kill(a, undefined, "was consumed by the closing zone");
      }
      if (a.state === S.Rest || a.state === S.Ambush) a.hp = Math.min(a.st.hp, a.hp + a.st.hp * 0.012 * DT);
      return;
    }
    // ecosystem metabolism
    a.age += DT;
    a.repro -= DT;
    const moving = Math.hypot(a.vx, a.vz) / Math.max(1, a.st.speed);
    a.energy -= DT * (0.035 + a.st.metabolism * 0.04) * (1 + moving * 0.8);
    if (a.state === S.Hunt) {
      a.chase += DT;
      if (a.chase > 25) this.setState(a, S.Rest); // gave up the chase, catch breath
    }
    if (a.hp < a.st.hp) a.hp = Math.min(a.st.hp, a.hp + a.st.hp * 0.004 * DT);
    if (a.state === S.Rest && (this.steps + a.id) % 80 === 0) a.state = S.Roam;
    if (a.energy <= 0) return this.kill(a, undefined, "starved");
    if (a.age > a.lifespan) return this.kill(a, undefined, `died of old age at ${Math.round(a.age / ECO_YEAR)} years`);
  }

  /* ---------------- snapshot for the renderer ---------------- */
  static STRIDE = 9;
  snapshot() {
    const live = this.agents.filter((a) => a.alive);
    const buf = new Float32Array(live.length * World.STRIDE);
    live.forEach((a, i) => {
      buf.set([a.id, a.lin, a.x, a.z, a.heading, a.state, a.hp / a.st.hp, a.scale, Math.min(1, Math.hypot(a.vx, a.vz) / Math.max(1, a.st.speed))], i * World.STRIDE);
    });
    return buf;
  }
}

export function groundY(x: number, z: number, seed: number) {
  return Math.max(0, heightAt(x, z, seed));
}
