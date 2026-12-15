import { clamp01, hashString, lerp, mulberry32, type Rng } from "./rng";

/* ------------------------------------------------------------------ */
/*  Gene definitions                                                   */
/* ------------------------------------------------------------------ */

export type Covering = "fur" | "feathers" | "scales" | "skin" | "shell" | "chitin";
export type Pattern = "solid" | "stripes" | "spots" | "rosettes" | "bands" | "patches";
export type EarType = "pointed" | "round" | "long" | "floppy";
export type HornType = "pair" | "single" | "antlers" | "spiral";
export type TailType = "normal" | "tuft" | "fluke" | "fin" | "fan" | "stinger" | "club";
export type WingType = "feather" | "membrane" | "insect";

/** Continuous genes, all 0..1. legPairs / tentacles are stored as 0..1 too and scaled when rendered. */
export const CONTINUOUS_GENES = [
  // body
  "size", "bodyLength", "bodyGirth", "bodyHeight", "upright", "hump", "frontMass",
  // limbs
  "legPairs", "legLength", "legThickness", "legSplay", "armLength",
  // head & neck
  "neckLength", "neckThickness", "headSize", "snoutLength", "muzzleWidth", "trunk", "beak", "mandibles", "crest",
  "earSize", "eyeSize", "hornLength", "tuskLength", "antennae",
  // tail & appendages
  "tailLength", "tailThickness", "wingSpan", "finSize", "dorsalFin", "tentacles",
  // skin
  "shell", "spikes", "mane", "furLength", "patternScale", "patternIntensity", "glow",
  // markings
  "faceMask", "hood", "earColor", "socks", "tailTip", "paleMuzzle", "dorsalStripe", "shoulderBand",
  // behaviour / physiology
  "aggression", "speed", "stamina", "intelligence", "sociability", "venom", "armor",
  "camouflage", "nocturnal", "aquatic", "diet", "fertility", "lifespan", "senses",
] as const;

export type ContinuousGene = (typeof CONTINUOUS_GENES)[number];

export type Genome = Record<ContinuousGene, number> & {
  covering: Covering;
  pattern: Pattern;
  earType: EarType;
  hornType: HornType;
  tailType: TailType;
  wingType: WingType;
  primary: string; // hex colours
  secondary: string;
  belly: string;
  /** Colour of markings (mask, socks, ears, stripes). */
  accent: string;
};

export const DISCRETE_GENES = ["covering", "pattern", "earType", "hornType", "tailType", "wingType"] as const;
export type DiscreteGene = (typeof DISCRETE_GENES)[number];
export const COLOR_GENES = ["primary", "secondary", "belly", "accent"] as const;
export type ColorGene = (typeof COLOR_GENES)[number];

export const DISCRETE_OPTIONS: Record<DiscreteGene, readonly string[]> = {
  covering: ["fur", "feathers", "scales", "skin", "shell", "chitin"],
  pattern: ["solid", "stripes", "spots", "rosettes", "bands", "patches"],
  earType: ["pointed", "round", "long", "floppy"],
  hornType: ["pair", "single", "antlers", "spiral"],
  tailType: ["normal", "tuft", "fluke", "fin", "fan", "stinger", "club"],
  wingType: ["feather", "membrane", "insect"],
};

export type GeneGroup = "Body" | "Limbs" | "Head" | "Tail & Wings" | "Skin" | "Markings" | "Behaviour";

export interface GeneInfo {
  key: ContinuousGene;
  label: string;
  group: GeneGroup;
  /** Real gene associated with this trait in nature (for flavour + the evolution narration). */
  locus: string;
  low: string;
  high: string;
}

