import * as THREE from "three";
import type { Genome } from "@/lib/genome";

const PATTERN_INDEX = { solid: 0, stripes: 1, spots: 2, rosettes: 3, bands: 4, patches: 5 } as const;
const COVERING_INDEX = { fur: 0, feathers: 1, scales: 2, skin: 3, shell: 4, chitin: 5 } as const;
const ROUGHNESS = { fur: 0.92, feathers: 0.8, scales: 0.48, skin: 0.5, shell: 0.4, chitin: 0.3 } as const;

export interface SkinUniforms {
  uPrimary: { value: THREE.Color };
  uSecondary: { value: THREE.Color };
  uBelly: { value: THREE.Color };
  uAccent: { value: THREE.Color };
  uPattern: { value: number };
  uScale: { value: number };
  uIntensity: { value: number };
  uGlow: { value: number };
  uTime: { value: number };
  uCovering: { value: number };
  /** Right eye centre (bind space) and radius, for face masks. */
  uEye: { value: THREE.Vector3 };
  uEyeR: { value: number };
  /** faceMask, earColor, socks, tailTip */
  uMark0: { value: THREE.Vector4 };
  /** paleMuzzle, dorsalStripe, shoulderBand, mane */
  uMark1: { value: THREE.Vector4 };
  /** hood */
  uMark2: { value: THREE.Vector4 };
}

export function makeSkinUniforms(g: Genome): SkinUniforms {
  const u: SkinUniforms = {
    uPrimary: { value: new THREE.Color() },
    uSecondary: { value: new THREE.Color() },
    uBelly: { value: new THREE.Color() },
    uAccent: { value: new THREE.Color() },
    uPattern: { value: 0 },
    uScale: { value: 0.5 },
    uIntensity: { value: 0 },
    uGlow: { value: 0 },
    uTime: { value: 0 },
    uCovering: { value: 0 },
    uEye: { value: new THREE.Vector3(0, -100, 0) },
    uEyeR: { value: 0.05 },
    uMark0: { value: new THREE.Vector4() },
    uMark1: { value: new THREE.Vector4() },
    uMark2: { value: new THREE.Vector4() },
  };
  updateSkinUniforms(u, g);
  return u;
}

export function updateSkinUniforms(u: SkinUniforms, g: Genome) {
  u.uPrimary.value.set(g.primary);
  u.uSecondary.value.set(g.secondary);
  u.uBelly.value.set(g.belly);
  u.uAccent.value.set(g.accent ?? g.secondary);
  u.uPattern.value = PATTERN_INDEX[g.pattern];
  u.uScale.value = g.patternScale;
  u.uIntensity.value = g.pattern === "solid" ? 0 : g.patternIntensity;
  u.uGlow.value = g.glow;
  u.uCovering.value = COVERING_INDEX[g.covering];
  u.uMark0.value.set(g.faceMask ?? 0, g.earColor ?? 0, g.socks ?? 0, g.tailTip ?? 0);
  u.uMark1.value.set(g.paleMuzzle ?? 0, g.dorsalStripe ?? 0, g.shoulderBand ?? 0, g.mane);
  u.uMark2.value.set(g.hood ?? 0, 0, 0, 0);
}

const NOISE_GLSL = /* glsl */ `
float cr_hash(vec3 p){ p = fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
vec3 cr_hash3(vec3 p){ return vec3(cr_hash(p), cr_hash(p+17.31), cr_hash(p+41.7)); }
float cr_noise(vec3 x){
  vec3 i=floor(x); vec3 f=fract(x); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(cr_hash(i+vec3(0,0,0)),cr_hash(i+vec3(1,0,0)),f.x),mix(cr_hash(i+vec3(0,1,0)),cr_hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(cr_hash(i+vec3(0,0,1)),cr_hash(i+vec3(1,0,1)),f.x),mix(cr_hash(i+vec3(0,1,1)),cr_hash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float cr_fbm(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*cr_noise(p); p*=2.03; a*=0.5; } return s; }
vec2 cr_worley(vec3 p){
  vec3 i=floor(p); vec3 f=fract(p); float d1=8.0, d2=8.0;
  for(int z=-1;z<=1;z++) for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    vec3 o=vec3(float(x),float(y),float(z)); vec3 r=o+cr_hash3(i+o)*0.85-f; float d=length(r);
    if(d<d1){ d2=d1; d1=d; } else if(d<d2){ d2=d; }
  }
  return vec2(d1,d2);
}
`;

