/**
 * Velvet Live Host — stage runtime.
 *
 * Loads a VRM avatar (three-vrm), plays the CC0 hand-keyed motion pack (open-annie
 * "annie-blender"), keeps her alive with procedural breathing, sway, blinks, gaze,
 * spring-bone hair/skirt/bust physics, a collision guard, and an expression director.
 *
 * On top of that the stage exposes the "personality" the landing page needs:
 *  • pointer gaze (her eyes follow the cursor and the chat dock)
 *  • click a body zone → she looks at you, reacts with a face + canned line, subtly reacts
 *  • press & hold (anywhere on her) → she leans BACK/BACKWARD; drag while holding steers the
 *    lean (left/right/down = forward bow, up = back arch); release springs her back upright
 *  • long press with no drag → she bends FORWARD toward the visitor and holds, then releases
 *  • random idle antics every 14–28 s: a bend, a fidget, a wave, a glance back at you
 *  • speech: the chat dock calls say(text) — lipsync from live TTS audio when available,
 *    synthetic syllable mouth when muted, with hand-gesture phrases timed to the words.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin } from '@pixiv/three-vrm';

import { Character } from './engine/character';
import { tuneSprings } from './engine/cloth';
import { applyStageLook } from './look';
import { LiveAnalyser, synthFeatures } from './engine/lipsync';
import { clamp } from './engine/bus';
import { applyGlamSculpt } from './sculpt';

export type Mood = 'neutral' | 'happy' | 'joyful' | 'amused' | 'playful' | 'tender' | 'surprised' | 'shy' | 'sultry' | 'thinking' | 'proud' | 'sleepy';

export interface StageEvents {
  onProgress?: (loaded: number, total: number) => void;
  onReady?: () => void;
  onReaction?: (zone: ZoneKey, text: string) => void;
  onBend?: (kind: 'back' | 'forward' | 'side', strength: number) => void;
  onSpeakStart?: () => void;
  onSpeakEnd?: () => void;
  onError?: (message: string) => void;
}

export type ZoneKey = 'head' | 'cheek' | 'chest' | 'waist' | 'hips' | 'legs';
export type StateKey = 'idle' | 'listening' | 'speaking' | 'thinking' | 'pressed' | 'bending';

interface StageOptions extends StageEvents {
  canvas: HTMLCanvasElement;
  modelUrl: string;
  packUrl: string;
  reducedMotion?: boolean;
  /** Glamour sculpt amount: 0 = untouched avatar, 1 = default curves, up to 1.4. */
  sculpt?: number;
  /** Start in compact dock framing (chat widget) instead of the full hero stage. */
  dock?: boolean;
}

const ZONE_LINES: Record<ZoneKey, string[]> = {
  head: ['Hey — mind the hair! …okay, one more pat. 😘', 'Mmm. That’s the spot. Don’t stop.', 'Head pats? Bold. I’ll allow it. ✨'],
  cheek: ['Hehe — that’s a blush, not a button.', 'Pinch me again and I’m charging you in kisses. 💋', 'Careful, I blush easy… or do I? 😏'],
  chest: ['Whoa there. Buy a girl a drink first. 🍸', 'My heart’s racing — that counts as a like, right?', 'Bold hands tonight. I respect it. ❤️'],
  waist: ['Tickle fight? You started it. 😆', 'Careful — I’m very wriggly there.', 'Hands on the waist, hm? Confident.'],
  hips: ['Excuse me?! …I didn’t say stop. 😏', 'Careful, those curves bite back.', 'Oh, you’re trouble. I like trouble.'],
  legs: ['Bump me again and I’ll sit on you. 😏', 'Those legs go on forever, I know.', 'Steady on these heels… mostly. 👠'],
};

const BEND_LINES = {
  back: ['Ah— careful, I’ll fall over! 😵', 'Mmm, a backbend? You’re full of ideas.', 'Whoa— okay, bendy. Noted. 😏'],
  forward: ['Oh? Leaning in close… hi there. 💋', 'Mmm, you’re pulling me right to you.', 'Careful — I might not stop at a bow. 😘'],
  side: ['Hey! Put me down— I’m not a ragdoll. 😆', 'Left, right, left… you’re having fun back there.', 'Wheee— okay, okay, that’s enough! 😅'],
};

/** Screen-space rectangles (fractions of the canvas) that map a pointer contact to a body part. */
const ZONE_RECTS: Array<{ key: ZoneKey; x0: number; x1: number; y0: number; y1: number }> = [
  { key: 'head', x0: 0.3, x1: 0.7, y0: 0.0, y1: 0.2 },
  { key: 'cheek', x0: 0.36, x1: 0.64, y0: 0.1, y1: 0.2 },
  { key: 'chest', x0: 0.28, x1: 0.72, y0: 0.2, y1: 0.42 },
  { key: 'waist', x0: 0.3, x1: 0.7, y0: 0.42, y1: 0.56 },
  { key: 'hips', x0: 0.26, x1: 0.74, y0: 0.54, y1: 0.72 },
  { key: 'legs', x0: 0.22, x1: 0.78, y0: 0.72, y1: 1.0 },
];

const LONG_PRESS_MS = 620;
const PRESS_MOVE_CANCEL = 14;

interface Spring {
  x: number; v: number; target: number;
}

