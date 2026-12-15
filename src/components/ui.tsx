"use client";
import { useMemo, useState } from "react";
import { ANIMALS, ANIMAL_CLASSES, type Animal, type AnimalClass } from "@/data/animals";
import { CONTINUOUS_GENES, geneSequence, radarStats, type Genome } from "@/lib/genome";

export function RadarChart({ genome, size = 190, color = "#3cf2c6" }: { genome: Genome; size?: number; color?: string }) {
  const stats = radarStats(genome);
  const c = size / 2;
  const r = size / 2 - 26;
  const pt = (i: number, v: number) => {
    const a = (i / stats.length) * Math.PI * 2 - Math.PI / 2;
    return [c + Math.cos(a) * r * v, c + Math.sin(a) * r * v];
  };
  const poly = stats.map((s, i) => pt(i, Math.max(0.04, s.value / 100)).join(",")).join(" ");
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={stats.map((s) => `${s.label} ${Math.round(s.value)}`).join(", ")}>
      {[0.25, 0.5, 0.75, 1].map((k) => (
        <polygon key={k} points={stats.map((_, i) => pt(i, k).join(",")).join(" ")} fill="none" stroke="#1c2540" strokeWidth={1} />
      ))}
      <polygon points={poly} fill={color} fillOpacity={0.22} stroke={color} strokeWidth={1.6} style={{ transition: "all .3s" }} />
      {stats.map((s, i) => {
        const [x, y] = pt(i, 1.2);
        return (
          <text key={s.label} x={x} y={y} fill="#8a93ad" fontSize={10} textAnchor="middle" dominantBaseline="middle" fontFamily="var(--font-mono)">
            {s.label}
          </text>
        );
      })}
    </svg>
  );
}

/** A scrolling DNA strand: each gene is a 12-base codon run coloured by the parent it came from. */
export function DnaStrand({ genome, sources, colors }: { genome: Genome; sources?: Record<string, string>; colors?: Record<string, string> }) {
  const runs = CONTINUOUS_GENES.map((k) => ({ k, seq: geneSequence(k, genome[k]), src: sources?.[k] }));
  const row = (
    <div className="flex shrink-0">
      {runs.map((r) => (
        <span key={r.k} title={r.k} className="px-1.5 py-0.5 mr-1 rounded-sm" style={{ color: colors?.[r.src ?? ""] ?? "#3cf2c6", background: "rgba(255,255,255,0.03)" }}>
          {r.seq}
        </span>
      ))}
    </div>
  );
  return (
    <div className="overflow-hidden min-w-0 w-full font-mono text-[11px] tracking-[0.18em] select-none" aria-hidden>
      <div className="flex w-max dna-scroll">
        {row}
        {row}
      </div>
    </div>
  );
}

export function AnimalPicker({ onPick, selected, exclude = [], compact = false }: { onPick: (a: Animal) => void; selected?: string | null; exclude?: string[]; compact?: boolean }) {
  const [q, setQ] = useState("");
  const [cls, setCls] = useState<AnimalClass | "All">("All");
  const list = useMemo(
    () =>
      ANIMALS.filter(
        (a) =>
          !exclude.includes(a.id) &&
          (cls === "All" || a.facts.cls === cls) &&
          (a.name.toLowerCase().includes(q.toLowerCase()) || a.facts.scientific.toLowerCase().includes(q.toLowerCase())),
      ),
    [q, cls, exclude],
  );
  return (
    <div className="flex flex-col min-h-0 h-full gap-3">
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={`Search ${ANIMALS.length} species…`}
        aria-label="Search animals"
        className="w-full rounded-lg bg-[#0a0f1e] border border-line px-3 py-2 text-sm outline-none focus:border-helix"
      />
      <div className="flex flex-wrap gap-1.5">
        {(["All", ...ANIMAL_CLASSES] as const).map((c) => (
          <button
            key={c}
            onClick={() => setCls(c)}
            className={`text-xs px-2.5 py-1 rounded-full border transition ${cls === c ? "border-helix text-helix bg-helix/10" : "border-line text-mute hover:text-white"}`}
          >
            {c}
          </button>
        ))}
      </div>
      <div className={`grid gap-2 overflow-y-auto scroll-thin pr-1 min-h-0 ${compact ? "grid-cols-2" : "grid-cols-2 xl:grid-cols-3"}`}>
        {list.map((a) => (
          <button
            key={a.id}
            onClick={() => onPick(a)}
            className={`text-left rounded-lg border px-3 py-2 transition group ${selected === a.id ? "border-helix bg-helix/10" : "border-line bg-[#0a0f1e] hover:border-[#2c3a66]"}`}
          >
            <div className="flex items-center gap-2">
              <span className="text-xl">{a.emoji}</span>
              <div className="min-w-0">
                <div className="text-sm font-medium truncate">{a.name}</div>
                <div className="text-[10px] italic text-mute truncate">{a.facts.scientific}</div>
              </div>
            </div>
          </button>
        ))}
        {!list.length && <p className="text-sm text-mute col-span-full">No species match “{q}”.</p>}
      </div>
    </div>
  );
}

