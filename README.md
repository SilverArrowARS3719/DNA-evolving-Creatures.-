# Genesis Lab — DNA Hybrid Creatures

Pick one of 202 real animals, tweak its genes, splice in DNA from up to three others, and watch your hybrid evolve in 3D. Name it, save it, and once you have 25 hybrids, release them into an Open World: a tactical **Battle Royale** or a living **Ecosystem** where creatures hunt, breed and pass their DNA on.

- Creatures are built procedurally from their genome: one smooth skinned body (signed-distance shapes meshed with surface nets) with ears, beaks, horns, wings, fins, fur and markings attached to the skeleton.
- Every gene visibly changes the creature (checked by tests).
- Click a creature and it hops and calls out with a sound made from its DNA. 🎲 **Surprise** splices in random animals.
- Everything runs in the browser and saves to IndexedDB. There is no backend.

## Run

```bash
npm install
npm run dev
```

Tests: `npx vitest run` · Production build: `npm run build`

Built with Next.js, React Three Fiber, three.js and zustand.
