/// <reference lib="webworker" />
import { DT, ECO_MAX_YEARS, ECO_YEAR, STATE_LABEL, World, type SimOptions } from "./engine";

export type ToWorker =
  | { type: "init"; opts: SimOptions }
  | { type: "speed"; value: number } // sim seconds per real second; 0 = paused
  | { type: "skip" }
  | { type: "follow"; id: number };

export interface AgentDetail {
  id: number;
  lin: number;
  state: string;
  hp: number;
  maxHp: number;
  energy: number;
  ageYears: number;
  kills: number;
  gen: number;
  ally: number;
}

export interface Frame {
  type: "frame";
  t: number;
  buf: Float32Array;
  events: World["events"];
  pop: number[];
  history?: World["history"];
  lineages?: { idx: number; name: string; genome: World["lineages"][number]["genome"]; parents?: [number, number] }[];
  zone: { x: number; z: number; r: number; phase: number };
  finished: boolean;
  winner: number | null;
  skipping: boolean;
  progress: number;
  follow: AgentDetail | null;
  kills: [number, number][]; // [lineage, kills] for leaderboard
}

let world: World | null = null;
let speed = 1;
let skipping = false;
let follow = -1;
let carry = 0;
let sentSeq = 0;
let sentLineages = 0;
let lastTick = performance.now();
let frames = 0;

function progress(w: World) {
  if (w.finished) return 1;
  if (w.mode === "ecosystem") return w.t / (ECO_YEAR * ECO_MAX_YEARS);
  const alive = w.popAlive || w.alive().length;
  return 1 - (alive - 1) / Math.max(1, w.lineages.length - 1);
}

function post() {
  const w = world!;
  const fresh = Math.min(w.events.length, w.eventSeq - sentSeq);
  const events = fresh > 0 ? w.events.slice(w.events.length - fresh) : [];
  sentSeq = w.eventSeq;
  const last = w.history[w.history.length - 1];
  const f = w.byId.get(follow);
  const frame: Frame = {
    type: "frame",
    t: w.t,
    buf: w.snapshot(),
    events,
    pop: last.pop,
    history: frames++ % 10 === 0 || w.finished ? w.history : undefined,
    lineages: w.lineages.length !== sentLineages ? w.lineages.slice(sentLineages).map((l) => ({ idx: l.idx, name: l.name, genome: l.genome, parents: l.parents })) : undefined,
    zone: { x: w.zone.x, z: w.zone.z, r: w.zone.r, phase: w.zone.phase },
    finished: w.finished,
    winner: w.winner,
    skipping,
    progress: progress(w),
    follow: f && f.alive ? { id: f.id, lin: f.lin, state: STATE_LABEL[f.state], hp: f.hp, maxHp: f.st.hp, energy: f.energy, ageYears: f.age / ECO_YEAR, kills: f.kills, gen: f.gen, ally: f.ally } : null,
    kills: [...w.linKills.entries()],
  };
  sentLineages = w.lineages.length;
  (self as unknown as Worker).postMessage(frame, [frame.buf.buffer]);
}

function tick() {
  const now = performance.now();
  const realDt = Math.min(0.25, (now - lastTick) / 1000);
  lastTick = now;
  if (world && !world.finished) {
    const budget = skipping ? 180 : 24; // ms of CPU per tick
    const start = performance.now();
    if (skipping) {
      while (!world.finished && performance.now() - start < budget) for (let i = 0; i < 20 && !world.finished; i++) world.step();
    } else {
      carry += realDt * speed;
      // never fall into a death spiral: drop time we can't afford
      while (carry >= DT && !world.finished) {
        world.step();
        carry -= DT;
        if (performance.now() - start > budget) {
          carry = 0;
          break;
        }
      }
    }
    if (world.finished) skipping = false;
  }
  if (world) post();
}

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  if (m.type === "init") {
    world = new World(m.opts);
    sentSeq = 0;
    sentLineages = 0;
    skipping = false;
    carry = 0;
    frames = 0;
    post();
  } else if (m.type === "speed") {
    speed = m.value;
    skipping = false;
  } else if (m.type === "skip") skipping = true;
  else if (m.type === "follow") follow = m.id;
};

setInterval(tick, 33);
