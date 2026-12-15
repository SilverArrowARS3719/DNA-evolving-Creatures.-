"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ANIMAL_BY_ID, type Animal } from "@/data/animals";
import { CreatureViewer } from "@/components/CreatureStage";
import { EvolutionSequence } from "@/components/EvolutionSequence";
import { AnimalFactsGrid, AnimalPicker, DnaStrand, GeneSlider, RadarChart } from "@/components/ui";
import { DISCRETE_OPTIONS, GENE_INFO, deriveStats, type DiscreteGene, type GeneGroup, type Genome } from "@/lib/genome";
import { MAX_DONORS, PARENT_COLORS, computeGenome, geneSources, suggestName, useLab, type LabStage } from "@/lib/lab";
import { newId, useCollection } from "@/lib/store";

const STEPS: { id: LabStage; label: string }[] = [
  { id: "choose", label: "Choose DNA" },
  { id: "engineer", label: "Engineer" },
  { id: "evolve", label: "Evolve" },
  { id: "name", label: "Name" },
];

export default function LabPage() {
  const lab = useLab();
  const load = useCollection((s) => s.load);
  useEffect(() => void load(), [load]);

  const genome = useMemo(
    () => (lab.baseId ? computeGenome(lab.baseId, lab.donors, lab.edits, lab.mutations, lab.seed) : null),
    [lab.baseId, lab.donors, lab.edits, lab.mutations, lab.seed],
  );

  return (
    <main className="h-screen flex flex-col lab-grid overflow-hidden">
      <header className="flex items-center gap-6 px-5 py-3 border-b border-line bg-ink/80 backdrop-blur z-10">
        <Link href="/" className="font-semibold tracking-tight flex items-center gap-2">
          <span className="text-helix">◈</span> Genesis Lab
        </Link>
        <ol className="hidden md:flex items-center gap-2 text-xs">
          {STEPS.map((s, i) => {
            const active = s.id === lab.stage;
            const done = STEPS.findIndex((x) => x.id === lab.stage) > i;
            return (
              <li key={s.id} className="flex items-center gap-2">
                <span className={`flex items-center gap-2 px-2.5 py-1 rounded-full border ${active ? "border-helix text-helix" : done ? "border-line text-[#cfd6ea]" : "border-transparent text-mute"}`}>
                  <span className="font-mono">{String(i + 1).padStart(2, "0")}</span> {s.label}
                </span>
                {i < STEPS.length - 1 && <span className="text-line">—</span>}
              </li>
            );
          })}
        </ol>
      </header>
      <div className="flex-1 min-h-0">
        {lab.stage === "choose" && <ChooseStage />}
        {lab.stage === "engineer" && genome && <EngineerStage genome={genome} />}
        {lab.stage === "evolve" && genome && <EvolveStage genome={genome} />}
        {lab.stage === "name" && genome && <NameStage genome={genome} />}
      </div>
    </main>
  );
}

/* ------------------------------------------------------------------ */
function ChooseStage() {
  const pickBase = useLab((s) => s.pickBase);
  const [sel, setSel] = useState<Animal>(ANIMAL_BY_ID["house-cat"]);
  return (
    <div className="h-full grid lg:grid-cols-[minmax(340px,440px)_minmax(0,1fr)]">
      <section className="p-5 border-r border-line bg-ink/70 flex flex-col min-h-0">
        <h1 className="text-xl font-semibold">Choose an animal to change the DNA from</h1>
        <p className="text-sm text-mute mt-1 mb-4">Its genome becomes the base of your hybrid. You can splice in other species next.</p>
        <div className="flex-1 min-h-0">
          <AnimalPicker selected={sel.id} onPick={setSel} />
        </div>
      </section>
      <section className="relative min-h-[50vh]">
        <CreatureViewer genome={sel.genome} className="!absolute inset-0" />
        <div className="absolute left-5 top-5 glass rounded-xl p-4 w-[min(380px,calc(100%-40px))]">
          <div className="flex items-center gap-3">
            <span className="text-3xl">{sel.emoji}</span>
            <div>
              <h2 className="text-lg font-semibold leading-tight">{sel.name}</h2>
              <p className="text-xs italic text-mute">
                {sel.facts.scientific} · {sel.facts.cls}
              </p>
            </div>
          </div>
          <div className="mt-3">
            <AnimalFactsGrid a={sel} />
          </div>
        </div>
        <div className="absolute right-5 bottom-5">
          <button onClick={() => pickBase(sel.id)} className="rounded-full bg-helix text-ink font-semibold px-6 py-3 shadow-[0_0_40px_rgba(60,242,198,0.35)] hover:scale-[1.03] transition">
            Use {sel.name} DNA →
          </button>
        </div>
      </section>
    </div>
  );
}

