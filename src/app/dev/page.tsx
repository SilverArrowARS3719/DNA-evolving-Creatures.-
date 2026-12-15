"use client";
// Dev-only zoo: every base animal on one stage, to check they look like themselves.
import { OrbitControls } from "@react-three/drei";
import { useEffect, useMemo, useState } from "react";
import { useFrame } from "@react-three/fiber";
import type * as THREE from "three";
import { buildCreature } from "@/three/buildCreature";
import type { Genome } from "@/lib/genome";
import { useThree } from "@react-three/fiber";
import { ANIMALS } from "@/data/animals";
import { StageCanvas, StudioLights } from "@/components/CreatureStage";

const PAGE = 24;

export default function Zoo() {
  const [page, setPage] = useState(0);
  const [only, setOnly] = useState<string[] | null>(null);
  useEffect(() => {
    const o = new URLSearchParams(window.location.search).get("only");
    if (o) setOnly(o.split(","));
  }, []);
  const list = only ? ANIMALS.filter((a) => only.includes(a.id)) : ANIMALS.slice(page * PAGE, page * PAGE + PAGE);
  return (
    <div className="h-screen w-screen">
      <div className="fixed top-3 left-3 z-10 flex gap-2 text-sm">
        <button className="glass px-3 py-1 rounded" onClick={() => setPage((p) => Math.max(0, p - 1))}>Prev</button>
        <span className="glass px-3 py-1 rounded max-w-[70vw]">{list.map((a, i) => `${i + 1}.${a.name}`).join("  ")} — Page {page + 1} / {Math.ceil(ANIMALS.length / PAGE)} · {ANIMALS.length} animals</span>
        <button className="glass px-3 py-1 rounded" onClick={() => setPage((p) => p + 1)}>Next</button>
      </div>
      <StageCanvas bloom={false}>
        <StudioLights floor={false} />
        <OrbitControls makeDefault /><CamAt n={list.length} cols={only ? Math.min(2, list.length) : 6} />
        {list.map((a, i) => {
          // a wall of cards: every animal scaled to its cell, turned three-quarters to the camera
          const cols = only ? Math.min(2, list.length) : 6;
          const x = (i % cols) * 3 - ((cols - 1) * 3) / 2;
          const y = -Math.floor(i / cols) * 2.6;
          return <Fit key={a.id} genome={a.genome} position={[x, y, 0]} lod={only ? "high" : "mid"} />;
        })}
      </StageCanvas>
    </div>
  );
}

function CamAt({ n, cols }: { n: number; cols: number }) {
  const { camera, controls } = useThree() as unknown as { camera: THREE.PerspectiveCamera; controls: { target: THREE.Vector3; update(): void } | null };
  useEffect(() => {
    const rows = Math.ceil(n / cols);
    const cy = -((rows - 1) * 2.6) / 2;
    const d = Math.max(cols * 3, rows * 2.6) * 1.35 + 1;
    camera.position.set(0, cy + 0.6, d);
    camera.lookAt(0, cy, 0);
    controls?.target.set(0, cy, 0);
    controls?.update();
  }, [camera, controls, n, cols]);
  return null;
}

function Fit({ genome, position, lod }: { genome: Genome; position: [number, number, number]; lod: "high" | "mid" }) {
  const rig = useMemo(() => buildCreature(genome, { lod }), [genome, lod]);
  useEffect(() => () => rig.dispose(), [rig]);
  useFrame(({ clock }) => rig.animate(clock.elapsedTime, 0.1));
  const s = 2.3 / Math.max(rig.length, rig.height * 1.15);
  return (
    <group position={position} scale={s} rotation-y={-0.55}>
      <primitive object={rig.group} />
    </group>
  );
}
