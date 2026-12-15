import type { Genome } from "@/lib/genome";

/**
 * Per-species finishing touches: markings (masks, socks, ear colour, head colour, stripes)
 * and the proportions that make an animal instantly recognisable. Applied on top of each
 * animal's template + overrides in animals.ts.
 */
export const LOOKS: Record<string, Partial<Genome>> = {
  // ---------- cats ----------
  "house-cat": { paleMuzzle: 0.45 },
  lion: { legLength: 0.56, bodyLength: 0.5, paleMuzzle: 0.6, earColor: 0.4, accent: "#2a1a0e", headSize: 0.5 },
  tiger: { paleMuzzle: 0.85, earColor: 0.5, accent: "#1a1209", legLength: 0.5 },
  leopard: { paleMuzzle: 0.35 },
  jaguar: { paleMuzzle: 0.3, bodyGirth: 0.55, headSize: 0.5 },
  cheetah: { legLength: 0.82, bodyGirth: 0.3, headSize: 0.32, faceMask: 0.25, accent: "#1a1410", paleMuzzle: 0.4 },
  "snow-leopard": { tailThickness: 0.75, furLength: 0.8, paleMuzzle: 0.35 },
  "eurasian-lynx": { earColor: 0.35, tailLength: 0.12, legLength: 0.62, earSize: 0.55, accent: "#1a1410", paleMuzzle: 0.6 },
  cougar: { paleMuzzle: 0.7, tailLength: 0.85, accent: "#2a1e14", legLength: 0.55 },
  serval: { earSize: 0.85, legLength: 0.82, earColor: 0.5, accent: "#1a1410" },
  ocelot: { paleMuzzle: 0.4 },
  "clouded-leopard": { legLength: 0.38, tailLength: 0.9, tailThickness: 0.45 },
  fossa: { legLength: 0.4, tailLength: 0.9, earType: "round" },

  // ---------- dogs & kin ----------
  dog: { paleMuzzle: 0.45, socks: 0.2, accent: "#efe2cc", earSize: 0.6, legLength: 0.6 },
  "gray-wolf": { paleMuzzle: 0.75, dorsalStripe: 0.35, accent: "#3a3835", legLength: 0.66 },
  "red-fox": { socks: 0.38, accent: "#1a1410", earColor: 0.45, tailTip: 0.35, paleMuzzle: 0.65, tailThickness: 0.7, furLength: 0.6 },
  "arctic-fox": { tailThickness: 0.75, furLength: 0.85, earSize: 0.35, earType: "round" },
  "fennec-fox": { earSize: 1, paleMuzzle: 0.4 },
  coyote: { paleMuzzle: 0.5, legLength: 0.6 },
  "african-wild-dog": { earType: "round", earSize: 0.85, legLength: 0.66, tailTip: 0.3 },
  "spotted-hyena": { frontMass: 0.85, legLength: 0.62, faceMask: 0.3, accent: "#2a2018" },

  // ---------- bears, raccoons, mustelids ----------
  "brown-bear": { legLength: 0.48, hump: 0.35, frontMass: 0.65, headSize: 0.62 },
  "polar-bear": { legLength: 0.52, headSize: 0.45, neckLength: 0.38 },
  "giant-panda": { pattern: "solid", primary: "#f5f5f0", belly: "#f5f5f0", accent: "#141414", socks: 1, shoulderBand: 0.9, earColor: 1, faceMask: 0.55, legLength: 0.45, headSize: 0.72, snoutLength: 0.28 },
  "sun-bear": { shoulderBand: 0.25, accent: "#e8b860", paleMuzzle: 0.7, belly: "#c9a878" },
  "red-panda": { socks: 0.95, accent: "#1e120a", pattern: "bands", patternIntensity: 0.7, belly: "#2a170c" },
  raccoon: { faceMask: 0.8, accent: "#151413", paleMuzzle: 0.6, pattern: "bands", patternIntensity: 0.85, socks: 0.2 },
  "striped-skunk": { pattern: "solid", primary: "#141414", accent: "#f2f2f2", dorsalStripe: 0.9 },
  "honey-badger": { dorsalStripe: 1, accent: "#e2e0d8", primary: "#1a1a1a", belly: "#1a1a1a" },
  wolverine: { socks: 0.6, accent: "#1e1410", shoulderBand: 0.2 },
  "sea-otter": { hood: 0.6, accent: "#c9b89c" },
  "asian-small-clawed-otter": { paleMuzzle: 0.7 },
  meerkat: { faceMask: 0.4, accent: "#2a2018", upright: 0.85 },

  // ---------- hoofed animals ----------
  horse: { headSize: 0.5, neckThickness: 0.72, mane: 0.6, legLength: 0.82, furLength: 0.12, accent: "#1a0e06", socks: 0.15 },
  "plains-zebra": { mane: 0.4, legLength: 0.78, headSize: 0.5, neckThickness: 0.7, paleMuzzle: 0, accent: "#141414" },
  donkey: { earType: "long", earSize: 0.65, paleMuzzle: 0.85, belly: "#e8e2d8", dorsalStripe: 0.2, accent: "#3a3028", mane: 0.3, headSize: 0.55 },
  giraffe: { neckThickness: 0.55, headSize: 0.42, earSize: 0.4 },
  okapi: { socks: 0.42, accent: "#f1ece0", pattern: "solid", hood: 0.35, earSize: 0.65 },
  "african-elephant": { headSize: 0.85 },
  "asian-elephant": { headSize: 0.85, hump: 0.2 },
  "white-rhinoceros": { headSize: 0.7, legLength: 0.42, muzzleWidth: 0.9 },
  "black-rhinoceros": { headSize: 0.65, legLength: 0.45 },
  hippopotamus: { muzzleWidth: 1, legLength: 0.25, headSize: 0.85 },
  "american-bison": { hump: 0.9, frontMass: 0.95, mane: 0.55, headSize: 0.62 },
  "musk-ox": { hump: 0.5, frontMass: 0.8, furLength: 1 },
  yak: { hump: 0.5, frontMass: 0.7, furLength: 1 },
  "bighorn-sheep": { paleMuzzle: 0.7, belly: "#efe6d4" },
  "mountain-goat": { furLength: 0.85 },
  "red-deer": { paleMuzzle: 0.3, tailTip: 0 },
  pig: { legLength: 0.32, earType: "floppy", earSize: 0.45, muzzleWidth: 0.8, snoutLength: 0.45 },
  "wild-boar": { legLength: 0.4, mane: 0.25, frontMass: 0.75 },
  warthog: { legLength: 0.45, mane: 0.35, frontMass: 0.75 },
  moose: { hump: 0.45, frontMass: 0.75, muzzleWidth: 0.85, legLength: 0.85 },
  "dromedary-camel": { hump: 0.95, neckLength: 0.7, legLength: 0.85 },
  llama: { neckLength: 0.85, earType: "long", earSize: 0.6, furLength: 0.85 },
  alpaca: { neckLength: 0.75, earType: "long", earSize: 0.45, furLength: 1 },
  "thomson-s-gazelle": { shoulderBand: 0, legLength: 0.85, accent: "#1a1410", dorsalStripe: 0 },
  pronghorn: { legLength: 0.8 },
  tapir: { shoulderBand: 0, hood: 0, socks: 0.6, accent: "#141414" },

  // ---------- primates ----------
  gorilla: { frontMass: 0.85, faceMask: 0.8, accent: "#141414", headSize: 0.62 },
  chimpanzee: { paleMuzzle: 0.55, earSize: 0.45 },
  "ring-tailed-lemur": { pattern: "bands", patternIntensity: 1, faceMask: 0.6, accent: "#141414", tailLength: 0.95 },
  mandrill: { paleMuzzle: 1, belly: "#d6404a", hood: 0.3, accent: "#3a6ac8" },
  "snow-monkey": { hood: 0.5, accent: "#e8a49a" },

  // ---------- other mammals ----------
  koala: { earType: "round", earSize: 0.7, furLength: 0.9, muzzleWidth: 0.6 },
  "tasmanian-devil": { shoulderBand: 0.4, accent: "#f2f0ea" },
  platypus: { muzzleWidth: 0.95, beak: 0.9 },
  "european-rabbit": { tailTip: 0, earSize: 0.7 },
  "arctic-hare": { earColor: 0.2, accent: "#1a1a1a" },
  "giant-anteater": { shoulderBand: 0.55, accent: "#141414" },
  "nine-banded-armadillo": { earSize: 0.45 },
  orca: { pattern: "solid", primary: "#111214", belly: "#f4f4f2", faceMask: 0.6, accent: "#f4f4f2" },
  "bottlenose-dolphin": { pattern: "solid" },
  "harbor-seal": { pattern: "spots", patternIntensity: 0.4 },

  // ---------- birds ----------
  "bald-eagle": { hood: 1, accent: "#f4f2ec" },
  "griffon-vulture": { hood: 0.9, accent: "#e8dccb", mane: 0.4 },
  "harpy-eagle": { hornLength: 0, crest: 0.6, hood: 0.7, accent: "#a2a6aa" },
  mallard: { hood: 1, accent: "#1d5c34", muzzleWidth: 0.9 },
  "barn-owl": { hood: 0.8, accent: "#f5efe4" },
  "snowy-owl": { hood: 0.4, accent: "#ffffff" },
  "secretary-bird": { crest: 0.8, hornLength: 0, faceMask: 0.4, accent: "#e8742a" },
  "indian-peafowl": { crest: 0.45, hornLength: 0 },
  ostrich: { hood: 0.7, accent: "#c9a898" },
  chicken: { crest: 0.55, accent: "#c62a2a" },
  "wild-turkey": { hood: 0.85, accent: "#c8555a" },
  "scarlet-macaw": { snoutLength: 0.22, accent: "#1d5cc8", tailType: "normal" },
  "emperor-penguin": { hood: 0.85, accent: "#121214" },
  "common-raven": { accent: "#121214" },
  "great-spotted-woodpecker": { hood: 0.3, accent: "#c62a2a" },

  // ---------- reptiles & amphibians ----------
  "green-sea-turtle": { legPairs: 0.5, legLength: 0.3, legSplay: 0.9, legThickness: 0.55, neckLength: 0.25 },
  "hercules-beetle": { antennae: 0.12 },
  "european-stag-beetle": { antennae: 0.2 },
  "green-iguana": { crest: 0.6 },
  "panther-chameleon": { crest: 0.7 },
  "red-eyed-tree-frog": { socks: 0.3, accent: "#f28a1e" },
};