/** "Surprise me": splice 1–3 random animals into the current base at random strengths. */
function surprise(lab: ReturnType<typeof useLab.getState>) {
  const ids = Object.keys(ANIMAL_BY_ID).filter((id) => id !== lab.baseId);
  const n = 1 + Math.floor(Math.random() * MAX_DONORS);
  for (let i = lab.donors.length - 1; i >= 0; i--) lab.removeDonor(i);
  for (let i = 0; i < n; i++) {
    lab.addDonor(ids[Math.floor(Math.random() * ids.length)]);
    const d = useLab.getState().donors[i];
    lab.setDonor(i, { ...d, pct: 0.15 + Math.random() * (0.6 / n) });
  }
}

/* ------------------------------------------------------------------ */
type Tab = "splice" | "body" | "skin" | "behaviour";
const TAB_GROUPS: Record<Exclude<Tab, "splice">, GeneGroup[]> = {
  body: ["Body", "Limbs", "Head", "Tail & Wings"],
  skin: ["Skin", "Markings"],
  behaviour: ["Behaviour"],
};
const DISCRETE_IN_GROUP: Partial<Record<GeneGroup, DiscreteGene[]>> = {
  Head: ["earType", "hornType"],
  "Tail & Wings": ["tailType", "wingType"],
  Skin: ["covering", "pattern"],
};

