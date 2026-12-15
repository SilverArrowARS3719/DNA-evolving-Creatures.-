"use client";
import type { Genome } from "./genome";

let ctx: AudioContext | null = null;

/** A short call synthesised from the creature's DNA: big animals rumble, small ones squeak,
 *  feathered ones chirp, venomous ones hiss, fierce ones growl. */
export function playCall(g: Genome) {
  if (typeof window === "undefined") return;
  ctx ??= new AudioContext();
  const a = ctx;
  if (a.state === "suspended") void a.resume();
  const t0 = a.currentTime;
  const out = a.createGain();
  out.gain.value = 0.22;
  out.connect(a.destination);

  const base = 70 * Math.pow(2, (1 - g.size) * 3.2) * (g.covering === "feathers" ? 2.2 : 1);
  const dur = 0.25 + g.size * 0.5;
  const chirps = g.covering === "feathers" ? 2 + Math.round(g.sociability * 2) : 1;
  for (let i = 0; i < chirps; i++) {
    const st = t0 + i * (dur / chirps) * 1.1;
    const len = (dur / chirps) * 0.9;
    const osc = a.createOscillator();
    osc.type = g.aggression > 0.6 ? "sawtooth" : g.covering === "feathers" ? "sine" : "triangle";
    osc.frequency.setValueAtTime(base, st);
    osc.frequency.exponentialRampToValueAtTime(base * (g.covering === "feathers" ? 1.6 : 1.25), st + len * 0.3);
    osc.frequency.exponentialRampToValueAtTime(base * 0.7, st + len);
    // growl: a slow wobble on the pitch
    const lfo = a.createOscillator();
    const lfoGain = a.createGain();
    lfo.frequency.value = 18 + g.aggression * 20;
    lfoGain.gain.value = base * g.aggression * 0.15;
    lfo.connect(lfoGain).connect(osc.frequency);
    const env = a.createGain();
    env.gain.setValueAtTime(0.0001, st);
    env.gain.exponentialRampToValueAtTime(1, st + 0.03);
    env.gain.exponentialRampToValueAtTime(0.0001, st + len);
    const lp = a.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 600 + (1 - g.size) * 3000;
    osc.connect(env).connect(lp).connect(out);
    osc.start(st);
    lfo.start(st);
    osc.stop(st + len + 0.05);
    lfo.stop(st + len + 0.05);
  }
  if (g.venom > 0.4) {
    // hiss: filtered noise
    const n = a.createBuffer(1, a.sampleRate * 0.5, a.sampleRate);
    const d = n.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = a.createBufferSource();
    src.buffer = n;
    const hp = a.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 3000;
    const gn = a.createGain();
    gn.gain.value = g.venom * 0.5;
    src.connect(hp).connect(gn).connect(out);
    src.start(t0 + dur);
  }
}