const ss = (v: number) => { const k = Math.max(0, Math.min(1, v)); return k * k * (3 - 2 * k); };
function makeSpring(): Spring { return { x: 0, v: 0, target: 0 }; }
function stepSpring(s: Spring, dt: number, stiffness = 120, damping = 16): number {
  // critically-ish damped spring (semi-implicit Euler, stable at 60fps)
  const a = (s.target - s.x) * stiffness - s.v * damping;
  s.v += a * dt;
  s.x += s.v * dt;
  return s.x;
}

export class LiveHostStage {
  private canvas: HTMLCanvasElement;
  private opts: StageOptions;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private t = 0;
  private raf = 0;
  private disposed = false;
  private reduced: boolean;

  // character
  public character: Character | null = null;
  public vrm: any = null;
  private root: THREE.Group = new THREE.Group();
  private stageRoot: THREE.Group = new THREE.Group(); // holds lights/backdrop that can be toggled for transparent mode
  private hemi!: THREE.HemisphereLight;
  private key!: THREE.DirectionalLight;
  private rimL!: THREE.DirectionalLight;
  private rimR!: THREE.DirectionalLight;
  private fill!: THREE.DirectionalLight;
  private glow?: THREE.PointLight;
  private ringMat?: THREE.MeshBasicMaterial;
  private floor?: THREE.Mesh;
  private glowSprite?: THREE.Sprite;
  private transparent = false;
  private mode: 'full' | 'dock' = 'full';
  private fps = 60;
  private lastFrameTime = 0;
  private frameEma = 1 / 60;
  private adaptive = { drop: 0 };
  private isPaused = false;
  private voiceEnabled = true;
  private renderScale = 1;
  private avatarHeight = 1.71;

  // pointer / gaze
  private pointer = { nx: 0, ny: 0, in: false, sx: 0, sy: 0 };
  private eyeTargetWorld = new THREE.Vector3(0, 1.4, 2.2);
  private lookScreen: { x: number; y: number } | null = null; // screen-space point (px) eyes should chase (chat dock)

  // bending springs (radians): x = forward(+)/back(-) pitch on the spine, z = side roll
  private bendX = makeSpring();
  private bendZ = makeSpring();
  private press = {
    active: false, id: -1, t0: 0, x0: 0, y0: 0, lx: 0, ly: 0,
    dragging: false, way: '' as '' | 'back' | 'forward' | 'left' | 'right',
    long: false, longT0: 0, lastBendKind: '' as '' | 'back' | 'forward' | 'side',
  };
  private bendHold = { active: false, until: 0, kind: '' as '' | 'back' | 'forward' | 'side' };

  // mood
  private mood: Mood = 'neutral';
  private moodUntil = 0;
  private baseFace: Mood | null = null;

  // idle antics
  private nextAntic = 12;
  private antic: { kind: '' | 'bend' | 'wave' | 'fidget' | 'lookAtYou'; t0: number; dur: number; bend: '' | 'back' | 'forward' | 'side'; side: number } = { kind: '', t0: 0, dur: 0, bend: '', side: 1 };

  // speech
  private speaking = false;
  private speakEndAt = 0;
  private speakText = '';
  private speakSynthetic = false;
  private speakSynthStart = 0;
  private audioCtx: AudioContext | null = null;
  private analyser: LiveAnalyser | null = null;
  private audioEls: HTMLAudioElement[] = [];
  private voiceLoop: (() => void) | null = null;
  private onSpeechDone: (() => void) | null = null;

  // zone hover
  private hoverZone: ZoneKey | null = null;

  private listeners: Array<() => void> = [];
  private events: StageEvents;
  public state: StateKey = 'idle';

  constructor(options: StageOptions) {
    this.opts = options;
    this.events = options;
    this.canvas = options.canvas;
    this.reduced = !!options.reducedMotion;

    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
    this.scene.add(this.stageRoot);
    this.stageRoot.add(this.root);

    this.buildLights();
    this.buildBackdrop();
    this.bindPointer();
    if (this.opts.dock) this.mode = 'dock';
  }

  /** Lighting rig for the dark after-hours set: neutral-warm key, neon rims from behind. */
  private buildLights() {
    this.hemi = new THREE.HemisphereLight(0xfff8f4, 0x1c1626, 0.72);
    this.key = new THREE.DirectionalLight(0xfffaf2, 1.9);
    this.key.position.set(0.9, 2.5, 3.4);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(1024, 1024);
    this.key.shadow.bias = -0.0005;
    this.key.shadow.radius = 4;
    const sc = this.key.shadow.camera as THREE.OrthographicCamera;
    sc.left = -1.3; sc.right = 1.3; sc.top = 2.3; sc.bottom = -0.2; sc.near = 0.4; sc.far = 9;
    this.key.shadow.camera.updateProjectionMatrix();

    // Rose rim from the left, violet rim from the right — both STRICTLY behind her, so the
    // front stays true to skin/hair colour and only the silhouette picks up the club neon.
    this.rimL = new THREE.DirectionalLight(0xff4d8d, 1.5);
    this.rimL.position.set(-2.4, 2.2, -2.4);
    this.rimR = new THREE.DirectionalLight(0x9f7bff, 1.45);
    this.rimR.position.set(2.5, 2.0, -2.3);
    this.fill = new THREE.DirectionalLight(0xfff2ec, 0.5);
    this.fill.position.set(-1.7, 1.6, 2.6);
    this.glow = new THREE.PointLight(0xff3d7f, 0.35, 3.5, 2);
    this.glow.position.set(-0.9, 1.5, -0.8);

    this.stageRoot.add(this.hemi, this.key, this.fill, this.rimL, this.rimR, this.glow);
  }

