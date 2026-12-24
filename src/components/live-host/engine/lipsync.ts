// @ts-nocheck — vendored from open-annie (Apache-2.0), lightly adapted for Velvet. See OPEN-ANNIE-LICENSE.txt.
import { clamp } from "./bus";

// Audio-driven mouth features. Derived from open-annie's lipsync.js (Apache-2.0), trimmed
// to the always-on energy provider: loudness sets the mouth aperture and a coarse
// formant-band guess picks the vowel. The stage feeds it from any audio source (speech
// synthesis playback, or a synthetic talk envelope when audio is muted) through the same
// {amp, db, vowels} feature frame that mouth.js turns into avatar mouth weights.

export const VOWELS = ["aa", "ih", "ou", "ee", "oh"];
export const VISEMES = ["aa", "E", "ih", "oh", "ou", "PP", "SS", "TH", "DD", "FF", "kk", "nn", "RR", "CH", "sil"];
export const MOUTH_LEAD = 0.04;
const BANDS = [[250, 700], [700, 1200], [1200, 2200], [2200, 3600], [3600, 8000]];

function bands(mag, binHz) {
  const e = BANDS.map(([lo, hi]) => {
    let s = 0;
    for (let i = Math.ceil(lo / binHz); i <= Math.min(mag.length - 1, Math.floor(hi / binHz)); i++) s += mag[i] * mag[i];
    return s;
  });
  const tot = e.reduce((a, b) => a + b, 0) || 1;
  return e.map((v) => v / tot);
}

// Band ratios → vowel scores. Crude on purpose; it only has to beat a flapping jaw.
function vowelScores(r) {
  const [b1, b2, b3, b4, b5] = r;
  const s = {
    aa: 2.2 * b2 + 0.6 * b3 - 0.4 * b1,
    oh: 1.3 * b1 + 0.9 * b2 - 1.0 * b4,
    ou: 1.9 * b1 - 0.7 * b2 - 0.5 * b3,
    ee: 2.2 * b4 + 0.4 * b3 - 0.8 * b2,
    ih: 1.4 * b3 + 0.6 * b4 + 0.3 * b5 - 0.3 * b1,
  };
  const m = Math.max(...Object.values(s));
  let z = 0;
  for (const k in s) z += s[k] = Math.exp((s[k] - m) * 9);
  for (const k in s) s[k] /= z;
  return s;
}

const aperture = (db) => clamp((db + 40) / 20);

export function featuresFrom(timeDomain, mag, binHz) {
  let sq = 0;
  for (let i = 0; i < timeDomain.length; i++) sq += timeDomain[i] * timeDomain[i];
  const db = 10 * Math.log10(sq / timeDomain.length + 1e-12);
  return { amp: aperture(db), db, vowels: vowelScores(bands(mag, binHz)) };
}

// Realtime: tap any Web Audio node with an AnalyserNode and sample its feature frame.
export class LiveAnalyser {
  constructor(ctx, source) {
    this.node = ctx.createAnalyser();
    this.node.fftSize = 1024;
    this.node.smoothingTimeConstant = 0;
    source.connect(this.node);
    // Keep the analyser alive without adding audible gain.
    const sink = ctx.createGain();
    sink.gain.value = 0;
    this.node.connect(sink);
    sink.connect(ctx.destination);
    this.td = new Float32Array(this.node.fftSize);
    this.fd = new Float32Array(this.node.frequencyBinCount);
    this.binHz = ctx.sampleRate / this.node.fftSize;
  }
  sample() {
    this.node.getFloatTimeDomainData(this.td);
    this.node.getFloatFrequencyData(this.fd);
    const mag = new Array(this.fd.length);
    for (let i = 0; i < this.fd.length; i++) mag[i] = Math.pow(10, this.fd[i] / 20);
    return featuresFrom(this.td, mag, this.binHz);
  }
}

// Synthetic speech envelope for muted autoplay / no-audio fallback: a syllable-rate
// carrier (3.2–5.2 Hz, drifting) with breath pauses and randomised vowel emphasis, so
// the mouth still moves like she is talking. Deterministic per call sequence.
export function synthFeatures(t, seed = 0) {
  const syl = 4.2 + 0.8 * Math.sin(t * 0.37 + seed);
  const phase = t * syl * Math.PI * 2;
  const syllable = Math.pow(0.5 + 0.5 * Math.sin(phase), 2.2);
  // breath groups: ~1.8–3.4 s talking, 0.35–0.7 s rest
  const group = t * 0.42 + seed * 1.7;
  const gi = Math.floor(group);
  const gf = group - gi;
  const h = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const talkLen = 0.62 + 0.2 * h(gi + seed);
  const talking = gf < talkLen ? 1 : 0;
  const amp = talking ? clamp(syllable * (0.55 + 0.45 * h(Math.floor(phase / Math.PI) + gi * 7))) : 0;
  const db = amp > 0.01 ? 20 * Math.log10(amp) - 18 : -80;
  const v = ["aa", "ih", "ou", "ee", "oh"];
  const si = Math.floor(phase / Math.PI);
  const vowels = {};
  let sum = 0;
  for (let k = 0; k < 5; k++) {
    const w = Math.pow(0.35 + h(si * 5 + k + seed), 2) * (k === (si % 5) ? 3 : 1);
    vowels[v[k]] = w;
    sum += w;
  }
  for (const k of v) vowels[k] /= sum;
  return { amp: talking ? clamp(amp * 1.15) : 0, db: db - 4, vowels };
}