function EngineerStage({ genome }: { genome: Genome }) {
  const lab = useLab();
  const base = ANIMAL_BY_ID[lab.baseId!];
  const [tab, setTab] = useState<Tab>("splice");
  const sources = geneSources(lab.baseId!, lab.donors, lab.edits, genome);
  const colorOf: Record<string, string> = { [base.id]: PARENT_COLORS[0], edited: "#ffc861", mutated: "#c58bff" };
  lab.donors.forEach((d, i) => (colorOf[d.animalId] = PARENT_COLORS[i + 1]));
  const basePct = 1 - Math.min(1, lab.donors.reduce((s, d) => s + d.pct, 0));
  const stats = deriveStats(genome);

  return (
    <div className="h-full grid lg:grid-cols-[minmax(0,1fr)_420px]">
      <section className="relative min-h-[45vh] min-w-0 flex flex-col">
        <div className="relative flex-1">
          <CreatureViewer genome={genome} className="!absolute inset-0" />
          <div className="absolute left-5 top-5 glass rounded-xl p-4 w-64">
            <div className="text-[10px] uppercase tracking-[0.2em] text-mute">Genome composition</div>
            <div className="flex h-2.5 rounded-full overflow-hidden mt-2">
              <div style={{ width: `${basePct * 100}%`, background: PARENT_COLORS[0] }} />
              {lab.donors.map((d, i) => (
                <div key={i} style={{ width: `${d.pct * 100}%`, background: PARENT_COLORS[i + 1] }} />
              ))}
            </div>
            <ul className="mt-2 space-y-1 text-xs">
              <li className="flex justify-between">
                <span style={{ color: PARENT_COLORS[0] }}>
                  {base.emoji} {base.name}
                </span>
                <span className="font-mono">{Math.round(basePct * 100)}%</span>
              </li>
              {lab.donors.map((d, i) => (
                <li key={i} className="flex justify-between">
                  <span style={{ color: PARENT_COLORS[i + 1] }}>
                    {ANIMAL_BY_ID[d.animalId].emoji} {ANIMAL_BY_ID[d.animalId].name}
                  </span>
                  <span className="font-mono">{Math.round(d.pct * 100)}%</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex justify-center">
              <RadarChart genome={genome} size={180} />
            </div>
            <div className="grid grid-cols-2 gap-x-3 text-[11px] font-mono text-mute mt-1">
              <span>mass {stats.massKg < 1 ? `${Math.round(stats.massKg * 1000)} g` : `${Math.round(stats.massKg)} kg`}</span>
              <span>speed {stats.speed.toFixed(1)}</span>
              <span>hp {stats.hp}</span>
              <span>atk {stats.attack}</span>
              <span className="col-span-2">{stats.canFly ? "✈ can fly" : stats.swim > 0.6 ? "≈ swimmer" : "◼ land dweller"}</span>
            </div>
          </div>
        </div>
        <div className="border-t border-line bg-ink/90 px-4 py-3">
          <DnaStrand genome={genome} sources={sources} colors={colorOf} />
          <div className="flex gap-4 mt-2 text-[10px] text-mute font-mono">
            <span style={{ color: PARENT_COLORS[0] }}>■ {base.name}</span>
            {lab.donors.map((d, i) => (
              <span key={i} style={{ color: PARENT_COLORS[i + 1] }}>
                ■ {ANIMAL_BY_ID[d.animalId].name}
              </span>
            ))}
            <span className="text-amber">■ hand-edited</span>
            <span style={{ color: "#c58bff" }}>■ mutation</span>
          </div>
        </div>
      </section>

      <aside className="border-l border-line bg-ink/85 flex flex-col min-h-0">
        <div className="flex border-b border-line" role="tablist">
          {(["splice", "body", "skin", "behaviour"] as Tab[]).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`flex-1 py-3 text-xs uppercase tracking-wider border-b-2 transition ${tab === t ? "border-helix text-white" : "border-transparent text-mute hover:text-white"}`}>
              {t === "splice" ? "DNA Splice" : t}
            </button>
          ))}
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto scroll-thin p-4">
          {tab === "splice" ? <SplicePanel /> : <GenePanel genome={genome} groups={TAB_GROUPS[tab]} />}
        </div>
        <div className="p-4 border-t border-line flex gap-2">
          <button onClick={() => surprise(lab)} className="px-4 py-3 rounded-xl border border-amber/50 text-amber text-sm hover:bg-amber/10" title="Splice in random animals">
            🎲 Surprise
          </button>
          <button onClick={() => lab.mutateNow()} className="px-4 py-3 rounded-xl border border-[#c58bff]/50 text-[#d9b8ff] text-sm hover:bg-[#c58bff]/10" title="Apply a random mutation">
            ☢ Mutate
          </button>
          <button onClick={() => lab.setStage("evolve")} className="flex-1 rounded-xl bg-gradient-to-r from-helix to-[#7cf7da] text-ink font-semibold py-3 shadow-[0_0_40px_rgba(60,242,198,0.3)] hover:brightness-110">
            Create Hybrid ⟶
          </button>
        </div>
      </aside>
    </div>
  );
}

