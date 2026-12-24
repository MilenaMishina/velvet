/**
 * Velvet stage look — MToon tuning for the dark after-hours set.
 *
 * VRoid exports ship "fully lit, white shade" materials (shadingShift ≈ 1, shadeColor
 * #ffffff) made for a bright neutral room; on a dark stage with a strong key they
 * blow out into a flat pale silhouette (white hair + white gown + pale skin merge).
 *
 * This pass gives each material family a real light/shade split with a tinted shade
 * colour chosen to separate it from its neighbours:
 *   • face   — very soft terminator (no hard line across the cheeks)
 *   • skin   — warm peach shade
 *   • cloth  — cool lavender shade, crisp terminator (reads as fabric, not skin)
 *   • hair   — dusty violet shade + stronger rim, so white hair picks up the neon rims
 *   • eyes/brows/lashes/mouth — left as authored
 */
import * as THREE from 'three';

interface FamilyLook {
  toony: number;
  shift: number;
  shade: number;
  /** Base-colour tint multiplied over the texture (rgb, 0..1) — keeps white-on-white readable. */
  tint?: [number, number, number];
  rim?: [number, number];
  outline?: number;
}

const LOOKS: Record<string, FamilyLook> = {
  // Very soft face terminator; a hint of warmth so she doesn't go grey under the neon.
  face: { toony: 0.45, shift: -0.34, shade: 0xf2c2b4, tint: [1.0, 0.99, 0.97] },
  skin: { toony: 0.95, shift: -0.18, shade: 0xdfa091, rim: [0xffe8ee, 0.22], tint: [1.0, 0.97, 0.95] },
  // The gown: dusty rose so it reads as fabric against pale skin and silver hair.
  cloth: { toony: 1.0, shift: -0.24, shade: 0x9a4f86, rim: [0xffc4e6, 0.5], outline: 0.0016, tint: [0.9, 0.68, 0.82] },
  // Silver hair: cool lilac tint + strong rose rim so locks separate from the background.
  hair: { toony: 1.0, shift: -0.26, shade: 0x8f7bb8, rim: [0xff7fbd, 0.7], tint: [0.82, 0.78, 0.95] },
};

function familyOf(name: string): keyof typeof LOOKS | null {
  if (/_FACE$|_EYE$|_EYE[0-9]*$/.test(name)) return null; // eyes, lashes, brows, mouth as authored
  if (/Face_00_SKIN/.test(name)) return 'face';
  if (/_SKIN$/.test(name)) return 'skin';
  if (/_CLOTH$/.test(name)) return 'cloth';
  if (/_HAIR_|_HAIR$|HairBack/.test(name)) return 'hair';
  return null;
}

export function applyStageLook(root: THREE.Object3D, { enabled = true } = {}) {
  if (!enabled) return;
  root.traverse((o: any) => {
    if (!o.isMesh) return;
    for (const m of ([] as any[]).concat(o.material)) {
      if (!m || m.name == null) continue;
      const clean = String(m.name).replace(/ \(Outline\)$/, '');
      const fam = familyOf(clean);
      const look = fam ? LOOKS[fam] : null;
      if (!look || !('shadingShiftFactor' in m)) continue;
      m.shadingToonyFactor = look.toony;
      m.shadingShiftFactor = look.shift;
      if (m.shadeColorFactor) m.shadeColorFactor.setHex(look.shade).convertSRGBToLinear();
      if (look.tint && m.color) {
        const base = m.userData.__velvetBaseColor ?? (m.userData.__velvetBaseColor = m.color.clone());
        m.color.setRGB(base.r * look.tint[0], base.g * look.tint[1], base.b * look.tint[2], THREE.LinearSRGBColorSpace);
      }
      if (look.rim && m.parametricRimColorFactor) {
        m.parametricRimColorFactor.setHex(look.rim[0]).convertSRGBToLinear().multiplyScalar(look.rim[1]);
        m.parametricRimFresnelPowerFactor = 3.2;
        m.parametricRimLiftFactor = 0.03;
        m.rimLightingMixFactor = 0.62;
      }
      if (look.outline && m.outlineWidthMode !== 'none') m.outlineWidthFactor = look.outline;
      m.needsUpdate = true;
    }
  });
}