// Locus names are real genes known to influence the trait (e.g. IGF1 → dog body size,
// FGF5 → fur length, TAQPEP → tabby stripes, RXFP2 → sheep horns, TBXT → tail length).
export const GENE_INFO: GeneInfo[] = [
  { key: "size", label: "Body size", group: "Body", locus: "IGF1", low: "Tiny", high: "Colossal" },
  { key: "bodyLength", label: "Body length", group: "Body", locus: "HOXC10", low: "Compact", high: "Elongated" },
  { key: "bodyGirth", label: "Body girth", group: "Body", locus: "MC4R", low: "Slender", high: "Bulky" },
  { key: "bodyHeight", label: "Body depth", group: "Body", locus: "HMGA2", low: "Flat", high: "Deep" },
  { key: "upright", label: "Upright posture", group: "Body", locus: "PITX1", low: "On all fours", high: "Upright" },
  { key: "hump", label: "Hump", group: "Body", locus: "PPARG", low: "None", high: "Camel hump" },
  { key: "frontMass", label: "Shoulder bulk", group: "Body", locus: "IGF2", low: "Heavy hips", high: "Heavy shoulders" },
  { key: "legPairs", label: "Leg pairs", group: "Limbs", locus: "HOXD13", low: "Legless", high: "4 pairs" },
  { key: "legLength", label: "Leg length", group: "Limbs", locus: "TBX4", low: "Stubby", high: "Stilts" },
  { key: "legThickness", label: "Leg thickness", group: "Limbs", locus: "GDF5", low: "Thin", high: "Pillars" },
  { key: "legSplay", label: "Leg sprawl", group: "Limbs", locus: "SHOX2", low: "Under body", high: "Sprawled" },
  { key: "armLength", label: "Arm length", group: "Limbs", locus: "TBX5", low: "Short", high: "Long" },
  { key: "neckLength", label: "Neck length", group: "Head", locus: "HOXB5", low: "No neck", high: "Giraffe" },
  { key: "neckThickness", label: "Neck thickness", group: "Head", locus: "MSTN", low: "Thin", high: "Thick" },
  { key: "headSize", label: "Head size", group: "Head", locus: "BMP4", low: "Small", high: "Huge" },
  { key: "snoutLength", label: "Snout length", group: "Head", locus: "ALX1", low: "Flat face", high: "Long muzzle" },
  { key: "muzzleWidth", label: "Muzzle width", group: "Head", locus: "SMOC2", low: "Narrow", high: "Broad" },
  { key: "trunk", label: "Trunk", group: "Head", locus: "FGF8", low: "None", high: "Elephant trunk" },
  { key: "beak", label: "Beak", group: "Head", locus: "CALM1", low: "Mouth", high: "Beak" },
  { key: "mandibles", label: "Mandibles", group: "Head", locus: "DLL", low: "None", high: "Pincers" },
  { key: "crest", label: "Crest", group: "Head", locus: "EPHB2", low: "None", high: "Big crest" },
  { key: "earSize", label: "Ear size", group: "Head", locus: "MSRB3", low: "None", high: "Huge" },
  { key: "eyeSize", label: "Eye size", group: "Head", locus: "PAX6", low: "Beady", high: "Enormous" },
  { key: "hornLength", label: "Horns", group: "Head", locus: "RXFP2", low: "None", high: "Massive" },
  { key: "tuskLength", label: "Tusks", group: "Head", locus: "AMBN", low: "None", high: "Long" },
  { key: "antennae", label: "Antennae", group: "Head", locus: "DISTAL-LESS", low: "None", high: "Long" },
  { key: "tailLength", label: "Tail length", group: "Tail & Wings", locus: "TBXT", low: "None", high: "Very long" },
  { key: "tailThickness", label: "Tail thickness", group: "Tail & Wings", locus: "WNT3A", low: "Whip", high: "Heavy" },
  { key: "wingSpan", label: "Wings", group: "Tail & Wings", locus: "TBX5-W", low: "None", high: "Huge span" },
  { key: "finSize", label: "Fins", group: "Tail & Wings", locus: "HOXA13", low: "None", high: "Large" },
  { key: "dorsalFin", label: "Dorsal fin", group: "Tail & Wings", locus: "SHH-DF", low: "None", high: "Tall" },
  { key: "tentacles", label: "Tentacles", group: "Tail & Wings", locus: "OCT-PAX", low: "None", high: "Eight" },
  { key: "shell", label: "Shell", group: "Skin", locus: "BMP2", low: "None", high: "Fortress" },
  { key: "spikes", label: "Spikes", group: "Skin", locus: "EDA", low: "None", high: "Spiny" },
  { key: "mane", label: "Mane", group: "Skin", locus: "KRT71", low: "None", high: "Lion mane" },
  { key: "furLength", label: "Fur / plume length", group: "Skin", locus: "FGF5", low: "Short", high: "Shaggy" },
  { key: "patternScale", label: "Pattern scale", group: "Skin", locus: "EDN3", low: "Fine", high: "Bold" },
  { key: "patternIntensity", label: "Pattern strength", group: "Skin", locus: "TAQPEP", low: "Faint", high: "Vivid" },
  { key: "glow", label: "Bioluminescence", group: "Skin", locus: "LUC", low: "None", high: "Radiant" },
  { key: "faceMask", label: "Face mask", group: "Markings", locus: "MC1R", low: "None", high: "Bandit mask" },
  { key: "hood", label: "Head colour", group: "Markings", locus: "ASIP", low: "Body colour", high: "Whole head" },
  { key: "earColor", label: "Dark ears", group: "Markings", locus: "TYR", low: "Body colour", high: "Marked" },
  { key: "socks", label: "Leg markings", group: "Markings", locus: "KIT", low: "None", high: "Full legs" },
  { key: "tailTip", label: "Pale tail tip", group: "Markings", locus: "MITF", low: "None", high: "Long tip" },
  { key: "paleMuzzle", label: "Pale muzzle", group: "Markings", locus: "PMEL", low: "None", high: "Bright" },
  { key: "dorsalStripe", label: "Back stripe", group: "Markings", locus: "TBX3", low: "None", high: "Wide stripe" },
  { key: "shoulderBand", label: "Shoulder band", group: "Markings", locus: "RALY", low: "None", high: "Bold band" },
  { key: "aggression", label: "Aggression", group: "Behaviour", locus: "MAOA", low: "Gentle", high: "Ferocious" },
  { key: "speed", label: "Speed", group: "Behaviour", locus: "ACTN3", low: "Sluggish", high: "Lightning" },
  { key: "stamina", label: "Stamina", group: "Behaviour", locus: "PPARGC1A", low: "Sprinter", high: "Marathoner" },
  { key: "intelligence", label: "Intelligence", group: "Behaviour", locus: "ARHGAP11B", low: "Instinct", high: "Genius" },
  { key: "sociability", label: "Sociability", group: "Behaviour", locus: "OXTR", low: "Loner", high: "Pack animal" },
  { key: "venom", label: "Venom", group: "Behaviour", locus: "PLA2G", low: "None", high: "Lethal" },
  { key: "armor", label: "Armour / hide", group: "Behaviour", locus: "KRT", low: "Soft", high: "Tank" },
  { key: "camouflage", label: "Camouflage", group: "Behaviour", locus: "ASIP", low: "Conspicuous", high: "Invisible" },
  { key: "nocturnal", label: "Night vision", group: "Behaviour", locus: "PER2", low: "Diurnal", high: "Nocturnal" },
  { key: "aquatic", label: "Aquatic", group: "Behaviour", locus: "MB", low: "Land only", high: "Ocean" },
  { key: "diet", label: "Diet", group: "Behaviour", locus: "TAS1R2", low: "Herbivore", high: "Carnivore" },
  { key: "fertility", label: "Fertility", group: "Behaviour", locus: "FSHB", low: "Rare young", high: "Huge litters" },
  { key: "lifespan", label: "Lifespan", group: "Behaviour", locus: "FOXO3", low: "Brief", high: "Ancient" },
  { key: "senses", label: "Senses", group: "Behaviour", locus: "OR-cluster", low: "Dull", high: "Hyper-aware" },
];

