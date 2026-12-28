'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';

/**
 * Jiggle Duel stage.
 *
 * The torso is the real Miyabi torso model (public/models/miyabi-torso.glb,
 * 3444 vertices with breast / waist / cut-cap weights in COLOR_0 and breast /
 * apex anchors in asset.extras). The soft-body simulation, garment fitting and
 * tap / drag / slap gestures match the original simulator; the surface is
 * re-shaded as real skin (procedural skin shading, areolae, pores, subsurface
 * glow and studio lighting) instead of jelly.
 */

export type TorsoMaterialKey = 'skin' | 'glow' | 'bronze';
export type TorsoNippleKey = 'pink' | 'dark';
export type TorsoAccessoryKey = 'none' | 'hearts' | 'tape';
export type TorsoClothingKey = 'none' | 'lace' | 'sports';

export interface TorsoLook {
  material: TorsoMaterialKey;
  /** Nipple shade — user pick, perfect circles either way. */
  nipple: TorsoNippleKey;
  accessory: TorsoAccessoryKey;
  clothing: TorsoClothingKey;
  /** 0..100 */
  stiffness: number;
  /** 0..100 */
  bounce: number;
  /** 0..100 */
  ripple: number;
  /** 100..200 */
  size: number;
}

export interface TorsoHit {
  side: 'left' | 'right';
  /** Viewport coordinates of the tap. */
  x: number;
  y: number;
}

interface Props {
  look: TorsoLook;
  onHit?: (hit: TorsoHit) => void;
  onMiss?: (point: { x: number; y: number }) => void;
  onReady?: () => void;
  className?: string;
  /** Non-interactive preview mode (no pointer gestures) for the Arena card. */
  showcase?: boolean;
}

const MODEL_URL = '/models/miyabi-torso.glb';

interface SkinPalette {
  base: [number, number, number];
  light: [number, number, number];
  deep: [number, number, number];
  areola: [number, number, number];
  nipple: [number, number, number];
  specPow: number;
  specAmt: number;
}

const SKIN_TONES: Record<TorsoMaterialKey, SkinPalette> = {
  skin: {
    base: [0.795, 0.585, 0.475],
    light: [0.945, 0.815, 0.72],
    deep: [0.44, 0.275, 0.22],
    areola: [0.53, 0.325, 0.275],
    nipple: [0.61, 0.375, 0.325],
    specPow: 92,
    specAmt: 0.13,
  },
  glow: {
    base: [0.85, 0.66, 0.56],
    light: [0.97, 0.85, 0.76],
    deep: [0.52, 0.34, 0.27],
    areola: [0.57, 0.35, 0.3],
    nipple: [0.66, 0.41, 0.36],
    specPow: 132,
    specAmt: 0.32,
  },
  bronze: {
    base: [0.66, 0.45, 0.33],
    light: [0.86, 0.65, 0.48],
    deep: [0.34, 0.2, 0.14],
    areola: [0.41, 0.235, 0.18],
    nipple: [0.49, 0.285, 0.22],
    specPow: 96,
    specAmt: 0.2,
  },
};

const DECOR_MODE: Record<TorsoAccessoryKey, number> = { none: 0, hearts: 1, tape: 2 };

/** Nipple shades (linear RGB). Areola sits between the skin and the nipple. */
const NIPPLE_TONES: Record<TorsoNippleKey, { nipple: [number, number, number]; areola: [number, number, number] }> = {
  // Natural dusty pink-brown, like the reference: soft mauve areola, deeper prominent nipple.
  pink: { nipple: [0.585, 0.33, 0.29], areola: [0.50, 0.295, 0.265] },
  dark: { nipple: [0.17, 0.12, 0.115], areola: [0.26, 0.18, 0.17] },
};

/* -------------------------------------------------------------------------- */
/* GLB reader (positions, normals, weights, indices + extras)                 */
/* -------------------------------------------------------------------------- */

interface GlbAccessor {
  bufferView?: number;
  byteOffset?: number;
  componentType?: number;
  count?: number;
  type?: string;
}
interface GlbJson {
  meshes?: Array<{ primitives?: Array<{ attributes?: Record<string, number>; indices?: number }> }>;
  accessors?: GlbAccessor[];
  bufferViews?: Array<{ byteOffset?: number; byteLength?: number }>;
  asset?: { extras?: Record<string, unknown> };
}
interface TorsoAsset {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  indices: Uint16Array | Uint32Array;
  breastL: THREE.Vector3;
  breastR: THREE.Vector3;
  apexL: THREE.Vector3;
  apexR: THREE.Vector3;
}

function parseGlb(buffer: ArrayBuffer): TorsoAsset {
  const dv = new DataView(buffer);
  if (buffer.byteLength < 20 || dv.getUint32(0, true) !== 0x46546c67) throw new Error('Invalid GLB file');
  const decoder = new TextDecoder();
  let offset = 12;
  let json: GlbJson | null = null;
  let bin: ArrayBuffer | null = null;
  while (offset + 8 <= buffer.byteLength) {
    const length = dv.getUint32(offset, true);
    const type = dv.getUint32(offset + 4, true);
    const start = offset + 8;
    if (type === 0x4e4f534a) json = JSON.parse(decoder.decode(new Uint8Array(buffer, start, length))) as GlbJson;
    else if (type === 0x004e4942) bin = buffer.slice(start, start + length);
    offset = start + length;
  }
  if (!json || !bin) throw new Error('GLB is missing data chunks');
  const views = json.bufferViews ?? [];
  const accessors = json.accessors ?? [];
  const read = (index: number | undefined): { array: Float32Array | Uint16Array | Uint32Array; components: number } => {
    if (index === undefined) throw new Error('Missing accessor');
    const acc = accessors[index];
    if (!acc || acc.bufferView === undefined) throw new Error('Missing accessor data');
    const view = views[acc.bufferView];
    if (!view) throw new Error('Missing buffer view');
    const comps = acc.type === 'VEC4' ? 4 : acc.type === 'VEC3' ? 3 : acc.type === 'VEC2' ? 2 : 1;
    const count = acc.count ?? 0;
    const start = (view.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    const bytesPer = acc.componentType === 5123 ? 2 : acc.componentType === 5121 ? 1 : 4;
    const slice = bin!.slice(start, start + count * comps * bytesPer);
    if (acc.componentType === 5126) return { array: new Float32Array(slice), components: comps };
    if (acc.componentType === 5125) return { array: new Uint32Array(slice), components: comps };
    if (acc.componentType === 5123) return { array: new Uint16Array(slice), components: comps };
    return { array: (new Float32Array(slice) as Float32Array).map((v) => v / 255), components: comps };
  };
  const prim = json.meshes?.[0]?.primitives?.[0];
  if (!prim?.attributes) throw new Error('GLB has no mesh');
  const positions = read(prim.attributes.POSITION).array as Float32Array;
  const normals = read(prim.attributes.NORMAL ?? prim.attributes.POSITION).array as Float32Array;
  const colors = read(prim.attributes.COLOR_0 ?? prim.attributes.POSITION).array as Float32Array;
  const rawIndices = read(prim.indices).array;
  const indices: Uint16Array | Uint32Array = rawIndices instanceof Uint16Array || rawIndices instanceof Uint32Array ? rawIndices : new Uint32Array(Array.from(rawIndices));
  const extras = json.asset?.extras ?? {};
  const vec = (value: unknown, fb: [number, number, number]) => {
    if (Array.isArray(value) && value.length >= 3) {
      const x = Number(value[0]);
      const y = Number(value[1]);
      const z = Number(value[2]);
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) return new THREE.Vector3(x, y, z);
    }
    return new THREE.Vector3(fb[0], fb[1], fb[2]);
  };
  return {
    positions,
    normals,
    colors,
    indices,
    breastL: vec(extras.breastL, [0.2102, -0.0325, 0.2818]),
    breastR: vec(extras.breastR, [-0.2101, -0.0324, 0.2817]),
    apexL: vec(extras.apexL, [0.2113, -0.0296, 0.313]),
    apexR: vec(extras.apexR, [-0.2109, -0.0296, 0.3128]),
  };
}

/* -------------------------------------------------------------------------- */
/* Shaders                                                                    */
/* -------------------------------------------------------------------------- */

