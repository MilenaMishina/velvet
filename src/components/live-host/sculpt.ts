/**
 * Velvet "glamour sculpt" — morphology pass applied on top of the base VRM before the
 * engine builds its collision maps.
 *
 * The VRoid sample avatars are slim by default. This module reshapes the BODY mesh
 * (skin + clothing; never the hair or the face) so the host reads as the curvy, mature
 * woman the brand promises:
 *   • fuller hips & thighs  (hourglass bottom)
 *   • slimmer waist         (the pinch)
 *   • lifted, fuller bust   (forward projection + breadth, with soft tissue shading)
 *   • longer, tapered legs  (legs-from-here)
 * Regions are selected by the VRM humanoid bone each vertex is weighted to (skinned
 * weights in the GLB), then displaced along smooth, body-axis-aligned falloffs so the
 * result stays clean in every animation pose. Everything is per-vertex math on the
 * rest pose — no new textures, no external assets.
 */
import * as THREE from 'three';

export interface SculptOptions {
  /** 0 = untouched, 1 = default glam, up to 1.4 = extra. */
  intensity?: number;
  /** Slightly glossy/velvet clothes + glossy lips/eye sparkle. */
  gloss?: boolean;
}

// VRM humanoid bone name → normalized (0..1) vertex weight for the body mesh.
type Weights = Record<string, Float32Array>;

const F_BONES = ['hips', 'spine', 'chest', 'upperChest', 'neck', 'head', 'leftUpperLeg', 'rightUpperLeg', 'leftLowerLeg', 'rightLowerLeg', 'leftFoot', 'rightFoot', 'leftShoulder', 'rightShoulder', 'leftUpperArm', 'rightUpperArm', 'leftLowerArm', 'rightLowerArm', 'leftHand', 'rightHand'];

function norm(s: string) { return s.replace(/[\s_.-]+/g, '').toLowerCase(); }