export const GENE_BY_KEY = Object.fromEntries(GENE_INFO.map((g) => [g.key, g])) as Record<ContinuousGene, GeneInfo>;

/* ------------------------------------------------------------------ */
/*  Defaults                                                           */
/* ------------------------------------------------------------------ */

export const BASE_GENOME: Genome = {
  size: 0.45, bodyLength: 0.5, bodyGirth: 0.45, bodyHeight: 0.5, upright: 0, hump: 0, frontMass: 0.5,
  legPairs: 0.5, legLength: 0.4, legThickness: 0.35, legSplay: 0.1, armLength: 0.4,
  neckLength: 0.2, neckThickness: 0.4, headSize: 0.45, snoutLength: 0.35, muzzleWidth: 0.5, trunk: 0, beak: 0, mandibles: 0, crest: 0,
  earSize: 0.4, eyeSize: 0.4, hornLength: 0, tuskLength: 0, antennae: 0,
  tailLength: 0.4, tailThickness: 0.3, wingSpan: 0, finSize: 0, dorsalFin: 0, tentacles: 0,
  shell: 0, spikes: 0, mane: 0, furLength: 0.3, patternScale: 0.5, patternIntensity: 0, glow: 0,
  faceMask: 0, hood: 0, earColor: 0, socks: 0, tailTip: 0, paleMuzzle: 0, dorsalStripe: 0, shoulderBand: 0,
  aggression: 0.4, speed: 0.5, stamina: 0.5, intelligence: 0.4, sociability: 0.4, venom: 0, armor: 0.2,
  camouflage: 0.3, nocturnal: 0.3, aquatic: 0.1, diet: 0.5, fertility: 0.4, lifespan: 0.4, senses: 0.5,
  covering: "fur", pattern: "solid", earType: "pointed", hornType: "pair", tailType: "normal", wingType: "feather",
  primary: "#9a7b5a", secondary: "#3b2c20", belly: "#e8dcc8", accent: "#1c1714",
};