export function GeneSlider({ label, value, onChange, low, high, color = "#3cf2c6", edited, onReset, locus }: { label: string; value: number; onChange: (v: number) => void; low: string; high: string; color?: string; edited?: boolean; onReset?: () => void; locus?: string }) {
  return (
    <div className="py-1.5">
      <div className="flex items-baseline justify-between text-xs mb-1">
        <span className="text-[#cfd6ea]">
          {label} {locus && <span className="font-mono text-[10px] text-mute ml-1">{locus}</span>}
        </span>
        <span className="flex items-center gap-2">
          {edited && onReset && (
            <button onClick={onReset} className="text-[10px] text-amber hover:underline">
              reset
            </button>
          )}
          <span className="font-mono text-mute tabular-nums w-8 text-right">{Math.round(value * 100)}</span>
        </span>
      </div>
      <input
        type="range"
        className="gene"
        min={0}
        max={1}
        step={0.01}
        value={value}
        aria-label={label}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        style={{ ["--pct" as string]: `${value * 100}%`, ["--fill" as string]: edited ? "#ffc861" : color }}
      />
      <div className="flex justify-between text-[10px] text-[#5d6683] mt-0.5">
        <span>{low}</span>
        <span>{high}</span>
      </div>
    </div>
  );
}

export function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-[#0a0f1e] border border-line px-3 py-2">
      <div className="text-[10px] uppercase tracking-wider text-mute">{label}</div>
      <div className="text-sm mt-0.5">{value}</div>
    </div>
  );
}

export function fmtWeight(kg: number) {
  if (kg >= 1000) return `${(kg / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })} t`;
  if (kg >= 1) return `${kg.toLocaleString(undefined, { maximumFractionDigits: 1 })} kg`;
  if (kg >= 0.001) return `${(kg * 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })} g`;
  return `${(kg * 1e6).toLocaleString(undefined, { maximumFractionDigits: 1 })} mg`;
}

export function AnimalFactsGrid({ a }: { a: Animal }) {
  const f = a.facts;
  return (
    <div className="grid grid-cols-2 gap-2">
      <Fact label="Chromosomes (2n)" value={f.chromosomes ? String(f.chromosomes) : "not well documented"} />
      <Fact label="Genome size" value={f.genomeGb ? `${f.genomeGb} billion bp` : "not sequenced"} />
      <Fact label="Weight" value={fmtWeight(f.weightKg)} />
      <Fact label="Top speed" value={f.topSpeedKmh != null ? `${f.topSpeedKmh} km/h` : "—"} />
      <Fact label="Lifespan" value={f.lifespanYears != null ? (f.lifespanYears < 1 ? `${Math.round(f.lifespanYears * 52)} weeks` : `${f.lifespanYears} years`) : "—"} />
      <Fact label="Diet" value={f.diet} />
      <div className="col-span-2">
        <Fact label="Habitat" value={f.habitat} />
      </div>
    </div>
  );
}