const SKIN_VERT = `
  attribute float aCap;
  attribute float aApex;
  attribute vec2 aBreast;
  attribute vec3 aBasePos;

  varying vec3 vNormalView;
  varying vec3 vBasePos;
  varying vec2 vBreast;
  varying float vCap;
  varying float vApex;

  void main() {
    // iOS/WebKit renders NaN pixels GREEN, so guard every NaN source up front:
    // zero-length normals and NaN base positions (bad attribute data) would
    // otherwise tint the whole body green on iPads while desktops look fine.
    vec3 bp = aBasePos;
    if (!(bp.x == bp.x) || !(bp.y == bp.y) || !(bp.z == bp.z)) bp = vec3(0.0);
    vec3 nRaw = normalMatrix * normal;
    float nLen = length(nRaw);
    vNormalView = nLen > 1e-6 && nLen == nLen ? nRaw / nLen : vec3(0.0, 0.0, 1.0);
    vBasePos = bp;
    vBreast = aBreast;
    vCap = aCap;
    vApex = aApex;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKIN_FRAG = `
  uniform vec3 uBase;
  uniform vec3 uLight;
  uniform vec3 uDeep;
  uniform vec3 uAreola;
  uniform vec3 uNipple;
  uniform float uSpecPow;
  uniform float uSpecAmt;
  uniform float uDecor;
  uniform vec3 uApexL;
  uniform vec3 uApexR;
  uniform vec3 uTanXL;
  uniform vec3 uTanYL;
  uniform vec3 uNrmL;
  uniform vec3 uTanXR;
  uniform vec3 uTanYR;
  uniform vec3 uNrmR;

  varying vec3 vNormalView;
  varying vec3 vBasePos;
  varying vec2 vBreast;
  varying float vCap;
  varying float vApex;

  float hash31(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash31(i);
    float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
    return mix(
      mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
      mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
      f.z
    );
  }

  float fbm3(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise3(p);
      p = p * 2.04 + vec3(13.7, -7.3, 5.1);
      a *= 0.5;
    }
    return v;
  }

  float dot2(vec2 v) { return dot(v, v); }

  float sdHeart(vec2 p) {
    p.x = abs(p.x);
    if (p.y + p.x > 1.0)
      return sqrt(dot2(p - vec2(0.25, 0.75))) - 0.35355339;
    return sqrt(min(
      dot2(p - vec2(0.0, 1.0)),
      dot2(p - 0.5 * max(p.x + p.y, 0.0))
    )) * sign(p.x - p.y);
  }

  float sdRoundBox2(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }

  // Heart stickers (mode 1) and crisscross tape (mode 2) in rest tangent space.
  vec4 evalDecor(vec2 uv, float dn, float mode) {
    if (mode < 0.5) return vec4(1.0, 0.0, 1.0, 0.0);
    float frontMask = smoothstep(-0.145, -0.095, dn);
    if (mode < 1.5) {
      float s = 0.072;
      vec2 hp = uv / s + vec2(0.0, 0.56);
      float d = sdHeart(hp) * s;
      return vec4(d, 0.0, length(uv) / s, frontMask);
    }
    const float cs = 0.70710678;
    vec2 p1 = vec2(cs * uv.x - cs * uv.y, cs * uv.x + cs * uv.y);
    vec2 p2 = vec2(cs * uv.x + cs * uv.y, -cs * uv.x + cs * uv.y);
    vec2 strip = vec2(0.066, 0.0225);
    float d1 = sdRoundBox2(p1, strip, 0.0032);
    float d2 = sdRoundBox2(p2, strip, 0.0032);
    float d = min(d1, d2);
    float underShadow = smoothstep(0.007, 0.0, d2) * step(0.0, d2) * step(d1, 0.0);
    float isTop = step(d2, d1);
    return vec4(d, isTop - underShadow * 2.0, length(uv) / 0.066, frontMask);
  }

  void main() {
    vec3 n = normalize(vNormalView);

    vec3 keyDir = normalize(vec3(-0.38, 0.72, 0.58));
    vec3 fillDir = normalize(vec3(0.66, 0.08, 0.74));
    vec3 rimDir = normalize(vec3(0.45, 0.55, -0.70));
    vec3 rimDir2 = normalize(vec3(-0.42, 0.50, -0.75));
    vec3 viewDir = vec3(0.0, 0.0, 1.0);

    float ndl = dot(n, keyDir);
    float fill = max(0.0, dot(n, fillDir));
    // Wrap diffuse: soft terminator like real flesh (hard cosine reads as plastic).
    float lit = clamp((ndl + 0.28) / 1.28, 0.0, 1.0);
    float fres = 1.0 - clamp(dot(n, viewDir), 0.0, 1.0);
    float bMax = max(vBreast.x, vBreast.y);

    // Soft occlusion: cleavage and under-bust fold.
    float chestBand = smoothstep(-0.16, 0.01, vBasePos.y) * smoothstep(0.20, 0.05, vBasePos.y);
    float cleavage = exp(-pow(abs(vBasePos.x) / 0.03, 2.0)) * chestBand * (1.0 - smoothstep(0.04, 0.18, vBasePos.z)) * vCap;
    float underboob = smoothstep(0.15, -0.55, n.y) * bMax * vCap;
    float occlusion = clamp(cleavage * 0.65 + underboob * 0.58, 0.0, 0.9);

    // Living skin detail: soft mottling, two-scale pores, veins and a warm chest flush.
    float mottle = fbm3(vBasePos * 9.0 + vec3(3.1, 1.7, 4.2));
    float pores = noise3(vBasePos * 260.0) * 0.65 + noise3(vBasePos * 640.0) * 0.35;
    float veins = fbm3(vBasePos * 5.5 + vec3(11.2, 5.9, 2.4));
    float flushBand = smoothstep(0.02, 0.14, vBasePos.y) * smoothstep(0.34, 0.2, vBasePos.y) * smoothstep(0.12, 0.26, vBasePos.z);
    float chestFlush = smoothstep(-0.12, -0.02, vBasePos.y) * smoothstep(0.12, -0.02, vBasePos.y) * smoothstep(0.16, 0.24, vBasePos.z) * vCap;

    vec3 deepCol = mix(uDeep, uDeep * vec3(1.08, 0.84, 0.78), smoothstep(0.05, 0.35, occlusion));
    vec3 skin = mix(deepCol, uBase, smoothstep(0.2, 0.72, lit + (mottle - 0.5) * 0.05 - 0.025));
    skin = mix(skin, uLight, smoothstep(0.68, 1.0, ndl) * 0.5);
    skin += fill * vec3(0.024, 0.012, 0.009) * (0.6 + 0.4 * lit);
    skin *= 0.95 + 0.1 * mottle;
    skin *= 0.98 + 0.04 * pores;
    skin *= 1.0 - 0.2 * occlusion;
    skin = mix(skin, skin * vec3(1.1, 0.86, 0.82) + vec3(0.018, 0.003, 0.002), occlusion * 0.55);

    // Warm subsurface scattering at the terminator and soft body glow.
    float sss = pow(clamp(1.0 - abs(ndl), 0.0, 1.0), 3.0) * vCap;
    skin += vec3(0.075, 0.024, 0.012) * sss;
    // Faint blue veins only inside the shadows — barely visible, like real skin.
    skin = mix(skin, skin * vec3(0.93, 0.965, 1.06), smoothstep(0.6, 0.92, veins) * (1.0 - lit) * 0.12 * vCap);
    skin += vec3(0.045, 0.013, 0.007) * (0.4 + 0.6 * flushBand) * smoothstep(0.3, 0.9, lit) * smoothstep(0.06, 0.2, vBasePos.z);
    skin += vec3(0.035, 0.012, 0.014) * chestFlush * smoothstep(0.35, 0.9, lit);

    // Studio rim lights: rose on the left, champagne on the right.
    float backRim = pow(max(0.0, dot(n, rimDir) * 0.5 + 0.5), 2.0);
    float backRim2 = pow(max(0.0, dot(n, rimDir2) * 0.5 + 0.5), 2.4);
    float edge = pow(fres, 2.6);
    skin += vec3(0.42, 0.19, 0.33) * edge * (0.35 + 0.5 * backRim) * vCap;
    skin += vec3(0.36, 0.2, 0.09) * edge * backRim2 * 0.28 * vCap;

    // Specular sheen: uneven skin oils (fbm mask) + narrow highlight.
    vec3 halfKey = normalize(keyDir + viewDir);
    vec3 halfFill = normalize(fillDir + viewDir);
    float sheen = 0.55 + 0.9 * fbm3(vBasePos * 13.0 + vec3(7.7, 2.2, 9.1));
    float specWide = pow(max(dot(n, halfKey), 0.0), uSpecPow) * uSpecAmt * sheen;
    float specSoft = pow(max(dot(n, halfKey), 0.0), 18.0) * 0.016 * sheen;
    float specFill = pow(max(dot(n, halfFill), 0.0), 34.0) * 0.009;
    float specMask = mix(0.35, 1.0, smoothstep(0.2, 0.8, lit)) * (1.0 - occlusion * 0.8) * vCap;
    vec3 specCol = vec3(1.0, 0.94, 0.88) * (specWide + specSoft + specFill) * specMask;
    skin += specCol;

    // Areolae and nipples, painted in rest tangent space around each apex.
    vec3 relL = vBasePos - uApexL;
    vec3 relR = vBasePos - uApexR;
    vec2 uvL = vec2(dot(relL, uTanXL), dot(relL, uTanYL));
    vec2 uvR = vec2(dot(relR, uTanXR), dot(relR, uTanYR));
    float dnL = dot(relL, uNrmL);
    float dnR = dot(relR, uNrmR);
    vec4 sideL = vec4(uvL, length(uvL), smoothstep(-0.085, -0.035, dnL));
    vec4 sideR = vec4(uvR, length(uvR), smoothstep(-0.085, -0.035, dnR));
    vec4 av = sideL.z < sideR.z ? sideL : sideR;
    vec2 auv = av.xy;
    float rr = av.z;
    float front = av.w;

    // Areolae and nipples: perfect concentric circles in rest tangent space.
    // Radii are exact — no noise on any edge, so nothing ever bleeds outside.
    float tissue = noise3(vBasePos * 95.0) * 0.55 + noise3(vBasePos * 230.0) * 0.45; // grain only, never shape
    float areolaOuter = (1.0 - smoothstep(0.030, 0.046, rr)) * front;
    float areolaRim = smoothstep(0.020, 0.030, rr) * (1.0 - smoothstep(0.030, 0.046, rr)) * front;
    float mound = (1.0 - smoothstep(0.014, 0.027, rr)) * front;
    float nipple = (1.0 - smoothstep(0.0085, 0.0125, rr)) * front;
    float puffy = (1.0 - smoothstep(0.0, 0.018, rr)) * front;

    // Areola: skin-blended tint, a touch darker at the rim, faint tissue grain.
    vec3 areolaCol = mix(uBase, uAreola, 0.66);
    areolaCol = mix(areolaCol, areolaCol * 0.86, areolaRim);
    areolaCol *= 0.97 + 0.05 * tissue;
    // Nipple dome: brighter at the exact centre, falling off to the areola colour.
    vec3 nippleCol = mix(uAreola, uNipple, 0.85);
    nippleCol += vec3(0.055, 0.032, 0.026) * (1.0 - smoothstep(0.0, 0.006, rr));
    vec3 paint = mix(areolaCol, nippleCol, nipple);
    // Soft dome lighting from the top-left + tight wet highlight on the centre.
    float domeLight = 0.5 + 0.5 * dot(normalize(auv + vec2(0.0001)), vec2(-0.45, 0.55));
    paint *= 0.95 + 0.12 * domeLight * (mound * 0.65 + nipple * 0.35);
    paint += vec3(1.0, 0.94, 0.9) * (specWide * 0.5 + specSoft * 0.62) * (0.22 + 0.78 * puffy);
    // Feathered contact shadow just outside the nipple base.
    paint *= 1.0 - 0.10 * smoothstep(0.008, 0.013, rr) * (1.0 - smoothstep(0.013, 0.02, rr));

    float paintLit = 0.82 + 0.20 * lit + fill * 0.05;
    paint *= paintLit;
    paint += vec3(0.012, 0.006, 0.004) * sss * (0.4 + 0.6 * front);

    skin = mix(skin, paint, areolaOuter * 0.92);

    // Dark glossy heart stickers / tape (port of the original decoration SDF).
    if (uDecor > 0.5) {
      vec2 duvL = vec2(dot(relL, uTanXL), dot(relL, uTanYL));
      vec2 duvR = vec2(dot(relR, uTanXR), dot(relR, uTanYR));
      vec4 resL = evalDecor(duvL, dnL, uDecor);
      vec4 resR = evalDecor(duvR, dnR, uDecor);
      vec4 dec = resL.x < resR.x ? resL : resR;
      float d = dec.x;
      float frontMask = dec.w;
      float aa = clamp(fwidth(d), 0.0008, 0.0045);
      float shadow = smoothstep(0.0085, 0.0, d) * smoothstep(-aa, aa, d) * frontMask;
      skin *= 1.0 - shadow * 0.36;
      float decMask = (1.0 - smoothstep(-aa, aa, d)) * frontMask;
      if (decMask > 0.001) {
        float edgeBevel = smoothstep(-0.012, 0.0, d);
        float dSpec = pow(max(dot(n, halfKey), 0.0), uDecor < 1.5 ? 52.0 : 28.0) * (uDecor < 1.5 ? 0.42 : 0.24)
          + pow(max(dot(n, halfFill), 0.0), 18.0) * 0.12;
        float rimSheen = smoothstep(0.35, 0.95, fres) * 0.14;
        float dome = clamp(1.0 - dec.z * 0.55, 0.0, 1.0);
        vec3 obsidian = vec3(0.036, 0.034, 0.044) + vec3(0.038, 0.036, 0.046) * (lit * 0.7 + dome * 0.35);
        if (uDecor > 1.5) {
          float crease = max(0.0, -dec.y);
          float topLift = max(0.0, dec.y) * 0.018;
          obsidian = obsidian * (1.0 - crease * 0.38) + vec3(topLift);
        }
        obsidian += vec3(0.92, 0.93, 0.98) * (dSpec + rimSheen + edgeBevel * 0.055);
        skin = mix(skin, obsidian, decMask);
      }
    }

    gl_FragColor = vec4(clamp(skin, 0.0, 1.0), 1.0);
  }