export function makeGenome(overrides: Partial<Genome>): Genome {
  return { ...BASE_GENOME, ...overrides };
}

/** Bring genomes saved by older versions up to date (new genes get neutral defaults). */
export function upgradeGenome(g: Partial<Genome>): Genome {
  const out = { ...BASE_GENOME, ...g } as Genome;
  if (!g.accent) out.accent = mixColor(out.secondary, "#000000", 0.45);
  return out;
}

/* ------------------------------------------------------------------ */
/*  Colour helpers                                                     */
/* ------------------------------------------------------------------ */

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex(r: number, g: number, b: number) {
  return "#" + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
}
export function mixColor(a: string, b: string, t: number) {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return rgbToHex(lerp(r1, r2, t), lerp(g1, g2, t), lerp(b1, b2, t));
}

/* ------------------------------------------------------------------ */
/*  Splicing, mutation, interpolation                                  */
/* ------------------------------------------------------------------ */

export interface DonorShare {
  animalId: string;
  pct: number; // 0..1 share of the final genome
}

/**
 * Combine a base genome with donor genomes. `shares` are the donors' fractions;
 * the base keeps 1 - sum(shares). Continuous genes are weighted averages, discrete
 * alleles are inherited from a parent chosen with probability = that parent's share
 * (seeded, so the live preview is exactly what gets created).
 */
