export const CANOPEO_TH1 = 0.95;
export const CANOPEO_TH2 = 0.95;
export const CANOPEO_TH3 = 20;

export type RgbPlanes = [ArrayLike<number>, ArrayLike<number>, ArrayLike<number>];

/** Scale RGB to 0–255 digital numbers so the Canopeo thresholds stay valid. */
export function rgbScale(rgb: RgbPlanes, valid: Uint8Array) {
  const count = valid.length;
  let any = false;
  for (let i = 0; i < count; i++) {
    if (valid[i]) {
      any = true;
      break;
    }
  }
  const samples = new Float64Array(count * 3);
  let n = 0;
  let integral = true;
  for (let band = 0; band < 3; band++) {
    const plane = rgb[band];
    for (let i = 0; i < count; i++) {
      if (any && !valid[i]) continue;
      const value = plane[i];
      if (!Number.isFinite(value)) continue;
      samples[n++] = value;
      if (integral && (value < 0 || value > 65535 || value % 1 !== 0)) integral = false;
    }
  }
  let scale = 1;
  if (n) {
    const index = (n - 1) * 0.99;
    const lo = Math.floor(index);
    const hi = Math.ceil(index);
    const [low, high] = integral ? rankedIntegers(samples, n, lo, hi) : rankedSorted(samples, n, lo, hi);
    const peak = lo === hi ? low : low * (hi - index) + high * (index - lo);
    if (Number.isFinite(peak) && peak > 0) {
      if (peak <= 1.5) scale = 255;
      else if (peak <= 255.5) scale = 1;
      else scale = 255 / peak;
    }
  }
  return scale;
}

/** The lo-th and hi-th smallest values of 8- or 16-bit integer samples, by histogram. */
function rankedIntegers(samples: Float64Array, n: number, lo: number, hi: number): [number, number] {
  const counts = new Uint32Array(65536);
  for (let i = 0; i < n; i++) counts[samples[i]] += 1;
  let seen = 0;
  let low = Number.NaN;
  for (let value = 0; value < counts.length; value++) {
    seen += counts[value];
    if (Number.isNaN(low) && seen > lo) low = value;
    if (seen > hi) return [low, value];
  }
  return [low, low];
}

function rankedSorted(samples: Float64Array, n: number, lo: number, hi: number): [number, number] {
  const sorted = samples.subarray(0, n).sort();
  return [sorted[lo], sorted[hi]];
}

/** Patrignani & Ochsner Canopeo. `valid` is 1 where the RGB pixel can be used. */
export function canopeoMask(rgb: RgbPlanes, valid: Uint8Array) {
  const scale = rgbScale(rgb, valid);
  const count = valid.length;
  const mask = new Uint8Array(count);
  const red = rgb[0];
  const green = rgb[1];
  const blue = rgb[2];
  for (let i = 0; i < count; i++) {
    if (!valid[i]) continue;
    const r = red[i] * scale;
    const g = green[i] * scale;
    const b = blue[i] * scale;
    const i1 = r / g;
    const i2 = b / g;
    const i3 = 2 * g - r - b;
    if (i1 < CANOPEO_TH1 && i2 < CANOPEO_TH2 && i3 > CANOPEO_TH3) mask[i] = 1;
  }
  return mask;
}

/**
 * RGB validity. An untagged 4th band is ignored. A tagged alpha band is applied
 * only when at least one pixel in the window is non-zero, so an all-zero alpha
 * does not wipe the mask. An all-zero internal mask is ignored the same way.
 */
export function rgbValidity(
  rgb: RgbPlanes,
  nodata: (number | null)[],
  masks: RgbPlanes | null,
  alpha: ArrayLike<number> | null,
  alphaTagged: boolean,
) {
  const count = rgb[0].length;
  const valid = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    let ok = true;
    for (let band = 0; band < 3; band++) {
      const value = rgb[band][i];
      if (!Number.isFinite(value)) {
        ok = false;
        break;
      }
      const missing = nodata[band];
      if (missing != null && Number.isFinite(missing) && value === missing) {
        ok = false;
        break;
      }
    }
    valid[i] = ok ? 1 : 0;
  }
  if (masks && anyPositive(masks[0], masks[1], masks[2])) {
    for (let i = 0; i < count; i++) {
      if (!valid[i]) continue;
      if (!(masks[0][i] > 0 && masks[1][i] > 0 && masks[2][i] > 0)) valid[i] = 0;
    }
  }
  if (alphaTagged && alpha && anyPositive(alpha)) {
    for (let i = 0; i < count; i++) {
      if (valid[i] && !(alpha[i] > 0)) valid[i] = 0;
    }
  }
  return valid;
}

/** Band index of a tagged alpha sample, or null when the extra sample is not alpha. */
export function alphaSampleIndex(photometric: number, extraSamples: ArrayLike<number> | null, samples: number) {
  if (samples < 4 || !extraSamples || extraSamples.length === 0) return null;
  const colorCount = photometric === 2 ? 3 : 1;
  for (let i = 0; i < extraSamples.length; i++) {
    const tag = Number(extraSamples[i]);
    if (tag !== 1 && tag !== 2) continue;
    const index = colorCount + i;
    if (index < samples) return index;
  }
  return null;
}

function anyPositive(...planes: ArrayLike<number>[]) {
  for (const plane of planes) {
    for (let i = 0; i < plane.length; i++) if (plane[i] > 0) return true;
  }
  return false;
}