`;

const CLOTH_VERT = `
  attribute vec3 aRest;
  varying vec3 rest;
  varying vec3 norm;
  void main() {
    rest = aRest;
    norm = normalMatrix * normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CLOTH_FRAG = `
  uniform bool lace;
  uniform sampler2D thread;
  varying vec3 rest;
  varying vec3 norm;

  float stripe(float d, float width) {
    float aa = max(fwidth(d) * .55, .00035);
    return 1. - smoothstep(width - aa, width + aa, abs(d));
  }

  void main() {
    float x = abs(rest.x);
    float y = rest.y;
    float z = rest.z;
    float back = 1. - smoothstep(-.22, -.115, z);
    float shoulder = smoothstep(.08, .28, y);
    float strap = x - mix(.218, .185, shoulder);
    float hem = y + (lace ? .242 : .286) - .015 * smoothstep(.13, .27, x);
    float edge;
    if (lace) {
      float cup = (.09 - .151 * pow(max(0., 1. - x / .218), 1.24) - y) * .8;
      float outer = (.093 - 2.25 * (x - .215) - y) * .41;
      float wing = -.068 - y;
      float scallop = .0045 * cos(245. * x + 54. * y);
      edge = max(min(cup + scallop, outer), mix(-.16, wing, smoothstep(.13, .22, x)));
      edge = mix(edge, -.04 - y, back);
      edge = max(edge, .012 - abs(strap));
    } else {
      float neck = length(vec2(x, min(y - .246, 0.) * .84)) - .145;
      float arm = length(vec2(x - .366, min(y - .177, 0.) * .83)) - .137;
      edge = min(mix(neck, max(neck, .095 - y), back), arm);
    }
    float border = min(edge, hem);
    if (border < 0.) discard;

    vec3 n = normalize(norm);
    float light = dot(n, normalize(vec3(-.43, .72, .55))) * .5 + .5;
    float rim = pow(1. - clamp(n.z, 0., 1.), 3.);
    float satin = pow(max(0., dot(n, normalize(vec3(-.35, .33, .89)))), 10.);
    float band = lace ? .022 : .054;
    float seam = stripe(hem - band, .002);
    vec3 col;
    if (lace) {
      // Unroll the cup over the bust, so the pattern also follows its sides.
      vec2 uv = vec2(x + .48 * (.30 - z) * smoothstep(.185, .27, x), y - .24 * max(0., z - .09) * smoothstep(-.13, .08, y));
      float yarn = texture2D(thread, uv * 9.5).r;
      float embroidery = smoothstep(.19, .77, yarn);
      vec3 silk = mix(vec3(.115, .05, .135), vec3(.59, .32, .51), light);
      vec3 black = vec3(.035, .017, .052) + vec3(.098, .06, .12) * light;
      col = mix(silk, black, embroidery);
      col += (.7 - yarn) * .055 + .082 * satin * embroidery;
      float wire = length(vec2(x - .145, (y + .053) * .9)) - .143;
      float piping = max(stripe(wire, .006) * (1. - smoothstep(-.098, -.047, y)), seam);
      float bound = max(1. - smoothstep(.006, .009, edge), 1. - smoothstep(band, band + .002, hem));
      bound = max(bound, step(.091, y));
      col = mix(col, black + .09 * satin, max(bound, piping));
      col += vec3(.21, .12, .16) * (stripe(edge - .004, .001) + stripe(hem - .006, .001));
      // Rose gold sliders on the two adjustable straps.
      float buckle = max(abs(strap) - .0075, abs(y - .163) - .011);
      float metal = max(stripe(buckle, .0023), stripe(y - .163, .002));
      col = mix(col, vec3(.98, .73, .49) * (.75 + .25 * cos(y * 890.)), metal);
    } else {
      float rib = sin((rest.x + .13 * z) * 980.) * sin(y * 960.);
      float panel = x + .22 * (.17 - z) + .05 * sin(11. * y) - .213;
      vec3 ink = mix(vec3(.048, .045, .135), vec3(.265, .255, .49), light);
      vec3 pink = vec3(.98, .31, .53) * (.52 + .48 * light);
      vec3 ivory = vec3(1., .94, .86) * (.62 + .38 * light);
      col = mix(ink, ink * .66, max(smoothstep(0., .004, panel), step(hem, band)));
      col += rib * .024 + .065 * satin;
      col = mix(col, pink, max(stripe(edge - .014, .004), stripe(hem - .035, .006)));
      col = mix(col, ivory, max(stripe(edge - .004, .005), stripe(hem - .018, .003)));
      col += .072 * (seam + stripe(panel, .0015) * step(band, hem));
      vec2 badge = vec2(rest.x - .134, y - .011);
      float bars = stripe(badge.x - badge.y * .53, .0038) + stripe(badge.x - .014 - badge.y * .53, .0038);
      col = mix(col, ivory, bars * step(abs(badge.y), .009) * step(.2, z));
    }
    col += vec3(.095, .083, .14) * rim + .045 * stripe(border - .002, .0016);
    gl_FragColor = vec4(col, 1.);
  }
`;

/** Lace thread map (from the original simulator): geometric threads with tiny roses. */
function makeThreadTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const t = canvas.getContext('2d')!;
  t.scale(2, 2);
  t.fillStyle = '#000';
  t.fillRect(0, 0, 256, 256);
  t.lineCap = 'round';
  for (let u = -256; u < 512; u += 16) {
    t.beginPath();
    t.moveTo(u, 0);
    t.lineTo(u + 256, 256);
    t.moveTo(u, 0);
    t.lineTo(u - 256, 256);
    t.strokeStyle = '#777';
    t.lineWidth = 2;
    t.stroke();
  }
  const strokePath = (d: string, width = 5) => {
    t.strokeStyle = '#fff';
    t.lineWidth = width;
    t.stroke(new Path2D(d));
  };
  const rose = (x: number, y: number, scale: number, petals: number) => {
    t.save();
    t.translate(x, y);
    t.scale(scale, scale);
    for (let g = 0; g < petals; g++) {
      t.rotate((2 * Math.PI) / petals);
      const petal = 'M0 -9 C-45 -35 -7 -63 1 -53 C24 -63 37 -27 0 -9Z';
      t.fillStyle = '#595959';
      t.fill(new Path2D(petal));
      strokePath(petal, 6);
      strokePath('M0 -10 Q-11 -33 2 -43 M1 -12 Q11 -32 8 -36', 3);
    }
    t.beginPath();
    t.arc(0, 0, 11, 0, Math.PI * 2);
    t.fillStyle = '#fff';
    t.fill();
    t.restore();
  };
  for (const u of [-256, 0, 256]) {
    for (const y of [-256, 0, 256]) {
      t.save();
      t.translate(u + 64, y + 64);
      strokePath('M0 0 C165 -63 90 202 256 128 M128 128 C96 184 65 252 0 256');
      const leaves: Array<[number, number, number]> = [
        [67, 8, 0.6],
        [85, 27, -1],
        [107, 169, -1.7],
        [77, 217, 0.86],
      ];
      for (const [px, py, rot] of leaves) {
        t.save();
        t.translate(px, py);
        t.rotate(rot);
        strokePath('M0 0 Q-29 -24 1 -59 Q25 -21 0 0Z M0 0 L1 -47');
        t.restore();
      }
      rose(0, 0, 1.05, 6);
      rose(128, 128, 0.84, 5);
      rose(-34, 102, 0.46, 5);
      t.restore();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

/* -------------------------------------------------------------------------- */
/* Component                                                                  */
/* -------------------------------------------------------------------------- */

export function TorsoStage({ look, onHit, onMiss, onReady, className, showcase = false }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lookRef = useRef(look);
  const showcaseRef = useRef(showcase);
  const onHitRef = useRef(onHit);
  const onMissRef = useRef(onMiss);
  const onReadyRef = useRef(onReady);
  const apiRef = useRef<{ applyLook: (next: TorsoLook) => void } | null>(null);

  lookRef.current = look;
  onHitRef.current = onHit;
  onMissRef.current = onMiss;
  onReadyRef.current = onReady;

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      return;
    }
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(31, 1, 0.1, 10);
    camera.position.set(0, 0.02, 2.24);
    camera.lookAt(0, 0.02, 0);

    const group = new THREE.Group();
    scene.add(group);

    /* ---------- Shared rendering state ---------- */
    const palette: SkinPalette = SKIN_TONES.skin;
    const shade = NIPPLE_TONES.pink;
    const uniforms = {
      uBase: { value: new THREE.Vector3(...palette.base) },
      uLight: { value: new THREE.Vector3(...palette.light) },
      uDeep: { value: new THREE.Vector3(...palette.deep) },
      uAreola: { value: new THREE.Vector3(...shade.areola) },
      uNipple: { value: new THREE.Vector3(...shade.nipple) },
      uSpecPow: { value: palette.specPow },
      uSpecAmt: { value: palette.specAmt },
      uDecor: { value: 0 },
      uApexL: { value: new THREE.Vector3(0.211, -0.03, 0.313) },
      uApexR: { value: new THREE.Vector3(-0.211, -0.03, 0.313) },
      uTanXL: { value: new THREE.Vector3(0.95, 0, -0.32) },
      uTanYL: { value: new THREE.Vector3(-0.09, 0.96, -0.28) },
      uNrmL: { value: new THREE.Vector3(0.31, 0.29, 0.9) },
      uTanXR: { value: new THREE.Vector3(0.95, 0, 0.32) },
      uTanYR: { value: new THREE.Vector3(0.09, 0.96, -0.28) },
      uNrmR: { value: new THREE.Vector3(-0.31, 0.29, 0.9) },
    };
    const skinMaterial = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: SKIN_VERT,
      fragmentShader: SKIN_FRAG,
      side: THREE.FrontSide,
      transparent: false,
      depthWrite: true,
    });

    /* ---------- Mutable simulation state ---------- */
    interface Jiggle {
      p: THREE.Vector3;
      v: THREE.Vector3;
      waveAmp: number;
      wavePhase: number;
      waveOrigin: THREE.Vector3;
    }
    const makeJiggle = (): Jiggle => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), waveAmp: 0, wavePhase: 0, waveOrigin: new THREE.Vector3() });
    const jL = makeJiggle();
    const jR = makeJiggle();
    const drag = {
      active: false,
      origin: new THREE.Vector3(),
      offset: new THREE.Vector3(),
      target: new THREE.Vector3(),
      vel: new THREE.Vector3(),
    };
    const body = { rx: 0, ry: 0, vrx: 0, vry: 0, z: 0, vz: 0, aimX: 0, aimY: 0 };
    const physics = { stiffness: 50, bounce: 50, ripple: 50, size: 100 };
    let sizeTarget = 0; // (size - 100) / 100, clamped 0..1
    let sizeCurrent = 0; // ee — eased into the physics
    let sizeDisp = 0; // me — eased into the mesh inflation
    let lastedSizeDisplacement = -1;
    let blush = 0;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    /* Mesh data (filled after the model loads) */
    let bodyMesh: THREE.Mesh | null = null;
    let geometry: THREE.BufferGeometry | null = null;
    let vertexCount = 0;
    let restZ = new Float32Array(0);
    let displacementDir = new Float32Array(0); // ke
    let baseNormals = new Float32Array(0); // ue
    let weightL = new Float32Array(0); // Be
    let weightR = new Float32Array(0); // Te
    let weightBody = new Float32Array(0); // ot
    let weightCap = new Float32Array(0); // Ne
    let apexWeight = new Float32Array(0); // R
    let capGroups: { count: number; starts: Uint16Array; indices: Uint16Array } = { count: 0, starts: new Uint16Array([0]), indices: new Uint16Array(0) };
    let breastL = new THREE.Vector3(0.175, 0.098, 0.258);
    let breastR = new THREE.Vector3(-0.175, 0.098, 0.258);

    /* Garment (filled after the model loads) */
    interface Garment {
      mesh: THREE.Mesh;
      material: THREE.ShaderMaterial;
      rest: THREE.BufferAttribute;
      used: number[];
      weights: Float32Array;
      thread: THREE.CanvasTexture | null;
      set: (mode: TorsoClothingKey) => void;
      fit: (sizeOffset: number) => void;
    }
    let garment: Garment | null = null;
    let outfit: TorsoClothingKey = look.clothing;

    /* FX marker on the canvas never needed; parent shows DOM effects */

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const tmpA = new THREE.Vector3();
    const tmpB = new THREE.Vector3();
    const tmpC = new THREE.Vector3();
    const tmpPlane = new THREE.Plane();
    const tmpHit = new THREE.Vector3();
    const upAxis = new THREE.Vector3(0, 1, 0);

    interface PointerState {
      id: number;
      startX: number;
      startY: number;
      startTime: number;
      maxDist: number;
      side: 'L' | 'R' | 'C';
      originLocal: THREE.Vector3;
      originRest: THREE.Vector3;
      lx: number;
      ly: number;
    }
    let activePointer: PointerState | null = null;
    let lastHover: { x: number; y: number; t: number } | null = null;
    let lastSlapL = 0;
    let lastSlapR = 0;
    let lastMoveCheck = 0;
    let lastSlapFx = 0;
    let disposed = false;

    function physicsParams() {
      const stiff = physics.stiffness / 100;
      const bounce = physics.bounce / 100;
      const wave = physics.ripple / 100;
      return {
        k: (120 + stiff * stiff * 160 + stiff * 250) * (1 - 0.69 * sizeCurrent),
        maxScale: (1.32 - stiff * 0.64) * (1 + 0.52 * sizeCurrent),
        c: (bounce <= 0.5 ? 21 - bounce * 23.6 : 9.2 - (bounce - 0.5) * 12.2) + sizeCurrent * 6,
        waveDecay: (bounce <= 0.5 ? 9.6 - bounce * 8.8 : 5.2 - (bounce - 0.5) * 6) * (1 - 0.36 * sizeCurrent),
        couple: 10 + bounce * 24,
        impulseGain: 0.55 + wave * 0.9,
        waveGain: 0.2 + wave * 1.6,
      };
    }

    function applyImpulse(side: 'L' | 'R' | 'C', origin: THREE.Vector3, dir: THREE.Vector3, strength: number) {
      const { impulseGain, waveGain } = physicsParams();
      const R = Math.max(0.25, Math.min(1.55, strength));
      const T = R * impulseGain;
      const d = R * waveGain;
      const V = side === 'L' ? jL : side === 'R' ? jR : null;
      const N = side === 'L' ? jR : side === 'R' ? jL : null;
      if (V && N) {
        V.v.addScaledVector(dir, 1.12 * T);
        V.v.z -= 0.78 * T;
        V.v.y += 0.28 * T;
        V.waveAmp = Math.min(0.055, V.waveAmp + 0.022 * d);
        V.wavePhase = 0;
        V.waveOrigin.copy(origin);
        N.v.addScaledVector(dir, 0.24 * T);
        N.v.z -= 0.18 * T;
        N.waveAmp = Math.min(0.034, N.waveAmp + 0.009 * d);
      } else {
        jL.v.addScaledVector(dir, 0.65 * T);
        jR.v.addScaledVector(dir, 0.65 * T);
        jL.v.z -= 0.45 * T;
        jR.v.z -= 0.45 * T;
        jL.waveAmp = Math.min(0.044, jL.waveAmp + 0.014 * d);
        jR.waveAmp = Math.min(0.044, jR.waveAmp + 0.014 * d);
        jL.waveOrigin.copy(origin);
        jR.waveOrigin.copy(origin);
      }
      body.vry += dir.x * 1.15 * R;
      body.vrx -= dir.y * 0.78 * R;
      body.vz -= 0.36 * R;
      blush = Math.min(1, blush + 0.34 * R);
      wake();
    }

    /* ---------- Garment (lace bra / sports top) ---------- */
    function buildGarment(geo: THREE.BufferGeometry): Garment | null {
      const basePos = geo.getAttribute('aBasePos') as THREE.BufferAttribute | undefined;
      const capAttr = geo.getAttribute('aCap') as THREE.BufferAttribute | undefined;
      const indexAttr = geo.getIndex();
      if (!basePos || !capAttr || !indexAttr) return null;

      const used: number[] = [];
      const seen = new Map<string, number>();
      const vertexToUsed = new Int32Array(basePos.count).fill(-1);
      const points: number[] = [];
      for (let i = 0; i < indexAttr.count; i += 3) {
        const a = indexAttr.getX(i);
        const b = indexAttr.getX(i + 1);
        const c = indexAttr.getX(i + 2);
        if (capAttr.getX(a) < 0.5 || capAttr.getX(b) < 0.5 || capAttr.getX(c) < 0.5) continue;
        for (const vertex of [a, b, c]) {
          if (vertexToUsed[vertex] < 0) {
            const x = basePos.getX(vertex);
            const y = basePos.getY(vertex);
            const z = basePos.getZ(vertex);
            const key = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
            let idx = seen.get(key);
            if (idx === undefined) {
              idx = used.length;
              seen.set(key, idx);
              used.push(vertex);
            }
            vertexToUsed[vertex] = idx;
          }
          points.push(vertexToUsed[vertex]);
        }
      }
      const count = used.length;
      const restArray = new Float32Array(count * 3);
      const weights = new Float32Array(count);
      const smoothstep = THREE.MathUtils.smoothstep;
      const lerp = THREE.MathUtils.lerp;
      for (let i = 0; i < count; i++) {
        const vertex = used[i];
        const x = basePos.getX(vertex);
        const y = basePos.getY(vertex);
        const z = basePos.getZ(vertex);
        const ax = Math.abs(x);
        weights[i] = (1 - smoothstep(Math.hypot(ax - 0.21, y + 0.03), 0.054, 0.115)) * smoothstep(z, 0.175, 0.25);
        const flattened = 0.34 - 4.9 * (ax - 0.16) ** 2 - 3.8 * (y + 0.052) ** 2;
        restArray[i * 3] = x;
        restArray[i * 3 + 1] = y;
        restArray[i * 3 + 2] = lerp(z, flattened, weights[i]);
      }
      const rest = new THREE.BufferAttribute(restArray, 3);
      const gGeo = new THREE.BufferGeometry();
      gGeo.setAttribute('aRest', rest);
      gGeo.setAttribute('position', rest.clone());
      gGeo.setIndex(points);
      const gUniforms = { lace: { value: false }, thread: { value: null as THREE.Texture | null } };
      const gMat = new THREE.ShaderMaterial({
        uniforms: gUniforms,
        vertexShader: CLOTH_VERT,
        fragmentShader: CLOTH_FRAG,
        side: THREE.FrontSide,
      });
      const mesh = new THREE.Mesh(gGeo, gMat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 2;

      const nVec = new THREE.Vector3();
      const tVec = new THREE.Vector3();

      const g: Garment = {
        mesh,
        material: gMat,
        rest,
        used,
        weights,
        thread: null,
        set(mode) {
          mesh.visible = mode !== 'none';
          gUniforms.lace.value = mode === 'lace';
          if (mode === 'lace' && !g.thread) {
            g.thread = makeThreadTexture();
            gUniforms.thread.value = g.thread;
          }
        },
        fit(M) {
          if (!mesh.visible || !geometry) return;
          const bodyPos = geometry.getAttribute('position') as THREE.BufferAttribute;
          const bodyNormal = geometry.getAttribute('normal') as THREE.BufferAttribute;
          if (!bodyPos || !bodyNormal) return;
          const isLace = gUniforms.lace.value;
          const offset = isLace ? 0.009 : 0.012;
          const gPos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
          const baseRest = geo.getAttribute('aBasePos') as THREE.BufferAttribute;
          const restPos = g.rest;
          for (let i = 0; i < count; i++) {
            const v = used[i];
            const nap = weights[i];
            const off = offset * (1 - nap);
            const px = bodyPos.getX(v) + off * bodyNormal.getX(v);
            const py = bodyPos.getY(v) + off * bodyNormal.getY(v);
            let pz = bodyPos.getZ(v) + off * bodyNormal.getZ(v);
            pz += (restPos.getZ(i) - baseRest.getZ(v)) * (1 + 0.5355 * M);
            if (pz > 0.07 && Math.abs(px) < 0.235) {
              const j = (py + 0.057 + M * 0.014) / (1 + 0.45 * M);
              const zTarget = 0.336 + 0.136 * M - j * j * (j > 0 ? 10 : 4.5);
              const ke = 1 - smoothstep(Math.abs(px), 0.08, 0.235);
              const ue = isLace ? 0.56 : 1;
              pz += Math.max(0, zTarget - pz) * ke * ue * smoothstep(py, -0.28 - M * 0.04, -0.195);
            }
            gPos.setXYZ(i, px, py, pz);
          }
          gPos.needsUpdate = true;
          mesh.geometry.computeVertexNormals();
          const normals = mesh.geometry.getAttribute('normal') as THREE.BufferAttribute;
          for (let i = 0; i < count; i++) {
            const nap = weights[i];
            if (!nap) continue;
            const x = restPos.getX(i);
            const y = restPos.getY(i);
            nVec.set((x - Math.sign(x) * 0.16) * 9.8, (y + 0.052) * 7.6, 1).normalize();
            tVec.fromBufferAttribute(normals, i);
            nVec.lerp(tVec, 1 - nap).normalize();
            normals.setXYZ(i, nVec.x, nVec.y, nVec.z);
          }
          normals.needsUpdate = true;
        },
      };
      return g;
    }

    /* ---------- Vertex build + deformation ---------- */
    function buildCapGroups(z: Float32Array, cap: Float32Array) {
      const map = new Map<string, number[]>();
      const count = z.length / 3;
      for (let i = 0; i < count; i++) {
        if (cap[i] < 0.5) continue;
        const key = `${Math.round(z[i * 3] * 1e4)},${Math.round(z[i * 3 + 1] * 1e4)},${Math.round(z[i * 3 + 2] * 1e4)}`;
        let list = map.get(key);
        if (!list) {
          list = [];
          map.set(key, list);
        }
        list.push(i);
      }
      const starts: number[] = [0];
      const indices: number[] = [];
      for (const list of map.values()) {
        if (list.length <= 1) continue;
        for (const idx of list) indices.push(idx);
        starts.push(indices.length);
      }
      return { count: starts.length - 1, starts: new Uint16Array(starts), indices: new Uint16Array(indices) };
    }

    function deform() {
      if (!geometry || !bodyMesh) return;
      const atRest =
        !jL.waveAmp &&
        !jR.waveAmp &&
        jL.p.lengthSq() + jR.p.lengthSq() + drag.offset.lengthSq() < 1e-10;
      if (atRest && sizeDisp === lastedSizeDisplacement) return;
      lastedSizeDisplacement = atRest ? sizeDisp : -1;

      const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const O = jL.p.x;
      const R = jL.p.y;
      const T = jL.p.z;
      const D = jR.p.x;
      const V = jR.p.y;
      const N = jR.p.z;
      const W = -T * 0.95;
      const ge = -N * 0.95;
      const waveL = jL.waveAmp > 3e-4;
      const waveR = jR.waveAmp > 3e-4;
      const dragActive = drag.offset.lengthSq() > 1e-7;
      const ox = drag.origin.x;
      const oy = drag.origin.y;
      const oz = drag.origin.z;
      const sx = drag.offset.x;
      const sy = drag.offset.y;
      const sz = drag.offset.z;
      const lx = breastL.x;
      const ly = breastL.y;
      const rx = breastR.x;
      const ry = breastR.y;
      const waistX = (O + D) * 0.05;
      const waistY = (R + V) * 0.04;

      for (let i = 0; i < vertexCount; i++) {
        const o = i * 3;
        const x0 = restZ[o];
        const y0 = restZ[o + 1];
        const z0 = restZ[o + 2];
        let x = x0 + sizeDisp * displacementDir[o];
        let y = y0 + sizeDisp * displacementDir[o + 1];
        let z = z0 + sizeDisp * displacementDir[o + 2];
        const wl = weightL[i];
        const wr = weightR[i];
        const wb = weightCap[i];

        if (wl > 0.001) {
          x += O * wl + (x0 - lx) * W * wl;
          y += R * wl + (y0 - ly) * W * wl;
          z += T * wl;
          if (waveL) {
            const dx = x0 - jL.waveOrigin.x;
            const dy = y0 - jL.waveOrigin.y;
            const dz = z0 - jL.waveOrigin.z;
            const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
            const wave = Math.sin(dist * 34 - jL.wavePhase) * Math.exp(-dist * 7.5) * jL.waveAmp * wl;
            x += baseNormals[o] * wave;
            y += baseNormals[o + 1] * wave;
            z += baseNormals[o + 2] * wave;
          }
        }
        if (wr > 0.001) {
          x += D * wr + (x0 - rx) * ge * wr;
          y += V * wr + (y0 - ry) * ge * wr;
          z += N * wr;
          if (waveR) {
            const dx = x0 - jR.waveOrigin.x;
            const dy = y0 - jR.waveOrigin.y;
            const dz = z0 - jR.waveOrigin.z;
            const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
            const wave = Math.sin(dist * 34 - jR.wavePhase) * Math.exp(-dist * 7.5) * jR.waveAmp * wr;
            x += baseNormals[o] * wave;
            y += baseNormals[o + 1] * wave;
            z += baseNormals[o + 2] * wave;
          }
        }
        if (dragActive && wb > 0.5) {
          const dx = x0 - ox;
          const dy = y0 - oy;
          const dz = z0 - oz;
          const dist2 = dx * dx + dy * dy + dz * dz;
          if (dist2 < 0.045) {
            const falloff = Math.exp(-dist2 / 0.009) * (0.22 + 0.78 * (wl > wr ? wl : wr));
            x += sx * falloff;
            y += sy * falloff;
            z += sz * falloff;
          }
        }
        const bodyW = weightBody[i];
        if (bodyW > 0.01) {
          x += waistX * bodyW;
          y += waistY * bodyW;
        }
        arr[o] = x;
        arr[o + 1] = y;
        arr[o + 2] = z;
      }
      posAttr.needsUpdate = true;
      geometry.computeVertexNormals();

      // Smooth the flat cut caps (neck, arms, waist) so their normals stay consistent.
      if (capGroups.count > 0) {
        const normals = geometry.getAttribute('normal') as THREE.BufferAttribute;
        const nArr = normals.array as Float32Array;
        const { count, starts, indices } = capGroups;
        for (let g = 0; g < count; g++) {
          const from = starts[g];
          const to = starts[g + 1];
          let nx = 0;
          let ny = 0;
          let nz = 0;
          for (let k = from; k < to; k++) {
            const off = indices[k] * 3;
            nx += nArr[off];
            ny += nArr[off + 1];
            nz += nArr[off + 2];
          }
          const inv = 1 / Math.max(1e-6, Math.sqrt(nx * nx + ny * ny + nz * nz));
          nx *= inv;
          ny *= inv;
          nz *= inv;
          for (let k = from; k < to; k++) {
            const off = indices[k] * 3;
            nArr[off] = nx;
            nArr[off + 1] = ny;
            nArr[off + 2] = nz;
          }
        }
        normals.needsUpdate = true;
      }
      garment?.fit(sizeDisp);
    }

    function stepJiggle(e: Jiggle, l: Jiggle, dt: number, o: ReturnType<typeof physicsParams>) {
      const { k, c, couple, maxScale, waveDecay } = o;
      e.v.x += (-k * e.p.x - c * e.v.x + couple * (l.p.x - e.p.x)) * dt;
      e.v.y += (-k * e.p.y - c * e.v.y + couple * (l.p.y - e.p.y)) * dt;
      e.v.z += (-k * 1.15 * e.p.z - c * e.v.z + couple * (l.p.z - e.p.z)) * dt;
      e.p.addScaledVector(e.v, dt);
      e.p.x = 0.064 * maxScale * Math.tanh(e.p.x / (0.064 * maxScale));
      e.p.y = 0.056 * maxScale * Math.tanh(e.p.y / (0.056 * maxScale));
      e.p.z = 0.052 * maxScale * Math.tanh(e.p.z / (0.052 * maxScale));
      if (e.waveAmp > 2e-4) {
        e.wavePhase += dt * (34 - 19 * sizeCurrent);
        e.waveAmp *= Math.exp(-dt * waveDecay);
      } else {
        e.waveAmp = 0;
      }
    }

    let elapsed = 0;

    function simulate(dt: number) {
      elapsed += dt;
      const p = physicsParams();
      const substeps = 3;
      const h = dt / substeps;
      for (let s = 0; s < substeps; s++) {
        stepJiggle(jL, jR, h, p);
        stepJiggle(jR, jL, h, p);
        const stiffness = drag.active ? 260 : 240 - 172 * sizeCurrent;
        const damping = drag.active ? 20 : 11 + 7 * sizeCurrent;
        if (!drag.active) drag.target.set(0, 0, 0);
        drag.vel.x += ((drag.target.x - drag.offset.x) * stiffness - drag.vel.x * damping) * h;
        drag.vel.y += ((drag.target.y - drag.offset.y) * stiffness - drag.vel.y * damping) * h;
        drag.vel.z += ((drag.target.z - drag.offset.z) * stiffness - drag.vel.z * damping) * h;
        drag.offset.addScaledVector(drag.vel, h);

        const aimX = body.aimX * 0.24;
        const aimY = body.aimY * 0.12;
        body.vry += ((aimX - body.ry) * 44 - body.vry * 7.8) * h;
        body.vrx += ((aimY - body.rx) * 44 - body.vrx * 7.8) * h;
        body.vz += (-body.z * 110 - body.vz * 12) * h;
        body.ry += body.vry * h;
        body.rx += body.vrx * h;
        body.z += body.vz * h;
      }
      blush = Math.max(0, blush - dt * 0.24);
      uniforms.uDecor.value = DECOR_MODE[lookRef.current.accessory] ?? 0;

      const breathe = reduceMotion.matches ? 0 : Math.sin(elapsed * 1.65) * 0.007;
      group.rotation.set(body.rx, body.ry - 0.14, 0);
      group.position.set(0, breathe, body.z);
      deform();
    }

    /* ---------- Look application ---------- */
    function applyLook(next: TorsoLook) {
      const tone = SKIN_TONES[next.material] ?? SKIN_TONES.skin;
      uniforms.uBase.value.set(...tone.base);
      uniforms.uLight.value.set(...tone.light);
      uniforms.uDeep.value.set(...tone.deep);
      const shade = NIPPLE_TONES[next.nipple] ?? NIPPLE_TONES.pink;
      uniforms.uAreola.value.set(...shade.areola);
      uniforms.uNipple.value.set(...shade.nipple);
      uniforms.uSpecPow.value = tone.specPow;
      uniforms.uSpecAmt.value = tone.specAmt;
      uniforms.uDecor.value = DECOR_MODE[next.accessory] ?? 0;

      physics.stiffness = Math.max(0, Math.min(100, next.stiffness));
      physics.bounce = Math.max(0, Math.min(100, next.bounce));
      physics.ripple = Math.max(0, Math.min(100, next.ripple));
      physics.size = Math.max(100, Math.min(200, next.size));
      sizeTarget = Math.max(0, Math.min(1, (physics.size - 100) / 100));

      outfit = next.clothing;
      garment?.set(outfit);
      wake();
    }

    /* ---------- Render loop ---------- */
    let raf = 0;
    let lastT = performance.now();
    let readyFired = false;

    function frame(now: number) {
      raf = requestAnimationFrame(frame);
      if (disposed) return;
      if (document.hidden) {
        lastT = now;
        return;
      }
      const dt = Math.min(0.04, Math.max(0.001, (now - lastT) / 1000));
      lastT = now;
      if (reduceMotion.matches) {
        sizeCurrent = sizeTarget;
        sizeDisp = sizeTarget;
      } else {
        sizeCurrent += (sizeTarget - sizeCurrent) * (1 - Math.exp(-dt * 12));
        sizeDisp += (sizeTarget - sizeDisp) * (1 - Math.exp(-dt * 14));
      }
      simulate(dt);
      if (bodyMesh) renderer.render(scene, camera);
      if (!readyFired && bodyMesh) {
        readyFired = true;
        onReadyRef.current?.();
      }
    }

    function wake() {
      // The loop runs continuously; nothing extra needed.
    }

    /* ---------- Pointer interaction ---------- */
    function pointerCoords(e: PointerEvent) {
      const rect = canvas!.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      return { lx: e.clientX - rect.left, ly: e.clientY - rect.top, rect };
    }

    function raycastBody(e: PointerEvent) {
      if (!bodyMesh) return null;
      pointerCoords(e);
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObject(bodyMesh, false);
      if (!hits.length) return null;
      const local = bodyMesh.worldToLocal(hits[0].point.clone());
      return { local };
    }

    function sideOf(point: THREE.Vector3): 'L' | 'R' | 'C' {
      const dl = point.distanceTo(breastL);
      const dr = point.distanceTo(breastR);
      if (Math.min(dl, dr) > 0.28) return 'C';
      return dl <= dr ? 'L' : 'R';
    }

    function onPointerDown(e: PointerEvent) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (!bodyMesh) return;
      const hit = raycastBody(e);
      if (!hit) {
        onMissRef.current?.({ x: e.clientX, y: e.clientY });
        return;
      }
      e.preventDefault();
      try {
        canvas!.setPointerCapture(e.pointerId);
      } catch { /* ignore */ }
      const side = sideOf(hit.local);
      const rect = canvas!.getBoundingClientRect();
      activePointer = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startTime: performance.now(),
        maxDist: 0,
        side,
        originLocal: hit.local.clone(),
        originRest: hit.local.clone(),
        lx: e.clientX - rect.left,
        ly: e.clientY - rect.top,
      };
      drag.active = true;
      drag.origin.copy(hit.local);
      drag.target.set(0, 0, -0.02);
      blush = Math.min(1, blush + 0.14);
      wake();
    }

    function onPointerMove(e: PointerEvent) {
      if (!bodyMesh) return;
      const { rect } = pointerCoords(e);
      body.aimX = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width - 0.5) * 2));
      body.aimY = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height - 0.5) * 2));

      if (activePointer && activePointer.id === e.pointerId) {
        const dist = Math.hypot(e.clientX - activePointer.startX, e.clientY - activePointer.startY);
        activePointer.maxDist = Math.max(activePointer.maxDist, dist);
        const hit = raycastBody(e);
        if (hit) {
          tmpA.copy(camera.position);
          camera.getWorldDirection(tmpB);
          tmpPlane.setFromNormalAndCoplanarPoint(tmpB.negate(), hit.local.clone().applyMatrix4(bodyMesh.matrixWorld));
          pointerCoords(e);
          raycaster.setFromCamera(pointerNdc, camera);
          if (raycaster.ray.intersectPlane(tmpPlane, tmpHit)) {
            const { maxScale } = physicsParams();
            const local = bodyMesh.worldToLocal(tmpHit.clone());
            tmpC.copy(local).sub(activePointer.originLocal);
            const tanh = Math.tanh;
            const distLen = tmpC.length();
            const pull = Math.min(0.036, distLen * 0.22) - 0.012;
            const nx = 0.062 * maxScale * tanh((tmpC.x * 0.45) / (0.062 * maxScale));
            const ny = 0.052 * maxScale * tanh((tmpC.y * 0.42) / (0.052 * maxScale));
            const nz = 0.046 * maxScale * tanh((tmpC.z * 0.35 + pull) / (0.046 * maxScale));
            drag.target.set(nx * 0.52, ny * 0.52, nz * 0.55).multiplyScalar(1 + 0.55 * sizeCurrent);
            const breast = activePointer.side === 'L' ? jL : activePointer.side === 'R' ? jR : null;
            if (breast) {
              breast.v.x += (nx - breast.p.x) * 0.55;
              breast.v.y += (ny - breast.p.y) * 0.55;
              breast.v.z += (nz - breast.p.z) * 0.55;
            }
            blush = Math.min(1, blush + 0.014);
          }
        }
        activePointer.lx = e.clientX - rect.left;
        activePointer.ly = e.clientY - rect.top;
        return;
      }

      // Hover / swipe gestures (fast horizontal swipes across a breast = slap).
      const now = performance.now();
      if (now - lastMoveCheck < 14) return;
      lastMoveCheck = now;
      const hit = raycastBody(e);
      if (!hit) {
        lastHover = null;
        if (!activePointer) drag.active = false;
        canvas!.style.cursor = 'default';
        return;
      }
      canvas!.style.cursor = 'pointer';
      const side = sideOf(hit.local);
      if (lastHover) {
        const dtMove = Math.max(8, now - lastHover.t) / 1000;
        const dx = e.clientX - lastHover.x;
        const dy = e.clientY - lastHover.y;
        const speed = Math.hypot(dx, dy) / dtMove;
        if (speed > 860 && side !== 'C') {
          const last = side === 'L' ? lastSlapL : lastSlapR;
          if (now - last > 155) {
            if (side === 'L') lastSlapL = now;
            else lastSlapR = now;
            const dir = tmpA.set(dx, -dy, 0).normalize().clone();
            const strength = Math.max(0.55, Math.min(1.4, (speed - 650) / 1450));
            applyImpulse(side, hit.local, dir, strength);
            if (now - lastSlapFx > 420) lastSlapFx = now;
          }
        } else if (speed > 28) {
          drag.active = true;
          drag.origin.lerp(hit.local, 0.42);
          drag.target.set(
            Math.max(-0.018, Math.min(0.018, dx * 0.001)),
            Math.max(-0.018, Math.min(0.018, -dy * 0.001)),
            -0.02,
          );
          const breast = side === 'L' ? jL : side === 'R' ? jR : null;
          if (breast) {
            const { impulseGain } = physicsParams();
            breast.v.x += Math.max(-0.14, Math.min(0.14, dx * 0.0045)) * impulseGain;
            breast.v.y += Math.max(-0.14, Math.min(0.14, -dy * 0.0045)) * impulseGain;
            breast.v.z -= 0.036 * impulseGain;
          }
          blush = Math.min(1, blush + 0.016);
        }
      }
      lastHover = { x: e.clientX, y: e.clientY, t: now };
    }

    function onPointerUp(e: PointerEvent) {
      if (!activePointer || activePointer.id !== e.pointerId) return;
      const held = performance.now() - activePointer.startTime;
      const side = activePointer.side;
      const origin = activePointer.originRest;
      const maxDist = activePointer.maxDist;
      const state = activePointer;
      activePointer = null;
      drag.active = false;
      lastHover = null;

      if (held < 210 && maxDist < 14) {
        // Quick tap: jiggle the tapped breast (or both if it was the middle of the chest).
        const dirX = (side === 'L' ? 0.2 : side === 'R' ? -0.2 : 0) + (Math.random() - 0.5) * 0.24;
        const dir = new THREE.Vector3(dirX, 0.24, -0.86).normalize();
        applyImpulse(side, origin, dir, 1.1);
        if (side === 'C') {
          onMissRef.current?.({ x: e.clientX, y: e.clientY });
        } else {
          onHitRef.current?.({ side: side === 'L' ? 'left' : 'right', x: e.clientX, y: e.clientY });
        }
      } else {
        // Dragged and released: let the stretch spring back with a wave.
        const breast = side === 'L' ? jL : side === 'R' ? jR : null;
        const strength = Math.max(0.35, Math.min(1.35, (breast ? breast.p.length() : drag.offset.length()) * 18));
        if (breast) {
          const { waveGain } = physicsParams();
          breast.v.addScaledVector(breast.p, -11.5);
          breast.waveAmp = Math.min(0.052, breast.waveAmp + 0.018 * strength * waveGain);
          breast.wavePhase = 0;
          breast.waveOrigin.copy(origin);
        }
        blush = Math.min(1, blush + 0.1);
        void state;
      }
    }

    function onPointerCancel(e: PointerEvent) {
      if (activePointer && activePointer.id === e.pointerId) {
        activePointer = null;
        drag.active = false;
      }
    }

    function onPointerLeave() {
      lastHover = null;
      body.aimX = 0;
      body.aimY = 0;
      if (!activePointer) drag.active = false;
      canvas!.style.cursor = 'default';
    }

    const interactive = !showcaseRef.current;
    if (interactive) {
      canvas.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerCancel);
      canvas.addEventListener('pointerleave', onPointerLeave);
    }

    /* ---------- Resize ---------- */
    function resize() {
      const w = host!.clientWidth;
      const h = host!.clientHeight;
      if (!w || !h) return;
      const scale = Math.min(window.devicePixelRatio || 1, 1.8, 1300 / Math.max(w, h));
      const pw = Math.round(w * scale);
      const ph = Math.round(h * scale);
      camera.aspect = w / h;
      camera.position.z = 1.98 * Math.max(1, 1.14 / camera.aspect);
      camera.updateProjectionMatrix();
      renderer.setSize(pw, ph, false);
      camera.updateMatrixWorld();
    }
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    /* ---------- Load the Miyabi torso model ---------- */
    (async () => {
      try {
        const res = await fetch(MODEL_URL, { cache: 'force-cache' });
        if (!res.ok) throw new Error(`Torso model HTTP ${res.status}`);
        const asset = parseGlb(await res.arrayBuffer());
        if (disposed) return;

        const count = asset.positions.length / 3;
        vertexCount = count;
        restZ = new Float32Array(asset.positions);
        displacementDir = new Float32Array(count * 3);
        baseNormals = new Float32Array(asset.normals);
        weightL = new Float32Array(count);
        weightR = new Float32Array(count);
        weightBody = new Float32Array(count);
        weightCap = new Float32Array(count);
        apexWeight = new Float32Array(count);
        breastL = asset.breastL.clone();
        breastR = asset.breastR.clone();

        const breastAttr = new Float32Array(count * 2);
        const apexAttr = new Float32Array(count);

        const leftTangent = tmpA;
        const leftNormal = new THREE.Vector3().subVectors(asset.apexL, asset.breastL);
        if (leftNormal.lengthSq() < 1e-6) leftNormal.set(0, 0.09, 0.995);
        leftNormal.normalize();
        const leftTx = new THREE.Vector3().crossVectors(upAxis, leftNormal).normalize();
        const leftTy = new THREE.Vector3().crossVectors(leftNormal, leftTx).normalize();

        const rightNormal = new THREE.Vector3().subVectors(asset.apexR, asset.breastR);
        if (rightNormal.lengthSq() < 1e-6) rightNormal.set(0, 0.09, 0.995);
        rightNormal.normalize();
        const rightTx = new THREE.Vector3().crossVectors(upAxis, rightNormal).normalize();
        const rightTy = new THREE.Vector3().crossVectors(rightNormal, rightTx).normalize();
        void leftTangent;

        const smoothstep = THREE.MathUtils.smoothstep;
        for (let i = 0; i < count; i++) {
          const o = i * 3;
          const x = restZ[o];
          const y = restZ[o + 1];
          const z = restZ[o + 2];
          const wl = asset.colors[i * 4] ?? 0;
          const wr = asset.colors[i * 4 + 1] ?? 0;
          const wb = asset.colors[i * 4 + 2] ?? 0;
          const wc = asset.colors[i * 4 + 3] ?? 0;
          weightL[i] = wl;
          weightR[i] = wr;
          weightBody[i] = wb;
          weightCap[i] = wc;
          breastAttr[i * 2] = wl;
          breastAttr[i * 2 + 1] = wr;

          const near = Math.min(
            Math.hypot(x - asset.apexL.x, y - asset.apexL.y, z - asset.apexL.z),
            Math.hypot(x - asset.apexR.x, y - asset.apexR.y, z - asset.apexR.z),
          );
          const nap = Math.max(0, Math.min(1, (0.075 - near) / (0.075 - 0.012)));
          const apexW = nap * nap * (3 - 2 * nap);
          apexWeight[i] = apexW;
          apexAttr[i] = apexW;

          // Rest-pose sculpt: fuller, rounder, perkier breasts (matches the reference look).
          const wB = Math.max(wl, wr);
          if (wB > 0.001) {
            const t = Math.max(0, Math.min(1, wB));
            const sm = t * t * (3 - 2 * t);
            const c = wl >= wr ? asset.breastL : asset.breastR;
            const side = x >= 0 ? 1 : -1;
            const widen = 1 + 0.15 * sm;
            const nx = c.x + (x - c.x) * widen + side * 0.011 * sm;
            const low = Math.max(0, Math.min(1, (c.y - y) / 0.13 + 0.25));
            const ny = y + 0.024 * sm * low;
            const nz = z + (0.026 + 0.014 * sm) * sm;
            restZ[o] = nx;
            restZ[o + 1] = ny;
            restZ[o + 2] = nz;
          }

          const center = wl >= wr ? breastL : breastR;
          const scale = Math.max(wl, wr) * wc * 0.85;
          const mask = Math.max(0, Math.min(1, (Math.abs(x) - 0.008) / 0.11));
          displacementDir[o] = (x - center.x * 0.72) * 0.8 * scale * mask;
          displacementDir[o + 1] = ((y - center.y) * 0.7 - 0.01) * scale;
          displacementDir[o + 2] = Math.max(0, z - 0.08) * 0.63 * scale;

          if (apexW > 0) {
            const target = wl >= wr ? leftNormal : rightNormal;
            tmpC.set(baseNormals[o], baseNormals[o + 1], baseNormals[o + 2]).lerp(target, apexW).normalize();
            baseNormals[o] = tmpC.x;
            baseNormals[o + 1] = tmpC.y;
            baseNormals[o + 2] = tmpC.z;
          }
        }

        capGroups = buildCapGroups(restZ, weightCap);

        geometry = new THREE.BufferGeometry();
        const posAttr = new THREE.BufferAttribute(new Float32Array(restZ), 3);
        posAttr.setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute('position', posAttr);
        geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(asset.normals), 3));
        geometry.setAttribute('aCap', new THREE.BufferAttribute(new Float32Array(weightCap), 1));
        geometry.setAttribute('aApex', new THREE.BufferAttribute(new Float32Array(apexAttr), 1));
        geometry.setAttribute('aBreast', new THREE.BufferAttribute(new Float32Array(breastAttr), 2));
        geometry.setAttribute('aBasePos', new THREE.BufferAttribute(new Float32Array(restZ), 3));
        geometry.setIndex(Array.from(asset.indices));

        uniforms.uApexL.value.copy(asset.apexL);
        uniforms.uApexR.value.copy(asset.apexR);
        uniforms.uTanXL.value.copy(leftTx);
        uniforms.uTanYL.value.copy(leftTy);
        uniforms.uNrmL.value.copy(leftNormal);
        uniforms.uTanXR.value.copy(rightTx);
        uniforms.uTanYR.value.copy(rightTy);
        uniforms.uNrmR.value.copy(rightNormal);
        uniforms.uDecor.value = DECOR_MODE[lookRef.current.accessory] ?? 0;

        bodyMesh = new THREE.Mesh(geometry, skinMaterial);
        bodyMesh.frustumCulled = false;
        bodyMesh.renderOrder = 3;
        group.add(bodyMesh);

        garment = buildGarment(geometry);
        if (garment) {
          garment.set(outfit);
          group.add(garment.mesh);
        }

        applyLook(lookRef.current);
        resize();
      } catch (error) {
        console.warn('[arena] Could not load the torso model:', error instanceof Error ? error.message : error);
      }
    })();

    apiRef.current = { applyLook };
    applyLook(lookRef.current);
    raf = requestAnimationFrame(frame);

    /* ---------- Cleanup ---------- */
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      apiRef.current = null;
      if (!showcaseRef.current) {
        canvas.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerCancel);
        canvas.removeEventListener('pointerleave', onPointerLeave);
      }
      if (garment) {
        garment.mesh.geometry.dispose();
        garment.material.dispose();
        garment.thread?.dispose();
      }
      if (geometry) geometry.dispose();
      skinMaterial.dispose();
      renderer.dispose();
    };
    // Scene is created once; look changes flow through apiRef.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    apiRef.current?.applyLook(look);
  }, [look]);

  return (
    <div ref={hostRef} className={className ?? 'relative h-full w-full'}>
      <canvas ref={canvasRef} className="arena-stage-canvas block h-full w-full" aria-label={showcase ? 'Real-skin torso preview' : 'Interactive real-skin torso'} />
    </div>
  );
}