export function splice(
  base: Genome,
  donors: { genome: Genome; pct: number }[],
  seed: number,
): Genome {
  const total = donors.reduce((s, d) => s + d.pct, 0);
  const scale = total > 1 ? 1 / total : 1;
  const parts = [{ genome: base, pct: 1 - Math.min(1, total) }, ...donors.map((d) => ({ genome: d.genome, pct: d.pct * scale }))].filter(
    (p) => p.pct > 0,
  );
  if (parts.length === 0) return { ...base };
  const rng = mulberry32(seed);
  const out = { ...base };
  for (const k of CONTINUOUS_GENES) {
    let v = 0;
    for (const p of parts) v += p.genome[k] * p.pct;
    out[k] = clamp01(v);
  }
  // Leg pairs snap to a whole number of pairs, chosen by inheritance rather than averaged.
  out.legPairs = pickWeighted(parts, rng).genome.legPairs;
  for (const k of DISCRETE_GENES) {
    (out as Record<string, unknown>)[k] = pickWeighted(parts, rng).genome[k];
  }
  for (const k of COLOR_GENES) {
    let acc = parts[0].genome[k];
    let w = parts[0].pct;
    for (let i = 1; i < parts.length; i++) {
      w += parts[i].pct;
      acc = mixColor(acc, parts[i].genome[k], parts[i].pct / w);
    }
    out[k] = acc;
  }
  return out;
}

function pickWeighted<T extends { pct: number }>(parts: T[], rng: Rng): T {
  let r = rng() * parts.reduce((s, p) => s + p.pct, 0);
  for (const p of parts) {
    r -= p.pct;
    if (r <= 0) return p;
  }
  return parts[parts.length - 1];
}

export const LEG_PAIR_STEPS = [0, 0.25, 0.5, 0.75, 1];
export const legPairCount = (g: number) => Math.round(g * 4);

export function mutate(g: Genome, rate: number, seed: number): Genome {
  const rng = mulberry32(seed);
  const out = { ...g };
  for (const k of CONTINUOUS_GENES) {
    if (k === "legPairs") continue;
    if (rng() < rate * 3) out[k] = clamp01(out[k] + (rng() - 0.5) * rate * 2);
  }
  if (rng() < rate * 0.5) out.legPairs = LEG_PAIR_STEPS[Math.floor(rng() * 5)];
  for (const k of DISCRETE_GENES) {
    if (rng() < rate * 0.4) {
      const opts = DISCRETE_OPTIONS[k];
      (out as Record<string, unknown>)[k] = opts[Math.floor(rng() * opts.length)];
    }
  }
  if (rng() < rate * 2) out.primary = mixColor(out.primary, randomHex(rng), rate * 2);
  if (rng() < rate * 2) out.secondary = mixColor(out.secondary, randomHex(rng), rate * 2);
  if (rng() < rate) out.accent = mixColor(out.accent, randomHex(rng), rate * 2);
  return out;
}

function randomHex(rng: Rng) {
  return rgbToHex(rng() * 255, rng() * 255, rng() * 255);
}

/** Interpolate genomes for the evolution animation. Discrete genes flip half-way. */
export function lerpGenome(a: Genome, b: Genome, t: number, perGeneT?: (k: ContinuousGene) => number): Genome {
  const out = { ...(t < 0.5 ? a : b) };
  for (const k of CONTINUOUS_GENES) {
    const tt = perGeneT ? perGeneT(k) : t;
    out[k] = lerp(a[k], b[k], tt);
  }
  for (const k of COLOR_GENES) out[k] = mixColor(a[k], b[k], perGeneT ? perGeneT("patternIntensity") : t);
  return out;
}

/* ------------------------------------------------------------------ */
/*  Derived stats                                                      */
/* ------------------------------------------------------------------ */

export interface Stats {
  massKg: number;
  hp: number;
  attack: number;
  defense: number; // damage reduction 0..0.75
  speed: number; // world units / sec
  stealth: number; // 0..1
  perception: number; // world units
  intelligence: number;
  canFly: boolean;
  swim: number; // 0..1
  venom: number;
  reach: number;
  metabolism: number;
}

export function massKg(g: Genome) {
  // 5 g .. ~8 t, exponential like real animals
  return 0.005 * Math.pow(10, g.size * 6.2) * (0.7 + g.bodyGirth * 0.6);
}