const PATTERN_GLSL = /* glsl */ `
vec3 creatureColor(vec3 cp, vec3 cn, vec4 r0, vec4 r1, vec3 r2, out float mark){
  // r0 = legW, legH, tailW, tailT   r1 = headW, muzzleW, torsoW, -   r2 = torsoT, maneW, earW
  float freq = mix(16.0, 4.0, uScale);
  vec3 p = cp * freq;
  float m = 0.0;
  if (uPattern > 0.5 && uPattern < 1.5) {          // stripes
    float w = cr_fbm(p*0.45)*3.0;
    m = smoothstep(0.45, 0.7, sin(p.x*3.4 + w + p.y*0.5));
    m *= 1.0 - r1.y*0.8;                            // faces keep fine markings only
  } else if (uPattern < 2.5 && uPattern > 1.5) {   // spots
    vec2 w = cr_worley(p*0.9); m = 1.0 - smoothstep(0.2, 0.3, w.x);
  } else if (uPattern < 3.5 && uPattern > 2.5) {   // rosettes
    vec2 w = cr_worley(p*0.6);
    float ring = smoothstep(0.22, 0.28, w.x) * (1.0 - smoothstep(0.36, 0.44, w.x));
    m = ring * smoothstep(0.25, 0.55, cr_noise(p*2.2));
  } else if (uPattern < 4.5 && uPattern > 3.5) {   // bands
    m = smoothstep(0.42, 0.58, sin(p.x*0.75 + cr_noise(p*0.3)*0.8)*0.5+0.5);
    // furry animals wear their rings on the tail (raccoon, lemur, red panda)
    if (uCovering < 0.5) m = r0.z * smoothstep(0.35, 0.65, sin(r0.w * mix(30.0, 14.0, uScale))*0.5+0.5);
  } else if (uPattern > 4.5) {                     // patches
    float n = cr_fbm(p*0.28 + 3.7);
    m = smoothstep(0.5, 0.55, n);
  }
  mark = m * uIntensity;
  vec3 col = mix(uPrimary, uSecondary, mark);

  // mane: darker, richer hair
  col = mix(col, mix(uPrimary, uSecondary, 0.55) * 0.92, clamp(r2.y * uMark1.w * 1.6, 0.0, 0.85));

  // pale underside (not on legs or tail)
  float belly = smoothstep(0.12, -0.55, cn.y) * (1.0 - r0.x*0.85) * (1.0 - r0.z*0.6) * (1.0 - r2.y);
  col = mix(col, uBelly, belly * 0.9 * (1.0 - mark*0.6));

  // pale muzzle and chin
  col = mix(col, uBelly, r1.y * min(1.0, uMark1.x * 1.6));
  // dark stripe down the back
  col = mix(col, uAccent, r1.z * smoothstep(1.0 - uMark1.y*0.32, 1.0 - uMark1.y*0.32 + 0.07, cn.y) * step(0.01, uMark1.y));
  // band round the shoulders
  float band = 1.0 - smoothstep(uMark1.z*0.16, uMark1.z*0.16 + 0.05, abs(r2.x - 0.74));
  col = mix(col, uAccent, r1.z * band * step(0.01, uMark1.z));
  // socks / dark legs (legH 0 at the foot, 1 at the hip)
  col = mix(col, uAccent, r0.x * (1.0 - smoothstep(uMark0.z, uMark0.z + 0.08, r0.y)) * step(0.01, uMark0.z));
  // pale tail tip
  col = mix(col, uBelly, r0.z * smoothstep(1.0 - uMark0.w*0.7, 1.0 - uMark0.w*0.7 + 0.05, r0.w) * step(0.01, uMark0.w));
  // ear colour (tip first)
  col = mix(col, uAccent, smoothstep(1.0 - uMark0.y, 1.0 - uMark0.y + 0.12, r2.z) * step(0.01, uMark0.y) * step(0.01, r2.z));
  // whole head in the accent colour (bald eagle, mallard)
  col = mix(col, uAccent, smoothstep(0.25, 0.75, r1.x) * uMark2.x);
  // face mask round the eyes
  float de = length(vec3(cp.x, cp.y, abs(cp.z)) - uEye);
  float maskR = uEyeR * (1.25 + uMark0.x * 1.9);
  col = mix(col, uAccent, r1.x * (1.0 - smoothstep(maskR, maskR + uEyeR*0.5, de)) * step(0.01, uMark0.x));

  // covering micro-detail
  if (uCovering > 1.5 && uCovering < 2.5) {        // scales
    vec2 s = cr_worley(cp*38.0); col *= mix(0.72, 1.0, smoothstep(0.0, 0.12, s.y - s.x));
  } else if (uCovering > 3.5 && uCovering < 4.5) { // shell plates
    vec2 s = cr_worley(cp*9.0); col *= mix(0.6, 1.0, smoothstep(0.0, 0.07, s.y - s.x));
  } else if (uCovering < 0.5) {                    // fur
    col *= 0.92 + 0.16*cr_noise(cp*90.0);
  } else if (uCovering > 0.5 && uCovering < 1.5) { // feathers: soft scallops
    col *= 0.9 + 0.1*smoothstep(0.2, 0.6, fract(cp.x*14.0 + sin(cp.z*30.0)*0.15));
  } else if (uCovering > 4.5) {                    // chitin segments
    col *= 0.85 + 0.15*smoothstep(0.1, 0.3, abs(fract(cp.x*7.0)-0.5));
  }
  return col;
}
`;

