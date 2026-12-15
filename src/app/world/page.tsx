"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CreatureViewer } from "@/components/CreatureStage";
import { RadarChart } from "@/components/ui";
import type { LiveState } from "@/components/world/WorldScene";
import { deriveStats, type Genome } from "@/lib/genome";
import { OPEN_WORLD_MIN, newId, useCollection } from "@/lib/store";
import { ECO_DAY, ECO_YEAR, type Mode, type SimEvent } from "@/sim/engine";
import type { Frame, ToWorker } from "@/sim/world.worker";

const WorldScene = dynamic(() => import("@/components/world/WorldScene").then((m) => m.WorldScene), { ssr: false });

const SPEEDS = [
  { label: "❚❚", v: 0, title: "Pause" },
  { label: "1×", v: 1 },
  { label: "10×", v: 10 },
  { label: "100×", v: 100 },
  { label: "1000×", v: 1000 },
];

interface LineageInfo {
  idx: number;
  name: string;
  genome: Genome;
  parents?: [number, number];
  color: string;
}

function fmtTime(mode: Mode, t: number) {
  if (mode === "battle") {
    const m = Math.floor(t / 60), s = Math.floor(t % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
  }
  const y = Math.floor(t / ECO_YEAR) + 1;
  const d = Math.floor((t % ECO_YEAR) / ECO_DAY) + 1;
  return `Year ${y} · Day ${d}`;
}

export default function WorldPage() {
  const { creatures, loaded, load } = useCollection();
  useEffect(() => void load(), [load]);
  const [run, setRun] = useState<{ mode: Mode; ids: string[]; seed: number } | null>(null);

  if (!loaded) return <main className="min-h-dvh grid place-items-center text-mute font-mono text-sm">Loading your collection…</main>;
  if (creatures.length < OPEN_WORLD_MIN)
    return (
      <main className="min-h-dvh grid place-items-center p-6">
        <div className="glass rounded-2xl p-8 max-w-md text-center">
          <h1 className="font-display text-2xl font-semibold">Open World is locked</h1>
          <p className="text-mute mt-2">
            You have {creatures.length} of {OPEN_WORLD_MIN} hybrids. Create {OPEN_WORLD_MIN - creatures.length} more to release them into the world.
          </p>
          <Link href="/lab" className="inline-block mt-6 rounded-xl bg-helix text-ink font-semibold px-6 py-3">Create more creatures</Link>
        </div>
      </main>
    );
  if (!run) return <Setup onStart={setRun} />;
  return <Running key={run.seed} run={run} onExit={() => setRun(null)} />;
}

/* ------------------------------------------------------------------ */
/*  Setup                                                              */
/* ------------------------------------------------------------------ */
function Setup({ onStart }: { onStart: (r: { mode: Mode; ids: string[]; seed: number }) => void }) {
  const creatures = useCollection((s) => s.creatures);
  const [mode, setMode] = useState<Mode>("battle");
  const [picked, setPicked] = useState<Set<string>>(() => new Set(creatures.map((c) => c.id)));
  const toggle = (id: string) => setPicked((p) => {
    const n = new Set(p);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
  const enough = picked.size >= OPEN_WORLD_MIN;
  const modes: { id: Mode; title: string; blurb: string; points: string[] }[] = [
    {
      id: "battle",
      title: "Battle Royale",
      blurb: "One of each hybrid enters. The safe zone closes. Only one walks out.",
      points: ["Creatures judge every fight before taking it", "Ambush from forests, hit-and-run with venom", "Pack alliances that break when few are left", "Pick off wounded fighters, retreat to heal"],
    },
    {
      id: "ecosystem",
      title: "Ecosystem + Breeding",
      blurb: "A living world that runs for years. Grass regrows, predators hunt, herds breed.",
      points: ["Offspring inherit spliced DNA plus mutations", "Rare cross-species matings create new species", "Hunger, old age and the food chain decide who lasts", `The last lineage, or the biggest after 250 years, wins`],
    },
  ];
  return (
    <main className="min-h-dvh lab-grid">
      <header className="flex items-center justify-between px-6 py-4 border-b border-line">
        <Link href="/" className="font-display font-semibold flex items-center gap-2"><span className="text-helix">◈</span> Genesis Lab</Link>
        <span className="font-mono text-xs text-mute">Open World</span>
      </header>
      <div className="max-w-6xl mx-auto px-6 py-10">
        <h1 className="font-display text-4xl font-semibold tracking-tight">Release your hybrids</h1>
        <p className="text-mute mt-2 max-w-2xl">Choose how the world works, then pick who goes in. Everything runs live in your browser and you control time.</p>
        <div className="grid md:grid-cols-2 gap-4 mt-8">
          {modes.map((m) => (
            <button
              key={m.id}
              onClick={() => setMode(m.id)}
              className={`text-left rounded-2xl p-6 border transition-colors ${mode === m.id ? "border-helix bg-helix/10" : "border-line bg-panel/60 hover:border-mute"}`}
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xl font-semibold">{m.title}</h2>
                <span className={`size-4 rounded-full border-2 ${mode === m.id ? "border-helix bg-helix" : "border-mute"}`} />
              </div>
              <p className="text-mute mt-2 text-sm">{m.blurb}</p>
              <ul className="mt-4 space-y-1.5 text-sm">
                {m.points.map((p) => <li key={p} className="flex gap-2"><span className="text-helix">▸</span>{p}</li>)}
              </ul>
            </button>
          ))}
        </div>
        <div className="flex items-end justify-between mt-10">
          <div>
            <h2 className="font-display text-xl font-semibold">Roster</h2>
            <p className="text-mute text-sm">{picked.size} selected · at least {OPEN_WORLD_MIN} needed</p>
          </div>
          <div className="flex gap-2 text-sm">
            <button className="px-3 py-1.5 rounded-lg border border-line hover:border-mute" onClick={() => setPicked(new Set(creatures.map((c) => c.id)))}>Select all</button>
            <button className="px-3 py-1.5 rounded-lg border border-line hover:border-mute" onClick={() => setPicked(new Set())}>Clear</button>
          </div>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-8 gap-2 mt-4">
          {creatures.map((c) => (
            <button
              key={c.id}
              onClick={() => toggle(c.id)}
              className={`rounded-xl overflow-hidden border text-left transition ${picked.has(c.id) ? "border-helix" : "border-line opacity-45"}`}
            >
              <div className="aspect-square bg-panel" style={c.thumbnail ? undefined : { background: `radial-gradient(circle at 40% 35%, ${c.genome.primary}, ${c.genome.secondary} 70%)` }}>
                {c.thumbnail && <img src={c.thumbnail} alt="" className="size-full object-cover" />}
              </div>
              <div className="px-2 py-1.5 text-xs truncate">{c.name}</div>
            </button>
          ))}
        </div>
        <div className="sticky bottom-4 mt-8 flex justify-end">
          <button
            disabled={!enough}
            onClick={() => onStart({ mode, ids: [...picked], seed: (Math.random() * 1e9) | 0 })}
            className="rounded-xl bg-helix text-ink font-semibold px-8 py-3.5 shadow-[0_0_40px_-8px_#3cf2c6] disabled:opacity-40 disabled:shadow-none"
          >
            {enough ? `Start ${mode === "battle" ? "Battle Royale" : "Ecosystem"} →` : `Select ${OPEN_WORLD_MIN - picked.size} more`}
          </button>
        </div>
      </div>
    </main>
  );
}

/* ------------------------------------------------------------------ */
/*  Running world                                                      */
/* ------------------------------------------------------------------ */
function Running({ run, onExit }: { run: { mode: Mode; ids: string[]; seed: number }; onExit: () => void }) {
  const creatures = useCollection((s) => s.creatures);
  const add = useCollection((s) => s.add);
  const workerRef = useRef<Worker | null>(null);
  const live = useRef<LiveState>({
    seed: run.seed,
    mode: run.mode,
    buf: new Float32Array(0),
    lineages: [],
    zone: { x: 0, z: 0, r: 999 },
    display: new Map(),
    follow: -1,
    frameNo: 0,
  }).current;
  const [frame, setFrame] = useState<Frame | null>(null);
  const [lineages, setLineages] = useState<LineageInfo[]>([]);
  const [events, setEvents] = useState<SimEvent[]>([]);
  const [history, setHistory] = useState<Frame["history"]>([]);
  const [speed, setSpeed] = useState(1);
  const [follow, setFollow] = useState(-1);
  const [version, setVersion] = useState(0);
  const [saved, setSaved] = useState(false);
  const lastUi = useRef(0);

  useEffect(() => {
    const w = new Worker(new URL("../../sim/world.worker.ts", import.meta.url), { type: "module" });
    workerRef.current = w;
    const roster = run.ids.map((id) => creatures.find((c) => c.id === id)!).filter(Boolean);
    let lastPopKey = "";
    w.onmessage = (e: MessageEvent<Frame>) => {
      const f = e.data;
      live.buf = f.buf;
      live.zone = f.zone;
      if (f.lineages) {
        const fresh = f.lineages.map((l) => ({ ...l, color: `hsl(${(l.idx * 137.508) % 360} 72% 62%)` }));
        live.lineages = [...live.lineages, ...fresh];
        setLineages((p) => [...p, ...fresh]);
        setVersion((v) => v + 1);
      }
      if (f.events.length) setEvents((p) => [...f.events.reverse(), ...p].slice(0, 120));
      if (f.history) setHistory(f.history);
      // herds mount/unmount when a lineage appears or dies out
      const popKey = f.pop.map((p) => (p > 0 ? 1 : 0)).join("");
      if (popKey !== lastPopKey) {
        lastPopKey = popKey;
        setVersion((v) => v + 1);
      }
      const now = performance.now();
      if (now - lastUi.current > 150 || f.finished) {
        lastUi.current = now;
        setFrame(f);
      }
    };
    w.postMessage({ type: "init", opts: { mode: run.mode, seed: run.seed, lineages: roster.map((c) => ({ id: c.id, name: c.name, genome: c.genome })) } } satisfies ToWorker);
    return () => w.terminate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const send = (m: ToWorker) => workerRef.current?.postMessage(m);
  const setSpeedTo = (v: number) => {
    setSpeed(v);
    send({ type: "speed", value: v });
  };
  const pick = (id: number) => {
    setFollow(id);
    live.follow = id;
    send({ type: "follow", id });
    setVersion((v) => v + 1);
  };
  const unfollow = () => pick(-1);
  // drop the follow when the creature dies
  useEffect(() => {
    if (follow >= 0 && frame && !frame.follow) {
      live.follow = -1;
      setFollow(-1);
    }
  }, [frame, follow, live]);

  const pop = frame?.pop ?? [];
  const kills = useMemo(() => new Map(frame?.kills ?? []), [frame]);
  const board = useMemo(
    () =>
      lineages
        .map((l) => ({ ...l, pop: pop[l.idx] ?? 0, kills: kills.get(l.idx) ?? 0 }))
        .sort((a, b) => b.pop - a.pop || b.kills - a.kills)
        .filter((l) => l.pop > 0 || run.mode === "battle"),
    [lineages, pop, kills, run.mode],
  );
  const aliveLins = board.filter((l) => l.pop > 0).length;
  const totalPop = pop.reduce((a, b) => a + b, 0);
  const winner = frame?.finished && frame.winner != null && frame.winner >= 0 ? lineages[frame.winner] : null;
  const followLin = frame?.follow ? lineages[frame.follow.lin] : null;

  const followFirst = (lin: number) => {
    for (let i = 0; i < live.buf.length; i += 9) if (live.buf[i + 1] === lin) return pick(live.buf[i]);
  };

  return (
    <main className="fixed inset-0 bg-ink overflow-hidden">
      <div className="absolute inset-0">
        <WorldScene live={live} version={version} onPick={pick} />
      </div>

      {/* top bar */}
      <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center gap-2 pointer-events-none">
        <div className="glass rounded-xl px-4 py-2.5 flex items-center gap-4 pointer-events-auto">
          <button onClick={onExit} className="text-mute hover:text-white text-sm">← Exit</button>
          <div>
            <div className="text-[10px] uppercase tracking-widest text-mute font-mono">{run.mode === "battle" ? "Battle Royale" : "Ecosystem"}</div>
            <div className="font-display font-semibold tabular-nums">{frame ? fmtTime(run.mode, frame.t) : "—"}</div>
          </div>
          <div className="text-sm font-mono text-mute tabular-nums">
            {run.mode === "battle" ? `${totalPop} alive` : `${totalPop} creatures · ${aliveLins} species`}
          </div>
        </div>
        <div className="glass rounded-xl p-1.5 flex items-center gap-1 pointer-events-auto">
          {SPEEDS.map((s) => (
            <button
              key={s.v}
              title={s.title ?? `${s.label} speed`}
              onClick={() => setSpeedTo(s.v)}
              disabled={frame?.finished}
              className={`px-3 py-1.5 rounded-lg text-sm font-mono transition-colors ${speed === s.v && !frame?.skipping ? "bg-helix text-ink" : "hover:bg-white/10"}`}
            >
              {s.label}
            </button>
          ))}
          <button
            onClick={() => send({ type: "skip" })}
            disabled={frame?.finished || frame?.skipping}
            className="ml-1 px-3 py-1.5 rounded-lg text-sm font-semibold bg-splice/90 text-white disabled:opacity-40"
          >
            Skip to end ⏭
          </button>
        </div>
      </div>
      {frame?.skipping && (
        <div className="absolute z-20 left-1/2 -translate-x-1/2 top-1/2 -translate-y-1/2 glass rounded-2xl px-6 py-5 w-80 text-center">
          <div className="font-display font-semibold">Fast-forwarding to the end</div>
          <div className="text-xs text-mute font-mono mt-1">{fmtTime(run.mode, frame.t)} · {Math.round(frame.progress * 100)}%</div>
          <div className="h-1.5 rounded bg-line mt-3 overflow-hidden"><div className="h-full bg-splice transition-[width] duration-300" style={{ width: `${frame.progress * 100}%` }} /></div>
          <button onClick={() => setSpeedTo(speed || 1)} className="mt-4 text-xs text-mute hover:text-white underline underline-offset-4">Stop and watch from here</button>
        </div>
      )}

      {/* leaderboard */}
      <aside className="absolute left-3 top-24 bottom-52 w-64 glass rounded-xl flex flex-col overflow-hidden max-md:hidden">
        <div className="px-4 pt-3 pb-2 text-xs uppercase tracking-widest text-mute font-mono">{run.mode === "battle" ? "Contestants" : "Species"}</div>
        <div className="overflow-y-auto scroll-thin px-2 pb-2">
          {board.map((l) => (
            <button
              key={l.idx}
              onClick={() => l.pop > 0 && followFirst(l.idx)}
              className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-sm ${l.pop > 0 ? "hover:bg-white/5" : "opacity-35 line-through"} ${followLin?.idx === l.idx ? "bg-white/10" : ""}`}
            >
              <span className="size-2.5 rounded-full shrink-0" style={{ background: l.color }} />
              <span className="truncate flex-1">{l.name}{l.parents && <span className="text-[10px] text-amber ml-1">NEW</span>}</span>
              {run.mode === "ecosystem" && <span className="font-mono text-xs tabular-nums text-mute">{l.pop}</span>}
              {l.kills > 0 && <span className="font-mono text-xs tabular-nums text-splice">{l.kills}⚔</span>}
            </button>
          ))}
        </div>
      </aside>

      {/* event feed */}
      <aside className="absolute right-3 top-24 w-80 max-h-[45vh] glass rounded-xl flex flex-col overflow-hidden max-md:hidden">
        <div className="px-4 pt-3 pb-2 text-xs uppercase tracking-widest text-mute font-mono">Live feed</div>
        <div className="overflow-y-auto scroll-thin px-4 pb-3 space-y-1.5 text-sm">
          {events.map((e, i) => (
            <div key={`${e.t}-${i}-${e.text}`} className="flex gap-2">
              <span className="font-mono text-[10px] text-mute pt-0.5 w-14 shrink-0 tabular-nums">{run.mode === "battle" ? fmtTime("battle", e.t) : `Y${Math.floor(e.t / ECO_YEAR) + 1}`}</span>
              <span className={EVENT_COLOR[e.kind]}>{e.text}</span>
            </div>
          ))}
        </div>
      </aside>

      {/* population chart */}
      <div className="absolute left-3 right-3 md:right-auto md:w-[520px] bottom-3 h-44 glass rounded-xl p-3">
        <div className="text-xs uppercase tracking-widest text-mute font-mono mb-1">Population</div>
        <PopulationChart history={history ?? []} lineages={lineages} mode={run.mode} />
      </div>

      {/* inspector */}
      <AnimatePresence>
        {frame?.follow && followLin && (
          <motion.aside
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="absolute right-3 bottom-3 w-80 glass rounded-xl p-4"
          >
            <div className="flex items-start justify-between">
              <div>
                <div className="font-display text-lg font-semibold">{followLin.name}</div>
                <div className="text-xs text-mute font-mono">
                  {frame.follow.state}
                  {run.mode === "ecosystem" && ` · gen ${frame.follow.gen} · ${frame.follow.ageYears.toFixed(1)} yrs`}
                </div>
              </div>
              <button onClick={unfollow} className="text-mute hover:text-white text-sm">✕</button>
            </div>
            <Bar label="Health" v={frame.follow.hp / frame.follow.maxHp} color="#3cf2c6" />
            {run.mode === "ecosystem" && <Bar label="Energy" v={frame.follow.energy / 100} color="#ffc861" />}
            <div className="flex items-center gap-3 mt-2">
              <RadarChart genome={followLin.genome} size={120} color={followLin.color} />
              <StatList genome={followLin.genome} kills={frame.follow.kills} ally={frame.follow.ally} />
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {!frame?.follow && frame && !frame.finished && (
        <div className="absolute bottom-52 md:bottom-4 right-4 text-xs text-mute font-mono pointer-events-none">Click a creature to follow it · drag to orbit</div>
      )}

      {/* winner */}
      <AnimatePresence>
        {frame?.finished && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="absolute inset-0 bg-ink/80 backdrop-blur-sm grid place-items-center p-6">
            <motion.div initial={{ scale: 0.94, y: 20 }} animate={{ scale: 1, y: 0 }} transition={{ type: "spring", damping: 18 }} className="glass rounded-3xl overflow-hidden max-w-3xl w-full grid md:grid-cols-2">
              <div className="relative aspect-square bg-black/40">
                {winner && <CreatureViewer genome={winner.genome} className="!absolute inset-0" />}
              </div>
              <div className="p-8 flex flex-col">
                <div className="text-xs uppercase tracking-widest text-amber font-mono">{winner ? (run.mode === "battle" ? "Last one standing" : "Dominant species") : "Extinction"}</div>
                <h2 className="font-display text-4xl font-semibold mt-2">{winner ? winner.name : "Nobody survived"}</h2>
                <p className="text-mute mt-3">
                  {winner
                    ? run.mode === "battle"
                      ? `Won after ${fmtTime("battle", frame.t)} with ${kills.get(winner.idx) ?? 0} knockouts.`
                      : `Ruled the world after ${Math.max(1, Math.round(frame.t / ECO_YEAR))} years${winner.parents ? `, a species that evolved in the wild from ${lineages[winner.parents[0]].name} × ${lineages[winner.parents[1]].name}` : ""}.`
                    : "The world outlived every lineage."}
                </p>
                {winner && <div className="mt-4"><StatList genome={winner.genome} kills={kills.get(winner.idx) ?? 0} /></div>}
                <div className="mt-auto pt-6 flex flex-wrap gap-2">
                  <button onClick={onExit} className="rounded-xl bg-helix text-ink font-semibold px-5 py-3">Run another world</button>
                  {winner?.parents && (
                    <button
                      disabled={saved}
                      onClick={async () => {
                        await add({ id: newId(), name: winner.name, genome: winner.genome, baseId: "wild", donors: [], createdAt: Date.now(), thumbnail: null });
                        setSaved(true);
                      }}
                      className="rounded-xl border border-line px-5 py-3 disabled:opacity-50"
                    >
                      {saved ? "Saved ✓" : "Save new species"}
                    </button>
                  )}
                  <Link href="/" className="rounded-xl border border-line px-5 py-3">Dashboard</Link>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}

const EVENT_COLOR: Record<SimEvent["kind"], string> = {
  kill: "text-white",
  birth: "text-helix/90",
  species: "text-amber font-semibold",
  alliance: "text-sky-300",
  betrayal: "text-splice font-semibold",
  zone: "text-splice/90",
  death: "text-mute",
  info: "text-mute",
  win: "text-amber font-semibold",
};

function Bar({ label, v, color }: { label: string; v: number; color: string }) {
  return (
    <div className="mt-3">
      <div className="flex justify-between text-xs text-mute font-mono"><span>{label}</span><span>{Math.round(Math.max(0, v) * 100)}%</span></div>
      <div className="h-1.5 rounded bg-line mt-1 overflow-hidden"><div className="h-full rounded transition-[width] duration-300" style={{ width: `${Math.max(0, Math.min(1, v)) * 100}%`, background: color }} /></div>
    </div>
  );
}

function StatList({ genome, kills, ally }: { genome: Genome; kills?: number; ally?: number }) {
  const s = deriveStats(genome);
  const rows: [string, string][] = [
    ["Mass", s.massKg < 1 ? `${Math.round(s.massKg * 1000)} g` : `${Math.round(s.massKg)} kg`],
    ["Attack", s.attack.toFixed(0)],
    ["Armour", `${Math.round(s.defense * 100)}%`],
    ["Speed", s.speed.toFixed(1)],
    ["Brains", `${Math.round(s.intelligence * 100)}`],
  ];
  if (s.venom > 0.2) rows.push(["Venom", `${Math.round(s.venom * 100)}`]);
  if (kills) rows.push(["Kills", `${kills}`]);
  if (ally != null && ally >= 0) rows.push(["Pack", `#${ally + 1}`]);
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs font-mono">
      {rows.map(([k, v]) => (
        <div key={k} className="contents"><dt className="text-mute">{k}</dt><dd className="tabular-nums">{v}</dd></div>
      ))}
    </dl>
  );
}

function PopulationChart({ history, lineages, mode }: { history: NonNullable<Frame["history"]>; lineages: LineageInfo[]; mode: Mode }) {
  const W = 496, H = 118;
  const paths = useMemo(() => {
    if (history.length < 2) return [];
    const n = lineages.length;
    // keep the chart readable: top 14 lineages by peak, everyone else grouped
    const peak = new Array(n).fill(0);
    for (const h of history) h.pop.forEach((p, i) => (peak[i] = Math.max(peak[i], p)));
    const top = [...peak.keys()].sort((a, b) => peak[b] - peak[a]).slice(0, 14);
    const maxTotal = Math.max(1, ...history.map((h) => h.pop.reduce((a, b) => a + b, 0)));
    const t0 = history[0].t, t1 = history[history.length - 1].t || 1;
    const xs = history.map((h) => ((h.t - t0) / Math.max(1e-6, t1 - t0)) * W);
    const base = history.map(() => 0);
    const layers: { d: string; color: string; key: string }[] = [];
    const series = [...top.map((i) => ({ key: `l${i}`, color: lineages[i]?.color ?? "#888", get: (h: (typeof history)[number]) => h.pop[i] ?? 0 })), {
      key: "rest",
      color: "#5a6275",
      get: (h: (typeof history)[number]) => h.pop.reduce((a, p, i) => a + (top.includes(i) ? 0 : p), 0),
    }];
    for (const s of series) {
      const lo = base.slice();
      history.forEach((h, k) => (base[k] += s.get(h)));
      const y = (v: number) => H - (v / maxTotal) * H;
      const up = xs.map((x, k) => `${x.toFixed(1)},${y(base[k]).toFixed(1)}`).join(" L");
      const down = xs.map((x, k) => `${x.toFixed(1)},${y(lo[k]).toFixed(1)}`).reverse().join(" L");
      layers.push({ d: `M${up} L${down} Z`, color: s.color, key: s.key });
    }
    return layers;
  }, [history, lineages]);
  if (!paths.length) return <div className="h-[118px] grid place-items-center text-xs text-mute">Collecting data…</div>;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[118px]" preserveAspectRatio="none" role="img" aria-label={`${mode === "battle" ? "Survivors" : "Population per species"} over time`}>
      {paths.map((p) => <path key={p.key} d={p.d} fill={p.color} fillOpacity={0.85} stroke="#05070d" strokeWidth={0.4} />)}
    </svg>
  );
}