export function deriveStats(g: Genome): Stats {
  const mass = massKg(g);
  const sf = clamp01(Math.log10(mass / 0.005) / 6.4); // size factor 0..1
  const weapons = g.diet * 0.35 + g.hornLength * 0.3 + g.tuskLength * 0.25 + g.mandibles * 0.25 + g.spikes * 0.1 + (g.tailType === "club" || g.tailType === "stinger" ? 0.2 : 0);
  const legs = legPairCount(g.legPairs);
  const canFly = g.wingSpan > 0.35 && mass < 60 + g.wingSpan * 120;
  const locomotion = legs === 0 ? 0.55 : 0.6 + g.legLength * 0.6;
  const speed = (2.5 + g.speed * 9) * locomotion * (canFly ? 1.25 : 1) * (1 - g.shell * 0.45);
  return {
    massKg: mass,
    hp: Math.round(40 + sf * 220 + g.armor * 60 + g.shell * 90 + g.stamina * 30),
    attack: Math.round((4 + sf * 46) * (0.45 + weapons) * (0.6 + g.aggression * 0.6) + g.venom * 14),
    defense: Math.min(0.75, g.armor * 0.35 + g.shell * 0.4 + g.spikes * 0.12 + (g.covering === "chitin" || g.covering === "scales" ? 0.08 : 0)),
    speed,
    stealth: clamp01(g.camouflage * 0.8 + (1 - sf) * 0.25 - g.glow * 0.4),
    perception: 12 + g.senses * 26 + g.intelligence * 8 + g.eyeSize * 6,
    intelligence: g.intelligence,
    canFly,
    swim: clamp01(g.aquatic * 0.8 + g.finSize * 0.3 + g.tentacles * 0.2),
    venom: g.venom,
    reach: 0.8 + sf * 2.2 + g.neckLength * 0.6,
    metabolism: 0.4 + sf * 0.6 + g.speed * 0.3,
  };
}

/** 0..100 radar values for the UI. */
export function radarStats(g: Genome) {
  const s = deriveStats(g);
  return [
    { label: "Power", value: Math.min(100, (s.attack / 60) * 100) },
    { label: "Vitality", value: Math.min(100, (s.hp / 360) * 100) },
    { label: "Armour", value: (s.defense / 0.75) * 100 },
    { label: "Speed", value: Math.min(100, (s.speed / 14) * 100) },
    { label: "Stealth", value: s.stealth * 100 },
    { label: "Brains", value: g.intelligence * 100 },
  ];
}

/* ------------------------------------------------------------------ */
/*  DNA strand encoding (for display)                                  */
/* ------------------------------------------------------------------ */

const BASES = ["A", "C", "G", "T"];

/** A deterministic 12-base "codon run" per gene, derived from the gene value. */
export function geneSequence(key: string, value: number) {
  const rng = mulberry32(hashString(key) ^ Math.round(value * 997));
  let s = "";
  for (let i = 0; i < 12; i++) s += BASES[Math.floor(rng() * 4)];
  return s;
}

export function genomeSignature(g: Genome) {
  return CONTINUOUS_GENES.map((k) => Math.round(g[k] * 99)).join(".") + DISCRETE_GENES.map((k) => g[k]).join("") + COLOR_GENES.map((k) => g[k]).join("");
}

/** Biggest gene changes between two genomes, used by the evolution narration. */
export function geneDiffs(a: Genome, b: Genome) {
  const diffs = CONTINUOUS_GENES.map((k) => ({ key: k, from: a[k], to: b[k], delta: b[k] - a[k] }))
    .filter((d) => Math.abs(d.delta) > 0.04)
    .sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta));
  const discrete = DISCRETE_GENES.filter((k) => a[k] !== b[k]).map((k) => ({ key: k, from: a[k], to: b[k] }));
  return { diffs, discrete };
}