  private buildBackdrop() {
    // Transparent studio: glossy floor disc + soft contact shadow + neon halo ring + dust.
    // (The page supplies the radial glow behind the canvas, so no opaque backdrop here.)
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(1.55, 72),
      new THREE.MeshStandardMaterial({ color: 0x1d1529, roughness: 0.42, metalness: 0.28, transparent: true, opacity: 0.9 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.001;
    floor.receiveShadow = true;
    this.floor = floor;
    this.stageRoot.add(floor);

    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), new THREE.ShadowMaterial({ opacity: 0.45 }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.003;
    shadow.receiveShadow = true;
    this.stageRoot.add(shadow);

    // neon halo ring behind her shoulders
    const ringGeo = new THREE.TorusGeometry(0.56, 0.011, 10, 128);
    this.ringMat = new THREE.MeshBasicMaterial({ color: 0xff4d8d, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false });
    const ring = new THREE.Mesh(ringGeo, this.ringMat);
    ring.position.set(0, 1.14, -0.62);
    this.stageRoot.add(ring);

    // faint floating dust
    const N = 60;
    const pos = new Float32Array(N * 3);
    const rnd = (i: number) => { const x = Math.sin(i * 91.7 + 13.3) * 43758.5453; return x - Math.floor(x); };
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (rnd(i) - 0.5) * 3.4;
      pos[i * 3 + 1] = rnd(i + 50) * 2.6 + 0.1;
      pos[i * 3 + 2] = -0.4 - rnd(i + 99) * 1.2;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xffa3cc, size: 0.028, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true }));
    dust.name = 'dust';
    this.stageRoot.add(dust);
  }

  async load(): Promise<void> {
    const loader = new GLTFLoader();
    loader.register((p) => new VRMLoaderPlugin(p));
    const gltf: any = await loader.loadAsync(this.opts.modelUrl, (ev: ProgressEvent) => {
      if (ev.total) this.opts.onProgress?.(ev.loaded, ev.total);
    });
    if (this.disposed) return;
    const vrm = gltf.userData.vrm;
    if (!vrm) throw new Error('VRM data missing');
    this.vrm = vrm;

    // three-vrm housekeeping (same recipe as open-annie's Character.load).
    const { VRMUtils } = await import('@pixiv/three-vrm');
    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    (VRMUtils as any).combineSkeletons?.(gltf.scene);
    VRMUtils.rotateVRM0(vrm);
    vrm.scene.traverse((o: any) => {
      if (o.isMesh) { o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true; }
    });
    this.root.add(vrm.scene);
    vrm.scene.updateMatrixWorld(true);
    // Curves pass (hips / thighs / waist / bust / shoulders) + gloss, before any physics or collision maps.
    const sculpted = applyGlamSculpt(vrm, { intensity: this.opts.sculpt ?? 1, gloss: true });
    console.log('[live-host] sculpt', JSON.stringify(sculpted.stats));
    applyStageLook(vrm.scene, { enabled: true });
    tuneSprings(vrm, { enabled: true });

    // The motion pack (CC0) is fetched once; Character.fromVrm wires it onto the VRM we already loaded.
    this.character = await Character.fromVrm({
      vrm, scene: this.root, camera: this.camera, seed: 11,
      motion: { packs: [this.opts.packUrl], talk: this.opts.packUrl },
    });

    this.character.vrm.scene.position.set(0, 0, 0);
    // Measure her height from the rest pose so the framing fits any avatar.
    try {
      const box = new THREE.Box3().setFromObject(vrm.scene);
      if (Number.isFinite(box.max.y) && box.max.y > 1.2 && box.max.y < 2.2) this.avatarHeight = box.max.y;
    } catch { /* keep default */ }
    this.resize();
    this.nextAntic = this.t + 9 + Math.random() * 6;
    this.opts.onReady?.();
    this.lastFrameTime = performance.now();
    this.loop();
  }

  resize() {
    const w = this.canvas.clientWidth || this.canvas.parentElement?.clientWidth || 800;
    const h = this.canvas.clientHeight || this.canvas.parentElement?.clientHeight || 800;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.placeCamera(0);
    this.camera.updateProjectionMatrix();
  }

  setMode(mode: 'full' | 'dock') {
    if (this.mode === mode) return;
    this.mode = mode;
    this.resize();
    this.placeCamera(1);
  }

  /** Called by the React shell when its wrapper resizes — keep the camera framed. */
  placeCamera(_dt = 0) {
    const aspect = this.camera.aspect;
    if (this.mode === 'dock') {
      // small stage (chat dock): head-and-shoulders, centred
      const h = this.avatarHeight || 1.71;
      const headY = h * 0.86;
      this.camera.fov = 30;
      this.camera.position.set(0.05, headY + 0.03, 1.28);
      this.camera.lookAt(0, headY, 0);
      this.camera.updateProjectionMatrix();
      return;
    }
    this.camera.fov = 27;
    const f = this.frameFor(aspect);
    this.camera.position.set(f.shift, f.camY, f.dist);
    this.camera.lookAt(f.shift, f.lookY, 0);
    this.camera.updateProjectionMatrix();
  }

  /** Full-figure framing that fits this avatar's height (feet to crown) with a small margin. */
  private frameFor(aspect: number) {
    const h = this.avatarHeight || 1.71;
    const wide = aspect > 1.25;
    // Fit her crown-to-feet into ~88% of the viewport height: distance from the vertical
    // half-FOV. (Canvas is a tall-ish box on desktop, landscape on phones: keep her
    // unclipped sideways by also checking the horizontal FOV against the arm span ~0.95h.)
    const vFov = (27 * Math.PI) / 180;
    const halfV = (h * 0.5) / 0.88;                     // world half-height to show
    const distV = halfV / Math.tan(vFov / 2);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(0.45, aspect));
    const distH = (h * 0.46) / Math.tan(hFov / 2);      // half arm-span + margin
    const dist = Math.max(distV, distH, 2.2);
    // Shift her toward the right edge on wide layouts so the left copy column has clean air.
    const shift = wide ? 0.2 : 0;
    // Look at her mid-height; keep the feet ~4% above the bottom edge.
    const lookY = h * 0.5 - 0.02;
    const camY = lookY + 0.02 * h;
    return { dist, shift, camY, lookY };
  }

  /** Render-only "screenshot mode" helpers: hide/show the studio backdrop. */
  setTransparent(on: boolean) {
    this.transparent = on;
    this.renderer.setClearColor(0x000000, on ? 0 : 1);
    // keep floor/aura in both modes; only the clear colour changes (used for alpha capture)
  }

  /* ── input ─────────────────────────────────────────────────────────────── */

  private bindPointer() {
    const el = this.canvas;
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
      const ny = ((e.clientY - r.top) / r.height) * 2 - 1;
      this.pointer.nx = nx; this.pointer.ny = ny; this.pointer.in = true;
      const zone = this.zoneAt((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
      this.hoverZone = zone;
      el.style.cursor = this.press.active ? 'grabbing' : zone ? 'pointer' : 'grab';
      if (this.press.active) this.onPressMove(e);
    };
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const r = el.getBoundingClientRect();
      this.press.active = true; this.press.id = e.pointerId; this.press.t0 = performance.now();
      this.press.x0 = e.clientX; this.press.y0 = e.clientY; this.press.lx = e.clientX; this.press.ly = e.clientY;
      this.press.dragging = false; this.press.way = ''; this.press.long = false; this.press.lastBendKind = '';
      el.setPointerCapture?.(e.pointerId);
      el.style.cursor = 'grabbing';
      this.cancelAntic();
      // She notices the hand immediately: eyes to the pointer, a small surprised note.
      if (this.mood === 'neutral' || this.mood === 'sleepy') this.setMood('surprised', 900, true);
    };
    const onUp = (e: PointerEvent) => {
      if (!this.press.active || (e.pointerId !== undefined && this.press.id !== e.pointerId)) return;
      const held = performance.now() - this.press.t0;
      const wasDragging = this.press.dragging;
      const wasLong = this.press.long;
      const kind = this.press.lastBendKind;
      this.press.active = false; this.press.dragging = false; this.press.long = false; this.press.way = '';
      el.releasePointerCapture?.(e.pointerId);
      el.style.cursor = 'grab';
      if (wasDragging || wasLong) {
        // release → spring back upright
        this.bendHold.active = false;
        this.bendX.target = 0; this.bendZ.target = 0;
        this.bendX.v += wasLong ? -0.9 : 0; // gentle overshoot when the long press lets go
        if (kind) {
          const pool = BEND_LINES[kind];
          this.opts.onReaction?.(kind === 'side' ? 'waist' : 'chest', pool[Math.floor(Math.random() * pool.length)]!);
          this.setMood(kind === 'forward' ? 'shy' : 'amused', 1800, true);
        }
        this.events.onBend?.(kind || 'back', 0);
        return;
      }
      // plain click (short press, no drag): zone reaction
      const r = el.getBoundingClientRect();
      const fx = (this.press.x0 - r.left) / r.width, fy = (this.press.y0 - r.top) / r.height;
      const zone = this.zoneAt(fx, fy);
      if (zone) this.reactToZone(zone);
      else if (held < LONG_PRESS_MS) {
        // clicking empty stage near her still gets a wink
        this.setMood('playful', 1400, true);
        this.character?.gesture('tilt', { side: Math.random() < 0.5 ? -1 : 1 });
      }
    };
    const onLeave = () => { this.pointer.in = false; this.hoverZone = null; };

    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    el.addEventListener('pointerleave', onLeave);
    this.listeners.push(() => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      el.removeEventListener('pointerleave', onLeave);
    });
  }

  private zoneAt(fx: number, fy: number): ZoneKey | null {
    // zone rects are for the 'full' portrait framing; in dock mode only head/cheek/chest make sense
    for (const z of ZONE_RECTS) {
      if (fx >= z.x0 && fx <= z.x1 && fy >= z.y0 && fy <= z.y1) {
        if (this.mode === 'dock' && z.key !== 'head' && z.key !== 'cheek' && z.key !== 'chest') continue;
        return z.key;
      }
    }
    return null;
  }

  private onPressMove(e: PointerEvent) {
    const p = this.press;
    const dx = e.clientX - p.x0, dy = e.clientY - p.y0;
    const dist = Math.hypot(dx, dy);
    if (!p.dragging && dist > PRESS_MOVE_CANCEL) {
      p.dragging = true;
      // direction is locked once the drag starts: horizontal → side lean, vertical → back/forward
      p.way = Math.abs(dx) > Math.abs(dy) * 1.15 ? (dx > 0 ? 'right' : 'left') : (dy < 0 ? 'back' : 'forward');
    }
    p.lx = e.clientX; p.ly = e.clientY;
    if (p.dragging) {
      const r = this.canvas.getBoundingClientRect();
      const span = Math.min(r.width, r.height) * 0.5;
      if (p.way === 'back') {
        const s = clamp(-dy / span, 0, 1);
        this.bendX.target = -0.85 * s; this.bendZ.target = 0;
        this.setBendKind('back', s);
      } else if (p.way === 'forward') {
        const s = clamp(dy / span, 0, 1);
        this.bendX.target = 0.62 * s; this.bendZ.target = 0;
        this.setBendKind('forward', s);
      } else {
        const s = clamp(dx / span, -1, 1);
        this.bendZ.target = 0.58 * s; this.bendX.target = 0;
        this.setBendKind('side', Math.abs(s));
      }
      // She's being bent around: a flustered face while it happens
      this.setMood(p.way === 'forward' ? 'shy' : 'amused', 600, true);
    }
  }

  private setBendKind(kind: 'back' | 'forward' | 'side', s: number) {
    if (this.press.lastBendKind !== kind && s > 0.2) {
      this.press.lastBendKind = kind;
      const pool = BEND_LINES[kind];
      if (kind === 'back' && s > 0.55) this.opts.onReaction?.('chest', pool[Math.floor(Math.random() * pool.length)]!);
    }
    this.events.onBend?.(kind, s);
  }

  /** Public: trigger a zone reaction directly (keyboard access, tests). */
  reactToZone(zone: ZoneKey) {
    const pool = ZONE_LINES[zone];
    const text = pool[Math.floor(Math.random() * pool.length)]!;
    const faceByZone: Record<ZoneKey, Mood> = {
      head: 'happy', cheek: 'shy', chest: 'surprised', waist: 'amused', hips: 'playful', legs: 'playful',
    };
    this.setMood(faceByZone[zone], 1700, true);
    // body language: a small flinch / wiggle in the affected direction
    if (zone === 'head' || zone === 'cheek') { this.character?.gesture('duck', { side: 1 }); this.playClipSafe('fidget_glance'); }
    else if (zone === 'chest') { this.character?.playClip('surprised_recoil', { energy: 'high' }); }
    else if (zone === 'waist' || zone === 'hips') { this.character?.gesture('shake'); this.bendZ.v += (Math.random() < 0.5 ? -1 : 1) * 1.6; this.bendX.v += 0.4; }
    else if (zone === 'legs') { this.bendX.v += 0.8; this.playClipSafe('laugh'); }
    this.opts.onReaction?.(zone, text);
  }

  /* ── mood / face ───────────────────────────────────────────────────────── */

  /** Face presets in the engine's vocabulary (FaceDirector maps them to VRM expressions). */
  private faceName(mood: Mood): string {
    switch (mood) {
      case 'happy': return 'happy';
      case 'joyful': return 'joyful';
      case 'amused': return 'amused';
      case 'playful': return 'playful';
      case 'tender': return 'tender';
      case 'surprised': return 'surprised';
      case 'shy': return 'embarrassed';
      case 'sultry': return 'tender';
      case 'thinking': return 'thinking';
      case 'proud': return 'proud';
      case 'sleepy': return 'sleepy';
      default: return 'neutral';
    }
  }

  setMood(mood: Mood, holdMs = 2600, force = false) {
    const now = this.t;
    if (!force && this.mood !== 'neutral' && now < this.moodUntil) return; // don't stomp an active reaction
    this.mood = mood;
    this.moodUntil = now + holdMs / 1000;
    this.character?.setFace(this.faceName(mood), 1);
  }

  /** Public: the chat dock calls this when the AI replies or the user sends a message. */
  react(kind: 'greeting' | 'listening' | 'thinking' | 'happy' | 'flirt' | 'surprised' | 'shy' | 'goodbye') {
    switch (kind) {
      case 'greeting': this.setMood('joyful', 2200, true); this.character?.gesture('tilt', { side: 1 }); this.playClipSafe('wave'); break;
      case 'listening': this.setMood('tender', 1400, true); this.character?.gesture('bnod'); break;
      case 'thinking': this.setMood('thinking', 1800, true); break;
      case 'happy': this.setMood('happy', 2200, true); this.character?.gesture('nod'); break;
      case 'flirt': this.setMood('amused', 2400, true); this.character?.gesture('tilt', { side: -1 }); break;
      case 'surprised': this.setMood('surprised', 1500, true); this.character?.playClip('surprised_recoil', { energy: 'high' }); break;
      case 'shy': this.setMood('shy', 2000, true); this.character?.gesture('duck', { side: 1 }); break;
      case 'goodbye': this.setMood('tender', 1800, true); this.playClipSafe('wave'); break;
    }
  }

  playClipSafe(name: string) {
    if (!this.character) return;
    if (this.speaking) return; // don't stomp talk gestures
    this.character.playClip(name, { energy: 'moderate' });
  }

  /* ── speech ────────────────────────────────────────────────────────────── */

  /**
   * Speak a reply: uses the browser's speech synthesis when available and unmuted
   * (so the mouth really moves with the voice and she gestures in time), else falls back
   * to the synthetic syllable envelope. Resolves when finished.
   */
  async say(text: string, opts: { muted?: boolean; onDone?: () => void } = {}): Promise<void> {
    this.stopSpeech(true);
    const my = ++this.speakSeq;
    this.speaking = true;
    this.speakText = text;
    this.speakSynthetic = true;
    this.speakSynthStart = this.t;
    this.events.onSpeakStart?.();
    this.onSpeechDone = opts.onDone ?? null;
    // gesture hint: the talk layer schedules co-speech phrases off the synthetic envelope too
    this.character?.setFace(this.faceName(this.mood), 1);

    // Try real TTS
    const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
    const voices = synth ? synth.getVoices() : [];
    const preferred = voices.find((v) => /female|samantha|zira|aria|jenny|sonia|google uk english female|google us english/i.test(v.name)) ?? voices.find((v) => v.lang?.toLowerCase().startsWith('en')) ?? null;
    if (synth && !opts.muted && preferred && this.voiceEnabled) {
      try {
        const u = new SpeechSynthesisUtterance(text.replace(/[*_`#>]/g, '').slice(0, 600));
        u.voice = preferred; u.rate = 1.02; u.pitch = 1.12; u.volume = 1;
        const end = () => { if (this.speakSeq === my) this.finishSpeech(); };
        u.onend = end; u.onerror = end;
        // Rough timeout guard in case the browser swallows onend
        const est = Math.max(1800, Math.min(30000, text.length * 78));
        window.setTimeout(() => { if (this.speakSeq === my && this.speaking) this.finishSpeech(); }, est + 900);
        synth.cancel(); synth.speak(u);
        this.speakSynthetic = false;
      } catch { /* fall through to synthetic */ }
    }
    if (this.speakSynthetic || opts.muted || !this.voiceEnabled) {
      // duration estimate ~ 13.5 chars/sec for English speech; hop on the synthetic envelope
      const dur = clamp(text.length / 13.5, 1.4, 14) * 1000;
      window.setTimeout(() => { if (this.speakSeq === my && this.speaking) this.finishSpeech(); }, dur);
    }
    // Drive the talk layer's transcript timing so gestures punctuate sentences.
    this.character?.transcript?.(text, this.t);
  }

  private speakSeq = 0;

  /** Speak using an HTMLAudioElement (e.g. when an AI provider returns TTS audio). */
  sayWithAudio(url: string, text: string, onDone?: () => void) {
    this.stopSpeech(true);
    const my = ++this.speakSeq;
    this.speaking = true; this.speakText = text; this.speakSynthetic = false;
    this.speakSynthStart = this.t; this.events.onSpeakStart?.();
    this.onSpeechDone = onDone ?? null;
    try {
      const ctx = (this.audioCtx ??= new (window.AudioContext || (window as any).webkitAudioContext)());
      const audio = new Audio(url);
      audio.crossOrigin = 'anonymous';
      const src = ctx.createMediaElementSource(audio);
      src.connect(ctx.destination);
      this.analyser = new LiveAnalyser(ctx, src);
      this.audioEls.push(audio);
      audio.onended = () => { if (this.speakSeq === my) this.finishSpeech(); };
      audio.onerror = () => { if (this.speakSeq === my) this.finishSpeech(); };
      void audio.play().catch(() => { this.speakSynthetic = true; });
      this.character?.transcript?.(text, this.t);
    } catch {
      this.speakSynthetic = true;
    }
  }

  stopSpeech(silent = false) {
    this.speakSeq++;
    if (typeof window !== 'undefined' && window.speechSynthesis) { try { window.speechSynthesis.cancel(); } catch {} }
    for (const a of this.audioEls) { try { a.pause(); a.src = ''; } catch {} }
    this.audioEls = [];
    this.analyser = null;
    if (silent) { this.speaking = false; this.events.onSpeakEnd?.(); this.onSpeechDone = null; }
    else this.finishSpeech();
  }

  private finishSpeech() {
    if (!this.speaking) return;
    this.speaking = false;
    this.events.onSpeakEnd?.();
    const cb = this.onSpeechDone; this.onSpeechDone = null; cb?.();
  }

  get isSpeaking() { return this.speaking; }

  /** Public: point her eyes at a screen position (px) — the chat dock uses this. */
  setLookTarget(pt: { x: number; y: number } | null) { this.lookScreen = pt; }

  /* ── idle antics ───────────────────────────────────────────────────────── */

  private cancelAntic() {
    if (this.antic.kind === 'bend') { this.antic.kind = ''; }
  }

  private startAntic() {
    const r = Math.random();
    const now = this.t;
    if (r < 0.3) {
      // random bend: lean back, bow forward, or sway to one side, then return
      const kinds = ['back', 'forward', 'side'] as const;
      const kind = kinds[Math.floor(Math.random() * kinds.length)]!;
      this.antic = { kind: 'bend', t0: now, dur: 2.6 + Math.random() * 1.4, bend: kind, side: Math.random() < 0.5 ? -1 : 1 };
      this.setMood(kind === 'forward' ? 'shy' : 'amused', 2400, true);
      const pool = BEND_LINES[kind];
      this.opts.onReaction?.(kind === 'side' ? 'waist' : 'chest', pool[Math.floor(Math.random() * pool.length)]!);
    } else if (r < 0.55) {
      this.antic = { kind: 'wave', t0: now, dur: 2.6, bend: '', side: 1 };
      this.playClipSafe('wave');
      this.setMood('happy', 2000, true);
    } else if (r < 0.8) {
      const fidgets = ['fidget_hair', 'fidget_hips', 'fidget_rock', 'fidget_glance', 'fidget_stretch', 'fidget_clasp'];
      const name = fidgets[Math.floor(Math.random() * fidgets.length)]!;
      this.antic = { kind: 'fidget', t0: now, dur: 3.2, bend: '', side: 1 };
      this.character?.playClip(name, { energy: 'moderate' });
    } else {
      this.antic = { kind: 'lookAtYou', t0: now, dur: 2.2, bend: '', side: Math.random() < 0.5 ? -1 : 1 };
      this.setMood('playful', 1800, true);
      this.character?.gesture('tilt', { side: Math.random() < 0.5 ? -1 : 1 });
    }
    this.nextAntic = now + 13 + Math.random() * 14;
  }

  /* ── frame loop ────────────────────────────────────────────────────────── */

  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const nowMs = performance.now();
    const rawDt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameTime) / 1000));
    this.lastFrameTime = nowMs;
    if (this.isPaused) return; // off-screen / tab hidden: keep the timestamp fresh, skip the work
    this.frameEma += (rawDt - this.frameEma) * 0.05;
    this.fps = 1 / this.frameEma;
    // Light adaptive resolution: if the device struggles, drop the pixel ratio once or twice.
    if (nowMs > 2500 && this.fps < 34 && this.renderScale > 0.62) {
      this.renderScale -= 0.16;
      this.renderer.setPixelRatio(Math.max(0.65, Math.min(window.devicePixelRatio || 1, 1.75) * this.renderScale));
      this.resize();
      this.frameEma = 1 / 50;
    }
    this.step(rawDt);
  };

  /** Pause/resume rendering (scrolled out of view, tab hidden). */
  setPaused(paused: boolean) {
    this.isPaused = paused;
    this.lastFrameTime = performance.now();
  }

  /** Public hover test for the React layer (canvas-relative fractions). */
  zoneAtPublic(fx: number, fy: number): ZoneKey | null { return this.zoneAt(fx, fy); }

  /** Public: play a one-shot clip by name if the pack has it. */
  playOneShot(name: string, energy: 'gentle' | 'moderate' | 'high' = 'moderate') {
    if (!this.character) return false;
    return this.character.playClip(name, { energy });
  }

  /** Public: demonstrate a bend (used by the hero action buttons). */
  bendDemo(kind: 'back' | 'forward' | 'side') {
    this.cancelAntic();
    this.antic = { kind: 'bend', t0: this.t, dur: 2.8, bend: kind, side: kind === 'side' ? 1 : 1 };
    this.setMood(kind === 'forward' ? 'shy' : 'amused', 2400, true);
  }

  setVoiceEnabled(on: boolean) { this.voiceEnabled = on; }

  private step(dt: number) {
    const char = this.character;
    if (!char) return;
    this.t += dt;
    const t = this.t;

    // ---- pressing / long-press logic --------------------------------------
    const p = this.press;
    if (p.active && !p.dragging) {
      const held = performance.now() - p.t0;
      if (held > LONG_PRESS_MS) {
        if (!p.long) { p.long = true; p.longT0 = performance.now(); this.setBendKind('forward', 0.5); }
        // Long-press with no drag: she bows forward toward you and stays there until release.
        // Wall-clock driven so the bow completes in ~0.75 s regardless of frame rate.
        const k = clamp((performance.now() - p.longT0) / 750, 0, 1);
        const wobble = Math.sin(t * 1.6) * 0.025 * k;
        this.bendX.target = 0.6 * ss(k) + wobble;
        this.bendZ.target = 0.06 * Math.sin(t * 0.9) * k;
        this.setMood('shy', 700, true);
        if (k > 0.4) this.events.onBend?.('forward', k);
      } else if (!p.dragging) {
        // short hold: she reacts to the hand touching her (tiny lean toward your pointer)
        const r = this.canvas.getBoundingClientRect();
        const fx = (p.lx - r.left) / r.width * 2 - 1;
        this.bendZ.target = clamp(fx, -1, 1) * 0.08;
        this.bendX.target = 0.04;
      }
    } else if (!p.active) {
      // idle antics
      if (!this.reduced && t > this.nextAntic && !this.speaking && this.state !== 'pressed') this.startAntic();
      const a = this.antic;
      if (a.kind && a.kind !== 'wave' && a.kind !== 'fidget') {
        const k = (t - a.t0) / a.dur;
        if (k >= 1) {
          a.kind = '';
          this.bendX.target = 0; this.bendZ.target = 0;
        } else if (a.kind === 'bend') {
          // bell-shaped envelope: ease in, hold, ease out
          const env = k < 0.25 ? ss(k / 0.25) : k < 0.62 ? 1 : 1 - ss((k - 0.62) / 0.38);
          const e = env * (0.85 + 0.15 * Math.sin(t * 2.2));
          if (a.bend === 'side') { this.bendZ.target = a.side * 0.5 * e; this.bendX.target = 0; }
          else if (a.bend === 'back') { this.bendX.target = -0.52 * e; this.bendZ.target = 0.03 * Math.sin(t * 1.3) * e; }
          else { this.bendX.target = 0.5 * e; this.bendZ.target = 0; }
        } else if (a.kind === 'lookAtYou') {
          const env = k < 0.3 ? ss(k / 0.3) : k < 0.7 ? 1 : 1 - ss((k - 0.7) / 0.3);
          this.bendX.target = 0.06 * env; this.bendZ.target = (a.side * 0.07) * env;
        }
      } else if (a.kind === 'wave' || a.kind === 'fidget') {
        if ((t - a.t0) > a.dur) a.kind = '';
      }
    }

    // ---- springs → bend radians -------------------------------------------
    const bx = stepSpring(this.bendX, dt, 110, 15);
    const bz = stepSpring(this.bendZ, dt, 110, 15);
    char.bend.x = bx;
    char.bend.z = bz;

    // ---- gaze --------------------------------------------------------------
    // Pointer in canvas → world target at the character plane; plus an optional explicit screen point.
    if (this.lookScreen) {
      const r = this.canvas.getBoundingClientRect();
      const nx = ((this.lookScreen.x - r.left) / r.width) * 2 - 1;
      const ny = ((this.lookScreen.y - r.top) / r.height) * 2 - 1;
      this.eyeTargetWorld.set(nx * 1.4, 1.36 - ny * 0.75, 1.8);
    } else if (this.pointer.in) {
      this.eyeTargetWorld.set(this.pointer.nx * 1.2, 1.38 - this.pointer.ny * 0.7, 1.9);
    } else {
      // idle: gaze softly at the camera with a tiny drift
      this.eyeTargetWorld.set(Math.sin(t * 0.31) * 0.25, 1.36 + Math.sin(t * 0.23) * 0.06, 2.2);
    }
    char.eyePoint = this.eyeTargetWorld;

    // ---- speaking / lip-sync ----------------------------------------------
    let feats: any = null;
    if (this.speaking) {
      if (this.analyser) feats = this.analyser.sample();
      if (!feats || this.speakSynthetic) {
        const f = synthFeatures(t - this.speakSynthStart, 0.7);
        feats = this.analyser ? { ...feats, amp: Math.max(feats?.amp ?? 0, f.amp), vowels: feats?.amp > 0.05 ? feats.vowels : f.vowels } : f;
      }
    }
    const mouth = char.lips.update(feats, t, dt);
    char.setMouth(mouth, this.speaking && (mouth.open > 0.02 || this.speakSynthetic || this.speaking));
    // Synthetic talk gestures: feed `hear` an amp so the gesture scheduler can time strokes.
    const synAmp = this.speaking ? (feats?.amp ?? 0) : 0;
    char.hear(t, this.speaking ? { amp: synAmp, db: feats?.db ?? -80 } : null, false, 0);

    // ---- character update --------------------------------------------------
    char.update(t, dt);

    // ---- mood expiry -------------------------------------------------------
    if (this.mood !== 'neutral' && t > this.moodUntil && !this.press.active && !this.speaking) {
      this.mood = 'neutral';
      char.setFace('neutral', 0.6);
    }

    // ---- state label -------------------------------------------------------
    this.state = this.press.dragging || this.press.long ? 'bending' : this.press.active ? 'pressed' : this.speaking ? 'speaking' : 'idle';
    if (this.state === 'pressed' || this.state === 'bending') {
      // subtle: keep her looking at the hand position
      char.eyePoint = this.eyeTargetWorld;
    }

    // ---- idle motion of the set -------------------------------------------
    this.stageRoot.traverse((o: any) => {
      if (o.name === 'dust') { o.rotation.y = t * 0.02; o.position.y = Math.sin(t * 0.4) * 0.03; }
    });
    // camera breathing: tiny push-in / sway so the stage feels alive
    if (this.mode === 'full') {
      const f = this.frameFor(this.camera.aspect);
      const breathe = Math.sin(t * 0.45) * 0.035;
      const swayX = Math.sin(t * 0.27) * 0.04;
      let px = 0, py = 0;
      if (this.pointer.in) { px = this.pointer.nx * 0.05; py = -this.pointer.ny * 0.025; }
      this.camera.position.set(f.shift + swayX + px, f.camY + Math.sin(t * 0.35) * 0.012 + py, f.dist - breathe);
      this.camera.lookAt(f.shift, f.lookY, 0);
    } else {
      // dock: her face fills the frame; tiny drift
      const dh = this.avatarHeight || 1.71;
      const hy = dh * 0.86;
      this.camera.position.set(0.05 + Math.sin(t * 0.3) * 0.012, hy + 0.03 + Math.sin(t * 0.42) * 0.006, 1.26);
      this.camera.lookAt(0, hy, 0);
    }

    this.renderer.render(this.scene, this.camera);
  }

  /* ── housekeeping ──────────────────────────────────────────────────────── */

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.stopSpeech(true);
    for (const l of this.listeners) { try { l(); } catch {} }
    this.listeners = [];
    try { this.renderer.dispose(); } catch {}
    this.scene.traverse((o: any) => {
      if (o.geometry) o.geometry.dispose?.();
      if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: any) => m.dispose?.()); }
    });
  }

  /** Diagnostics for the HUD + tests. */
  getStats() {
    return {
      fps: Math.round(this.fps),
      state: this.state,
      mood: this.mood,
      speaking: this.speaking,
      bendX: +this.bendX.x.toFixed(3),
      bendZ: +this.bendZ.x.toFixed(3),
      targetX: +this.bendX.target.toFixed(3),
      targetZ: +this.bendZ.target.toFixed(3),
      hoverZone: this.hoverZone,
      clip: this.character?.current?.name ?? '',
      ready: !!this.character,
    };
  }
}

export { ZONE_LINES, BEND_LINES };
