"use client";
import { create } from "zustand";
import { del, get, set } from "idb-keyval";
import { upgradeGenome, type DonorShare, type Genome } from "./genome";

export interface SavedCreature {
  id: string;
  name: string;
  genome: Genome;
  baseId: string;
  donors: DonorShare[];
  createdAt: number;
  thumbnail: string | null;
}

const KEY = "genesis-lab:creatures";
export const OPEN_WORLD_MIN = 25;

interface CollectionState {
  creatures: SavedCreature[];
  loaded: boolean;
  load: () => Promise<void>;
  add: (c: SavedCreature) => Promise<void>;
  remove: (id: string) => Promise<void>;
  rename: (id: string, name: string) => Promise<void>;
  replaceAll: (cs: SavedCreature[]) => Promise<void>;
}

export const useCollection = create<CollectionState>((setState, getState) => ({
  creatures: [],
  loaded: false,
  load: async () => {
    if (getState().loaded) return;
    const cs = (((await get(KEY)) as SavedCreature[] | undefined) ?? []).map((c) => ({ ...c, genome: upgradeGenome(c.genome) }));
    setState({ creatures: cs, loaded: true });
  },
  add: async (c) => {
    const cs = [c, ...getState().creatures];
    setState({ creatures: cs });
    await set(KEY, cs);
  },
  remove: async (id) => {
    const cs = getState().creatures.filter((c) => c.id !== id);
    setState({ creatures: cs });
    await (cs.length ? set(KEY, cs) : del(KEY));
  },
  rename: async (id, name) => {
    const cs = getState().creatures.map((c) => (c.id === id ? { ...c, name } : c));
    setState({ creatures: cs });
    await set(KEY, cs);
  },
  replaceAll: async (incoming) => {
    const cs = incoming.map((c) => ({ ...c, genome: upgradeGenome(c.genome) }));
    setState({ creatures: cs });
    await set(KEY, cs);
  },
}));

export function newId() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}