function patchShader(shader: THREE.WebGLProgramParametersWithUniforms, u: SkinUniforms, fur?: { offset: number; layer: number }) {
  Object.assign(shader.uniforms, u);
  if (fur) {
    shader.uniforms.uFurOffset = { value: fur.offset };
    shader.uniforms.uFurLayer = { value: fur.layer };
  }
  shader.vertexShader = shader.vertexShader
    .replace(
      "#include <common>",
      `#include <common>
       attribute vec4 aReg0; attribute vec4 aReg1; attribute vec3 aReg2;
       varying vec3 vCPos; varying vec3 vCNormal; varying vec4 vReg0; varying vec4 vReg1; varying vec3 vReg2;
       ${fur ? "uniform float uFurOffset;" : ""}`,
    )
    .replace(
      "#include <begin_vertex>",
      // bind-pose position: markings stay glued to the skin while the bones move
      `#include <begin_vertex>
       vCPos = transformed; vCNormal = normalize(objectNormal);
       vReg0 = aReg0; vReg1 = aReg1; vReg2 = aReg2;
       ${fur ? "transformed += normalize(objectNormal) * uFurOffset * (0.7 + aReg2.y * 2.6) * (1.0 - aReg1.y * 0.55) * (1.0 - aReg0.x * 0.3);" : ""}`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <common>",
      `#include <common>
       uniform vec3 uPrimary; uniform vec3 uSecondary; uniform vec3 uBelly; uniform vec3 uAccent;
       uniform float uPattern; uniform float uScale; uniform float uIntensity; uniform float uGlow; uniform float uTime; uniform float uCovering;
       uniform vec3 uEye; uniform float uEyeR; uniform vec4 uMark0; uniform vec4 uMark1; uniform vec4 uMark2;
       ${fur ? "uniform float uFurLayer;" : ""}
       varying vec3 vCPos; varying vec3 vCNormal; varying vec4 vReg0; varying vec4 vReg1; varying vec3 vReg2;
       ${NOISE_GLSL}
       ${PATTERN_GLSL}`,
    )
    .replace(
      "#include <color_fragment>",
      `#include <color_fragment>
       float gMark;
       diffuseColor.rgb = creatureColor(vCPos, vCNormal, vReg0, vReg1, vReg2, gMark);
       ${
         fur
           ? `float strand = cr_hash(floor(vCPos * 210.0));
              if (strand < uFurLayer) discard;
              diffuseColor.rgb *= mix(0.62, 1.08, uFurLayer);`
           : ""
       }`,
    )
    .replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
       float pulse = 0.55 + 0.45 * sin(uTime * 2.2 + vCPos.x * 3.0);
       totalEmissiveRadiance += mix(diffuseColor.rgb, vec3(0.55, 1.0, 0.85), 0.45) * uGlow * pulse * (0.35 + gMark * 1.4);`,
    );
}

export function createSkinMaterial(g: Genome, u: SkinUniforms) {
  const mat = new THREE.MeshStandardMaterial({
    roughness: ROUGHNESS[g.covering],
    metalness: g.covering === "chitin" ? 0.15 : 0,
  });
  mat.onBeforeCompile = (shader) => patchShader(shader, u);
  mat.customProgramCacheKey = () => "skin2";
  return mat;
}

export function createFurMaterial(u: SkinUniforms, offset: number, layer: number) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1 });
  mat.onBeforeCompile = (shader) => patchShader(shader, u, { offset, layer });
  mat.customProgramCacheKey = () => "fur2";
  return mat;
}

/** Give a geometry the region attributes the skin shader reads (constant per part). */
export function setRegions(geo: THREE.BufferGeometry, r0: [number, number, number, number] = [0, 0, 0, 0], r1: [number, number, number, number] = [0, 0, 0, 0], r2: [number, number, number] = [0, 0, 0]) {
  const n = geo.attributes.position.count;
  const fill = (vals: number[]) => {
    const a = new Float32Array(n * vals.length);
    for (let i = 0; i < n; i++) a.set(vals, i * vals.length);
    return new THREE.BufferAttribute(a, vals.length);
  };
  geo.setAttribute("aReg0", fill(r0));
  geo.setAttribute("aReg1", fill(r1));
  geo.setAttribute("aReg2", fill(r2));
  return geo;
}