function SplicePanel() {
  const lab = useLab();
  const [picking, setPicking] = useState(false);
  const base = ANIMAL_BY_ID[lab.baseId!];
  const used = [lab.baseId!, ...lab.donors.map((d) => d.animalId)];
  const totalDonor = lab.donors.reduce((s, d) => s + d.pct, 0);
  return (
    <div className="space-y-4">
      <p className="text-sm text-mute">
        Take a share of another animal&apos;s DNA and swap it into the <span className="text-white">{base.name}</span> genome. Every % you add removes the same % of {base.name} DNA.
      </p>
      {lab.donors.map((d, i) => {
        const a = ANIMAL_BY_ID[d.animalId];
        const max = Math.min(0.9, 0.9 - (totalDonor - d.pct));
        return (
          <div key={i} className="rounded-xl border border-line bg-[#0a0f1e] p-3">
            <div className="flex items-center justify-between">
              <span className="font-medium" style={{ color: PARENT_COLORS[i + 1] }}>
                {a.emoji} {a.name}
              </span>
              <button onClick={() => lab.removeDonor(i)} className="text-xs text-mute hover:text-splice" aria-label={`Remove ${a.name}`}>
                remove
              </button>
            </div>
            <GeneSlider label={`${a.name} DNA share`} value={d.pct} low="0%" high={`${Math.round(max * 100)}%`} color={PARENT_COLORS[i + 1]} onChange={(v) => lab.setDonor(i, { ...d, pct: Math.min(v, max) })} />
            <p className="text-[11px] text-mute">
              +{Math.round(d.pct * 100)}% {a.name} · −{Math.round(d.pct * 100)}% {base.name}
            </p>
          </div>
        );
      })}
      {lab.donors.length < MAX_DONORS &&
        (picking ? (
          <div className="rounded-xl border border-line p-3 h-[420px] flex flex-col">
            <div className="flex justify-between mb-2 text-sm">
              <span>Pick a donor species</span>
              <button className="text-mute text-xs" onClick={() => setPicking(false)}>
                cancel
              </button>
            </div>
            <div className="flex-1 min-h-0">
              <AnimalPicker
                compact
                exclude={used}
                onPick={(a) => {
                  lab.addDonor(a.id);
                  setPicking(false);
                }}
              />
            </div>
          </div>
        ) : (
          <button onClick={() => setPicking(true)} className="w-full rounded-xl border border-dashed border-splice/50 text-splice py-4 hover:bg-splice/5">
            + Add donor DNA {lab.donors.length ? `(${lab.donors.length}/${MAX_DONORS})` : ""}
          </button>
        ))}
      {lab.mutations > 0 && <p className="text-xs text-[#d9b8ff]">☢ {lab.mutations} random mutation{lab.mutations > 1 ? "s" : ""} applied</p>}
    </div>
  );
}

