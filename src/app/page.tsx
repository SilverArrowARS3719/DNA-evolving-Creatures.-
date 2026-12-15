"use client";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { ANIMALS, ANIMAL_BY_ID } from "@/data/animals";
import { CreatureViewer } from "@/components/CreatureStage";
import { RadarChart } from "@/components/ui";
import { mutate, splice } from "@/lib/genome";
import { PARENT_COLORS, suggestName, useLab } from "@/lib/lab";
import { OPEN_WORLD_MIN, newId, useCollection, type SavedCreature } from "@/lib/store";

const DEMO = splice(ANIMAL_BY_ID["house-cat"].genome, [{ genome: ANIMAL_BY_ID["ostrich"].genome, pct: 0.35 }], 7);

export default function Dashboard() {
  const { creatures, loaded, load, remove, rename, replaceAll, add } = useCollection();
  const resetLab = useLab((s) => s.reset);
  const [open, setOpen] = useState<SavedCreature | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => void load(), [load]);

  const featured = creatures[0]?.genome ?? DEMO;
  const first = loaded && creatures.length === 0;
  const unlocked = creatures.length >= OPEN_WORLD_MIN;

  const exportAll = () => {
    const blob = new Blob([JSON.stringify(creatures)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "genesis-lab-creatures.json";
    a.click();
  };
  const importAll = async (f: File) => {
    try {
      const data = JSON.parse(await f.text()) as SavedCreature[];
      if (!Array.isArray(data) || !data.every((c) => c.id && c.genome && c.name)) throw new Error("bad file");
      const known = new Set(creatures.map((c) => c.id));
      await replaceAll([...data.filter((c) => !known.has(c.id)), ...creatures]);
    } catch {
      alert("That file is not a Genesis Lab collection.");
    }
  };
  const seedRandom = async () => {
    for (let i = 0; i < OPEN_WORLD_MIN; i++) {
      const base = ANIMALS[Math.floor(Math.random() * ANIMALS.length)];
      const donor = ANIMALS[Math.floor(Math.random() * ANIMALS.length)];
      const pct = 0.1 + Math.random() * 0.4;
      const donors = [{ animalId: donor.id, pct }];
      const g = mutate(splice(base.genome, [{ genome: donor.genome, pct }], i * 31 + Date.now()), 0.05, i);
      await add({ id: newId(), name: suggestName(base.id, donors), genome: g, baseId: base.id, donors, createdAt: Date.now() + i, thumbnail: null });
    }
  };

  return (
    <main className="min-h-screen lab-grid">
      <section className="relative h-[78vh] min-h-[520px] overflow-hidden border-b border-line">
        <div className="absolute inset-y-0 right-0 w-full md:w-[68%]">
          <CreatureViewer genome={featured} className="!absolute inset-0" />
        </div>
        <div className="absolute inset-0 bg-gradient-to-r from-ink via-ink/70 to-transparent pointer-events-none" />
        <div className="relative h-full max-w-7xl mx-auto px-6 flex flex-col justify-center pointer-events-none">
          <div className="font-mono text-[11px] tracking-[0.4em] text-helix uppercase">Genesis Lab · {ANIMALS.length} genomes on file</div>
          <h1 className="text-5xl sm:text-7xl font-semibold tracking-tight mt-4 max-w-2xl leading-[0.95]">
            Splice life.
            <br />
            <span className="text-helix">Watch it evolve.</span>
          </h1>
          <p className="text-[#b6bfd8] mt-5 max-w-lg text-lg">
            Take a real animal&apos;s DNA, rewrite its genes, splice in another species, and watch a brand new creature grow in front of you.
          </p>
          <div className="mt-8 flex flex-wrap gap-3 pointer-events-auto">
            <Link href="/lab" onClick={resetLab} className="rounded-full bg-helix text-ink font-semibold px-7 py-3.5 shadow-[0_0_50px_rgba(60,242,198,0.35)] hover:scale-[1.03] transition">
              {first || !loaded ? "Create your first hybrid creature" : "Create more creatures"} →
            </Link>
            <Link
              href={unlocked ? "/world" : "#world"}
              className={`rounded-full px-6 py-3.5 border transition ${unlocked ? "border-splice text-splice hover:bg-splice/10" : "border-line text-mute"}`}
            >
              {unlocked ? "Enter the Open World" : `Open World · ${creatures.length}/${OPEN_WORLD_MIN}`}
            </Link>
          </div>
        </div>
        {!creatures.length && <div className="absolute right-8 bottom-6 text-xs text-mute font-mono">preview: house cat × 35% ostrich</div>}
      </section>

      <div className="max-w-7xl mx-auto px-6 py-12 space-y-12">
        <section id="world" className="glass rounded-2xl p-6 flex flex-col md:flex-row md:items-center gap-6">
          <div className="flex-1">
            <h2 className="text-xl font-semibold">{unlocked ? "The Open World is ready" : "Open World — locked"}</h2>
            <p className="text-sm text-mute mt-1">
              {unlocked
                ? "Release your hybrids into a living world: a tactical battle royale, or an ecosystem where they hunt, breed and evolve over years."
                : `Create ${OPEN_WORLD_MIN - creatures.length} more hybrid${OPEN_WORLD_MIN - creatures.length === 1 ? "" : "s"} to unlock a world where they fight for survival.`}
            </p>
            <div className="mt-4 h-2 rounded-full bg-line overflow-hidden">
              <motion.div className="h-full bg-gradient-to-r from-helix to-splice" initial={{ width: 0 }} animate={{ width: `${Math.min(1, creatures.length / OPEN_WORLD_MIN) * 100}%` }} />
            </div>
          </div>
          {unlocked ? (
            <Link href="/world" className="rounded-xl bg-splice text-white font-semibold px-6 py-3 text-center">
              Enter Open World
            </Link>
          ) : (
            <span className="font-mono text-3xl text-mute">
              {creatures.length}
              <span className="text-lg">/{OPEN_WORLD_MIN}</span>
            </span>
          )}
        </section>

        <section>
          <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
            <div>
              <h2 className="text-2xl font-semibold">Your creatures</h2>
              <p className="text-sm text-mute">{creatures.length ? `${creatures.length} hybrid${creatures.length > 1 ? "s" : ""} engineered` : "Nothing here yet. Your first hybrid will appear here."}</p>
            </div>
            <div className="flex gap-2 text-xs">
              {process.env.NODE_ENV === "development" && (
                <button onClick={seedRandom} className="px-3 py-2 rounded-lg border border-dashed border-line text-mute hover:text-white">
                  dev: +25 random
                </button>
              )}
              <button onClick={() => fileRef.current?.click()} className="px-3 py-2 rounded-lg border border-line text-mute hover:text-white">
                Import
              </button>
              <button onClick={exportAll} disabled={!creatures.length} className="px-3 py-2 rounded-lg border border-line text-mute hover:text-white disabled:opacity-40">
                Export
              </button>
              <input ref={fileRef} type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && importAll(e.target.files[0])} />
            </div>
          </div>
          <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {creatures.map((c, i) => (
              <motion.button
                key={c.id}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i, 12) * 0.04 }}
                onClick={() => setOpen(c)}
                className="text-left glass rounded-2xl overflow-hidden group hover:border-helix/40 transition"
              >
                <div className="aspect-[4/3] bg-[#070b16] relative overflow-hidden">
                  {c.thumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.thumbnail} alt={`${c.name}, a hybrid creature`} className="w-full h-full object-cover group-hover:scale-105 transition duration-500" />
                  ) : (
                    <div className="w-full h-full grid place-items-center text-5xl">{ANIMAL_BY_ID[c.baseId]?.emoji ?? "🧬"}</div>
                  )}
                </div>
                <div className="p-4">
                  <div className="font-semibold text-lg truncate">{c.name}</div>
                  <Lineage c={c} />
                </div>
              </motion.button>
            ))}
            <Link href="/lab" onClick={resetLab} className="rounded-2xl border border-dashed border-line grid place-items-center min-h-48 text-mute hover:text-helix hover:border-helix/50 transition">
              <span className="text-center">
                <span className="text-3xl block">+</span>
                {creatures.length ? "Create more creatures" : "Create your first hybrid creature"}
              </span>
            </Link>
          </div>
        </section>
      </div>

      <AnimatePresence>
        {open && (
          <CreatureModal
            c={creatures.find((x) => x.id === open.id) ?? open}
            onClose={() => setOpen(null)}
            onDelete={async () => {
              await remove(open.id);
              setOpen(null);
            }}
            onRename={(n) => rename(open.id, n)}
          />
        )}
      </AnimatePresence>
    </main>
  );
}

