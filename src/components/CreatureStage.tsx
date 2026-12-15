"use client";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, OrbitControls } from "@react-three/drei";
import { Bloom, EffectComposer, Vignette } from "@react-three/postprocessing";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { genomeSignature, type Genome } from "@/lib/genome";
import { buildCreature, type CreatureRig } from "@/three/buildCreature";
import { playCall } from "@/lib/voice";

/** Renders a genome as an animated 3D creature, rebuilt whenever the genome changes. */
export function CreatureModel({ genome, move = 0.12, lod = "high", onRig, position, poke = false }: { genome: Genome; move?: number; lod?: "high" | "mid" | "low"; onRig?: (r: CreatureRig) => void; position?: [number, number, number]; poke?: boolean }) {
  const sig = genomeSignature(genome);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rig = useMemo(() => buildCreature(genome, { lod }), [sig, lod]);
  useEffect(() => {
    onRig?.(rig);
    return () => rig.dispose();
  }, [rig, onRig]);
  // poke: clicking the creature makes it hop and call out
  const hop = useRef<THREE.Group>(null);
  const poked = useRef(-10);
  const clock = useThree((s) => s.clock);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const since = t - poked.current;
    rig.animate(t, since < 1.2 ? 0.7 : move);
    if (hop.current) {
      hop.current.position.y = since < 0.5 ? Math.sin((since / 0.5) * Math.PI) * rig.height * 0.25 : 0;
      const sq = since < 0.6 ? 1 + Math.sin(since * 25) * 0.06 * (1 - since / 0.6) : 1;
      hop.current.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
    }
  });
  return (
    <group ref={hop}>
      <primitive
        object={rig.group}
        position={position}
        onClick={
          poke
            ? (e: { stopPropagation: () => void }) => {
                e.stopPropagation();
                poked.current = clock.elapsedTime;
                playCall(genome);
              }
            : undefined
        }
      />
    </group>
  );
}

/** Lighting + ground used by every creature view. */
export function StudioLights({ floor = true }: { floor?: boolean }) {
  return (
    <>
      <ambientLight intensity={0.25} />
      <directionalLight position={[4, 7, 5]} intensity={2.2} castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-0.0004}>
        <orthographicCamera attach="shadow-camera" args={[-4, 4, 4, -4, 0.1, 20]} />
      </directionalLight>
      <directionalLight position={[-5, 3, -4]} intensity={0.9} color="#7aa8ff" />
      <pointLight position={[0, 2, -3]} intensity={6} color="#3cf2c6" distance={8} />
      <Environment resolution={256}>
        <Lightformer form="rect" intensity={2.5} position={[0, 5, -6]} scale={[10, 4, 1]} color="#9fc4ff" />
        <Lightformer form="rect" intensity={1.5} position={[6, 2, 2]} rotation-y={-Math.PI / 2} scale={[6, 3, 1]} color="#ffe8cf" />
        <Lightformer form="ring" intensity={3} position={[-5, 3, 3]} scale={3} color="#3cf2c6" />
        <Lightformer form="circle" intensity={0.5} position={[0, -4, 0]} rotation-x={Math.PI / 2} scale={8} color="#ffc9a8" />
      </Environment>
      {floor && (
        <>
          <ContactShadows position={[0, 0.001, 0]} opacity={0.65} scale={8} blur={2.4} far={3} />
          <mesh rotation-x={-Math.PI / 2} position={[0, -0.002, 0]} receiveShadow>
            <circleGeometry args={[2.6, 64]} />
            <meshStandardMaterial color="#0d1428" roughness={0.6} metalness={0.3} />
          </mesh>
          <mesh rotation-x={-Math.PI / 2} position={[0, 0, 0]}>
            <ringGeometry args={[2.55, 2.62, 96]} />
            <meshBasicMaterial color="#3cf2c6" toneMapped={false} />
          </mesh>
        </>
      )}
    </>
  );
}

/** Frames the camera on a creature of the given height/length. */
export function AutoFrame({ height, length }: { height: number; length: number }) {
  const { camera, controls } = useThree() as unknown as { camera: THREE.PerspectiveCamera; controls: { target: THREE.Vector3; update(): void } | null };
  useEffect(() => {
    const size = Math.max(height * 1.2, length);
    const dist = size * 1.5 + 1.2;
    camera.position.set(dist * 0.75, height * 0.6 + dist * 0.28, dist * 0.85);
    if (controls) {
      controls.target.set(0, height * 0.42, 0);
      controls.update();
    } else camera.lookAt(0, height * 0.42, 0);
  }, [height, length, camera, controls]);
  return null;
}

export function StageCanvas({ children, preserve = false, className, bloom = true }: { children: ReactNode; preserve?: boolean; className?: string; bloom?: boolean }) {
  // WebGL only exists in the browser: render nothing during server prerender.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return <div className={className} />;
  return (
    <Canvas
      className={className}
      shadows
      dpr={[1, 1.75]}
      camera={{ fov: 38, position: [3, 2, 4], near: 0.05, far: 200 }}
      gl={{ preserveDrawingBuffer: preserve, antialias: true, toneMapping: THREE.ACESFilmicToneMapping }}
    >
      <color attach="background" args={["#05070d"]} />
      <fog attach="fog" args={["#05070d", 9, 22]} />
      {children}
      {bloom && (
        <EffectComposer multisampling={4}>
          <Bloom mipmapBlur intensity={0.7} luminanceThreshold={0.85} />
          <Vignette offset={0.25} darkness={0.75} />
        </EffectComposer>
      )}
    </Canvas>
  );
}

/** A complete orbitable viewer for one genome. */
export function CreatureViewer({ genome, autoRotate = true, preserve = false, className }: { genome: Genome; autoRotate?: boolean; preserve?: boolean; className?: string }) {
  const sig = genomeSignature(genome);
  const dims = useMemo(() => {
    if (typeof window === "undefined") return { h: 1, l: 2 };
    const r = buildCreature(genome, { lod: "low" });
    const d = { h: r.height, l: r.length };
    r.dispose();
    return d;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  return (
    <StageCanvas preserve={preserve} className={className}>
      <StudioLights />
      <CreatureModel genome={genome} poke />
      <OrbitControls makeDefault enablePan={false} autoRotate={autoRotate} autoRotateSpeed={0.8} minDistance={1} maxDistance={14} maxPolarAngle={Math.PI * 0.52} />
      <AutoFrame height={dims.h} length={dims.l} />
    </StageCanvas>
  );
}