function GenePanel({ genome, groups }: { genome: Genome; groups: GeneGroup[] }) {
  const lab = useLab();
  return (
    <div className="space-y-6">
      {groups.map((grp) => (
        <section key={grp}>
          <h3 className="text-[11px] uppercase tracking-[0.2em] text-mute mb-1">{grp}</h3>
          {DISCRETE_IN_GROUP[grp]?.map((k) => (
            <label key={k} className="flex items-center justify-between text-xs py-1.5">
              <span className="text-[#cfd6ea]">{k.replace(/Type$/, " type").replace(/^./, (c) => c.toUpperCase())}</span>
              <select
                value={genome[k]}
                onChange={(e) => lab.setGene(k, e.target.value as never)}
                className={`bg-[#0a0f1e] border rounded-md px-2 py-1 ${k in lab.edits ? "border-amber" : "border-line"}`}
              >
                {DISCRETE_OPTIONS[k].map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            </label>
          ))}
          {grp === "Skin" && (
            <div className="flex gap-3 py-2">
              {(["primary", "secondary", "belly", "accent"] as const).map((k) => (
                <label key={k} className="flex-1 text-[11px] text-mute">
                  {k}
                  <input type="color" value={genome[k]} onChange={(e) => lab.setGene(k, e.target.value)} className="block w-full h-8 mt-1 rounded bg-transparent border border-line cursor-pointer" />
                </label>
              ))}
            </div>
          )}
          {GENE_INFO.filter((g) => g.group === grp).map((g) => (
            <GeneSlider
              key={g.key}
              label={g.label}
              locus={g.locus}
              low={g.low}
              high={g.high}
              value={genome[g.key]}
              edited={g.key in lab.edits}
              onReset={() => lab.resetGene(g.key)}
              onChange={(v) => lab.setGene(g.key, g.key === "legPairs" ? Math.round(v * 4) / 4 : v)}
            />
          ))}
        </section>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
function EvolveStage({ genome }: { genome: Genome }) {
  const lab = useLab();
  const base = ANIMAL_BY_ID[lab.baseId!];
  const donors = lab.donors.map((d, i) => ({ name: ANIMAL_BY_ID[d.animalId].name, pct: d.pct, color: PARENT_COLORS[i + 1] }));
  const [from] = useState(base.genome);
  const [to] = useState(genome);
  const onDone = useCallback(() => lab.setStage("name"), [lab]);
  return <EvolutionSequence from={from} to={to} baseName={base.name} donors={donors} onDone={onDone} />;
}

function NameStage({ genome }: { genome: Genome }) {
  const lab = useLab();
  const add = useCollection((s) => s.add);
  const count = useCollection((s) => s.creatures.length);
  const router = useRouter();
  const [name, setName] = useState(() => suggestName(lab.baseId!, lab.donors));
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!name.trim()) return;
    setSaving(true);
    const thumb = captureThumbnail();
    await add({ id: newId(), name: name.trim(), genome, baseId: lab.baseId!, donors: lab.donors, createdAt: Date.now(), thumbnail: thumb });
    lab.reset();
    router.push("/");
  };

  return (
    <div className="h-full relative" id="name-stage">
      <CreatureViewer genome={genome} preserve className="!absolute inset-0" />
      <div className="absolute left-1/2 -translate-x-1/2 top-6 text-center pointer-events-none">
        <div className="font-mono text-[11px] tracking-[0.35em] text-helix uppercase">Specimen #{String(count + 1).padStart(3, "0")}</div>
        <p className="text-mute text-sm mt-1">Drag to spin it around · scroll to zoom</p>
      </div>
      <AnimatePresence>
        <motion.form
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.6 }}
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
          className="absolute left-1/2 -translate-x-1/2 bottom-8 glass rounded-2xl p-5 w-[min(460px,calc(100%-32px))]"
        >
          <label htmlFor="cname" className="text-sm text-mute">
            Name your creature
          </label>
          <div className="flex gap-2 mt-2">
            <input id="cname" autoFocus value={name} maxLength={32} onChange={(e) => setName(e.target.value)} className="flex-1 rounded-lg bg-[#0a0f1e] border border-line px-3 py-2.5 text-lg outline-none focus:border-helix" />
            <button type="button" onClick={() => setName(suggestName(lab.baseId!, [...lab.donors].reverse()) + ["", "on", "ix", "a", "ar"][Math.floor(Math.random() * 5)])} className="px-3 rounded-lg border border-line text-mute hover:text-white" title="Suggest a name">
              ↻
            </button>
          </div>
          <div className="flex gap-2 mt-4">
            <button type="button" onClick={() => lab.setStage("engineer")} className="px-4 py-2.5 rounded-xl border border-line text-sm text-mute hover:text-white">
              Back to lab
            </button>
            <button type="submit" disabled={saving || !name.trim()} className="flex-1 rounded-xl bg-helix text-ink font-semibold py-2.5 disabled:opacity-50">
              {saving ? "Saving…" : "Save creature"}
            </button>
          </div>
        </motion.form>
      </AnimatePresence>
    </div>
  );
}

function captureThumbnail(): string | null {
  const src = document.querySelector<HTMLCanvasElement>("#name-stage canvas");
  if (!src) return null;
  const w = 480, h = Math.round((src.height / src.width) * 480);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  c.getContext("2d")!.drawImage(src, 0, 0, w, h);
  return c.toDataURL("image/jpeg", 0.82);
}