function Lineage({ c }: { c: SavedCreature }) {
  const base = ANIMAL_BY_ID[c.baseId];
  const basePct = 1 - c.donors.reduce((s, d) => s + d.pct, 0);
  return (
    <div className="mt-1 text-xs text-mute">
      <span style={{ color: PARENT_COLORS[0] }}>
        {base?.name ?? "Unknown"} {Math.round(basePct * 100)}%
      </span>
      {c.donors.map((d, i) => (
        <span key={i} style={{ color: PARENT_COLORS[i + 1] }}>
          {" "}
          · {ANIMAL_BY_ID[d.animalId]?.name} {Math.round(d.pct * 100)}%
        </span>
      ))}
    </div>
  );
}

function CreatureModal({ c, onClose, onDelete, onRename }: { c: SavedCreature; onClose: () => void; onDelete: () => void; onRename: (n: string) => void }) {
  const [name, setName] = useState(c.name);
  const created = useMemo(() => new Date(c.createdAt).toLocaleDateString(), [c.createdAt]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <motion.div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm grid place-items-center p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div
        role="dialog"
        aria-modal
        aria-label={c.name}
        initial={{ scale: 0.95, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.95, opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
        className="glass rounded-3xl overflow-hidden w-full max-w-5xl grid md:grid-cols-[1fr_320px] h-[min(680px,90vh)]"
      >
        <div className="relative min-h-72">
          <CreatureViewer genome={c.genome} className="!absolute inset-0" />
          <p className="absolute left-4 bottom-3 text-xs text-mute pointer-events-none">Drag to rotate · scroll to zoom</p>
        </div>
        <div className="p-6 flex flex-col gap-4 overflow-y-auto scroll-thin">
          <div>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => name.trim() && name !== c.name && onRename(name.trim())}
              aria-label="Creature name"
              className="text-2xl font-semibold bg-transparent w-full outline-none border-b border-transparent focus:border-helix"
            />
            <Lineage c={c} />
            <div className="text-xs text-mute mt-1">Engineered {created}</div>
          </div>
          <div className="flex justify-center">
            <RadarChart genome={c.genome} />
          </div>
          <div className="mt-auto flex gap-2">
            <button onClick={onClose} className="flex-1 rounded-xl border border-line py-2.5 text-sm">
              Close
            </button>
            <button
              onClick={() => confirm(`Release ${c.name} into the void? This deletes it.`) && onDelete()}
              className="rounded-xl border border-splice/40 text-splice px-4 py-2.5 text-sm hover:bg-splice/10"
            >
              Delete
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