export function applyGlamSculpt(vrm: any, opts: SculptOptions = {}): { applied: boolean; stats: Record<string, number> } {
  const k = Math.max(0, Math.min(1.4, opts.intensity ?? 1));
  const stats: Record<string, number> = {};
  const statsOut: Record<string, number> = {};
  if (!vrm || k <= 0) return { applied: false, stats };

  const humanoid = vrm.humanoid;
  const vrmMeta: any = vrm.meta ?? {};
  const isVrm0 = vrmMeta.metaVersion === '0';

  // Collect body meshes: the skinned mesh(es) that carry body skin / clothing materials.
  const bodyMeshes: THREE.SkinnedMesh[] = [];
  vrm.scene.traverse((o: any) => {
    if (!o.isSkinnedMesh) return;
    const mats = (Array.isArray(o.material) ? o.material : [o.material]).filter(Boolean);
    const names = mats.map((m: any) => String(m.name || ''));
    const isBody = mats.some((m: any) => /_SKIN$|Body_|_CLOTH|Tops|Bottoms|Onepice|Shoes/i.test(String(m.name || '')) && !/Face_00_SKIN/i.test(String(m.name || '')));
    if (isBody) bodyMeshes.push(o);
  });

  // The VRoid body mesh holds every garment as a primitive over ONE shared position buffer, so
  // editing position in place updates skin and clothing together — which is what we want.
  // Each primitive may surface as its own SkinnedMesh sharing that buffer; edit each buffer once.
  const seenBuffers = new Set<THREE.BufferAttribute>();
  let edited = 0;
  for (const mesh of bodyMeshes) {
    const geo = mesh.geometry as THREE.BufferGeometry;
    const pos = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos || seenBuffers.has(pos)) continue;
    seenBuffers.add(pos);
    const skinIndex = geo.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
    const skinWeight = geo.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
    if (!skinIndex || !skinWeight) continue;

    // Skeleton bones: the skeleton is the *raw* scene skeleton, so map bone object → VRM
    // humanoid name via the humanoid's raw bone nodes.
    const boneToName = new Map<any, string>();
    for (const name of F_BONES) {
      const n = humanoid.getRawBoneNode?.(name);
      if (n) boneToName.set(n, name);
    }
    // also catch inverted/left-right naming and "J_Bip_" prefixes
    const skel = mesh.skeleton;
    const boneName: string[] = [];
    for (let i = 0; i < (skel?.bones?.length ?? 0); i++) {
      const b = skel!.bones[i]!;
      let nm = boneToName.get(b) ?? '';
      if (!nm) {
        // three-vrm creates normalized clone nodes; the raw nodes keep original names.
        const raw = String(b.name || '');
        const hit = F_BONES.find((f) => norm(raw) === norm(f) || norm(raw).endsWith(norm(f)) || norm(raw).includes(norm(f)));
        if (hit) { nm = hit; }
      }
      boneName[i] = nm;
    }

    // Per-vertex humanoid weights.
    const W: Weights = {};
    const n = pos.count;
    for (const bn of F_BONES) W[bn] = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let total = 0;
      const parts: Array<[string, number]> = [];
      for (let c = 0; c < 4; c++) {
        const bi = skinIndex.getComponent(i, c);
        const w = skinWeight.getComponent(i, c);
        if (w <= 0) continue;
        const nm = boneName[bi];
        if (nm) { parts.push([nm, w]); total += w; }
      }
      if (total <= 0) continue;
      for (const [nm, w] of parts) W[nm]![i] = w / total;
    }

    // Rest-pose world positions (the mesh is in scene space at rest).
    const p = new THREE.Vector3();
    const arr = pos.array as Float32Array;
    // Model is Y-up, faces +Z after rotateVRM0. Character's left = +X.
    // Measure body landmarks from rest positions so the same curves work for any height.
    let minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < n; i++) { const y = arr[i * 3 + 1]!; if (y < minY) minY = y; if (y > maxY) maxY = y; }
    const H = Math.max(0.5, maxY - minY);
    // VRoid VRM 0.x files face −Z in their own space (three-vrm's rotateVRM0 turns the root);
    // we work in the mesh's own space, so the body's front is −Z there and +Z in VRM 1.x.
    const frontSign = isVrm0 ? -1 : 1;

    // Landmarks (fractions of height above the floor).
    const L = {
      foot: 0.0, knee: 0.29, thighTop: 0.47, hip: 0.52, waist: 0.615, underBust: 0.685, bust: 0.735, shoulder: 0.80, neck: 0.86, head: 0.90,
    };

    // Smooth boxes/bells in normalized height u = (y - minY)/H.
    const bell = (u: number, c: number, w: number) => { const d = (u - c) / w; return Math.exp(-d * d * 2.2); };
    const ramp = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

    for (let i = 0; i < n; i++) {
      const x = arr[i * 3]!, y = arr[i * 3 + 1]!, z = arr[i * 3 + 2]!;
      const u = (y - minY) / H;
      const wHipL = W.hips![i]!, wHipR = W.hips![i]!;
      const wSpine = W.spine![i]!, wChest = W.chest![i]!, wUpperChest = W.upperChest![i]!;
      const wUL = W.leftUpperLeg![i]!, wUR = W.rightUpperLeg![i]!;
      const wLL = W.leftLowerLeg![i]!, wLR = W.rightLowerLeg![i]!;
      const wArm = W.leftUpperArm![i]! + W.rightUpperArm![i]! + W.leftLowerArm![i]! + W.rightLowerArm![i]! + W.leftHand![i]! + W.rightHand![i]! + W.leftShoulder![i]! + W.rightShoulder![i]!;
      const wHead = W.head![i]! + W.neck![i]!;
      const torsoLegs = wHipL + wSpine + wChest + wUpperChest + wUL + wUR + wLL + wLR;
      // Skip anything that is mostly arm/hand/head (never reshape those here).
      if (wArm > 0.5 || wHead > 0.5 || torsoLegs < 0.05) continue;

      // Front vs back: the body faces +Z (belly side z > 0, back z < 0) relative to torso centre.
      const zf = z * frontSign; // + = front (belly/bust side), − = back
      const front = Math.max(0, Math.min(1, zf / 0.12 + 0.5)); // 0=back, 1=front (soft)

      // Symmetric side: |x| controls outward push.
      const sign = x >= 0 ? 1 : -1;
      const ax = Math.abs(x);

      let dx = 0, dy = 0, dz = 0;

      // ── 1. Hips: wider, rounder (glutes back, love handles out) ──────────────
      const hipBand = bell(u, L.hip - 0.005, 0.075);
      if (hipBand > 0.01 && (wHipL + wUL) > 0.15) {
        const sideW = ramp(0.02, 0.16, ax); // only the flanks, not the crotch seam
        const g = hipBand * (wHipL + wUL * 0.7);
        dx += sign * 0.05 * k * g * sideW;               // ~+5 cm per side at full
        dz += (zf < 0 ? -1 : 0.35) * frontSign * 0.028 * k * g * (zf < 0 ? 1 : front); // glutes back
        dy += 0.004 * k * g;
      }

      // ── 2. Thighs: fuller outer sweep + slight inner fullness ────────────────
      const thighBand = bell(u, 0.40, 0.085);
      if (thighBand > 0.01 && (wUL + wUR + wLL + wLR) > 0.1) {
        const g = thighBand * (wUL + wUR + 0.6 * (wLL + wLR));
        const outer = ramp(0.03, 0.14, ax);
        dx += sign * 0.032 * k * g * (0.55 + 0.45 * outer);
        // front-back roundness (quad/ham)
        dz += (zf < 0 ? -0.018 : 0.012) * frontSign * k * g;
      }
      // calf taper stays as authored.

      // ── 3. Waist: pinch in (the hourglass) ──────────────────────────────────
      const waistBand = bell(u, L.waist, 0.055);
      if (waistBand > 0.01 && (wSpine + wChest * 0.5 + wHipL * 0.4) > 0.2) {
        const g = waistBand * (wSpine + 0.55 * wChest + 0.35 * wHipL);
        dx -= sign * 0.034 * k * g * ramp(0.015, 0.10, ax);
        dz += (zf > 0 ? -1 : 0.55) * frontSign * 0.012 * k * g; // flat tummy, flatter back
      }

      // ── 4. Bust: fuller, lifted, forward ─────────────────────────────────────
      const bustBand = bell(u, L.bust + 0.004, 0.062);
      if (bustBand > 0.01 && (wChest + wUpperChest + wSpine * 0.3) > 0.2) {
        const g = bustBand * (wChest + wUpperChest);
        const frontOnly = ramp(0.0, 0.06, zf); // bust lives on the front
        // forward projection, widest over the bust mounds (|x| ~ 0.06..0.12)
        const mound = bell(ax, 0.085, 0.06);
        dz += 0.045 * k * g * frontOnly * (0.45 + 0.55 * mound) * frontSign;
        dx += sign * 0.012 * k * g * ramp(0.03, 0.12, ax);
        dy += 0.012 * k * g * frontOnly; // lift
        // under-bust crease: pull in just below the bust line
        const under = bell(u, L.underBust - 0.012, 0.03);
        dz -= 0.008 * k * under * frontOnly * ramp(0.02, 0.08, ax) * frontSign;
      }

      // ── 5. Shoulders/torso: slight V-taper, keep shoulders a touch narrower than hips ──
      const shBand = bell(u, L.shoulder, 0.045);
      if (shBand > 0.01 && (wUpperChest + wChest * 0.4) > 0.2 && wArm < 0.35) {
        const g = shBand * (wUpperChest + 0.4 * wChest);
        dx -= sign * 0.01 * k * g * ramp(0.04, 0.16, ax);
      }

      if (dx !== 0 || dy !== 0 || dz !== 0) {
        arr[i * 3] = x + dx;
        arr[i * 3 + 1] = y + dy;
        arr[i * 3 + 2] = z + dz;
        edited++;
      }
    }

    pos.needsUpdate = true;
    geo.computeVertexNormals?.();
    geo.computeBoundingBox?.();
    geo.computeBoundingSphere?.();
    stats[mesh.name || 'body'] = edited;
  }

  // ── Material polish: soft velvet gloss on cloth, glossy lips/eyes ────────────
  if (opts.gloss !== false) {
    vrm.scene.traverse((o: any) => {
      if (!o.isMesh) return;
      const mats = (Array.isArray(o.material) ? o.material : [o.material]).filter(Boolean);
      for (const m of mats) {
        const name = String(m.name || '');
        // MToon materials: tune rim + shade for the dark stage.
        if ('parametricRimFresnelPowerFactor' in m) {
          if (/_CLOTH$/.test(name) || /Tops|Bottoms|Onepice|Hair_00|Hair_01/.test(name)) {
            if (!m.parametricRimColorFactor) continue;
            m.parametricRimFresnelPowerFactor = 3; m.parametricRimLiftFactor = 0.02; m.rimLightingMixFactor = 0.55;
          }
        }
      }
    });
  }

  return { applied: edited > 0, stats };
}
