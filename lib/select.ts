import type { Structure } from "@/lib/bridge";

/** One dilation step. Pixels outside the window stay empty. The bridge is not written into the measurement. */
export function dilate(input: Uint8Array, width: number, height: number, structure: Structure) {
  const { data, size } = structure;
  const origin = (size / 2) | 0;
  // Each structure row of a disc or ellipse is one contiguous span, so a row prefix sum
  // answers "any input pixel under this span" in constant time.
  const spans: [number, number, number][] = [];
  for (let sy = 0; sy < size; sy++) {
    let lo = -1;
    let hi = -1;
    for (let sx = 0; sx < size; sx++) {
      if (!data[sy * size + sx]) continue;
      if (lo < 0) lo = sx;
      else if (sx !== hi + 1) return dilateNaive(input, width, height, structure);
      hi = sx;
    }
    if (lo >= 0) spans.push([sy - origin, lo - origin, hi - origin]);
  }
  const stride = width + 1;
  const prefix = new Int32Array(height * stride);
  for (let row = 0; row < height; row++) {
    let sum = 0;
    const base = row * stride;
    const inBase = row * width;
    for (let col = 0; col < width; col++) {
      sum += input[inBase + col] ? 1 : 0;
      prefix[base + col + 1] = sum;
    }
  }
  const out = new Uint8Array(input.length);
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      for (let k = 0; k < spans.length; k++) {
        const span = spans[k];
        const y = row + span[0];
        if (y < 0 || y >= height) continue;
        const x0 = Math.max(0, col + span[1]);
        const x1 = Math.min(width - 1, col + span[2]);
        if (x1 < x0) continue;
        const base = y * stride;
        if (prefix[base + x1 + 1] - prefix[base + x0] > 0) {
          out[row * width + col] = 1;
          break;
        }
      }
    }
  }
  return out;
}

function dilateNaive(input: Uint8Array, width: number, height: number, structure: Structure) {
  const { data, size } = structure;
  const origin = (size / 2) | 0;
  const out = new Uint8Array(input.length);
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      let on = 0;
      for (let sy = 0; sy < size && !on; sy++) {
        for (let sx = 0; sx < size; sx++) {
          if (!data[sy * size + sx]) continue;
          const x = col + sx - origin;
          const y = row + sy - origin;
          if (x < 0 || y < 0 || x >= width || y >= height) continue;
          if (input[y * width + x]) {
            on = 1;
            break;
          }
        }
      }
      out[row * width + col] = on;
    }
  }
  return out;
}

/** 8-connected component labels. Background is 0. Label numbers start at 1. */
export function labelMask(mask: Uint8Array, width: number, height: number) {
  const labels = new Int32Array(mask.length);
  const parent = [0];
  const find = (value: number): number => {
    let cursor = value;
    while (parent[cursor] !== cursor) {
      parent[cursor] = parent[parent[cursor]];
      cursor = parent[cursor];
    }
    return cursor;
  };
  const unite = (a: number, b: number) => {
    const pa = find(a);
    const pb = find(b);
    if (pa !== pb) parent[Math.max(pa, pb)] = Math.min(pa, pb);
  };
  let next = 0;
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const index = row * width + col;
      if (!mask[index]) continue;
      const neighbors: number[] = [];
      for (let dy = -1; dy <= 0; dy++) {
        for (let dx = -1; dx <= (dy === 0 ? -1 : 1); dx++) {
          const y = row + dy;
          const x = col + dx;
          if (y < 0 || x < 0 || x >= width) continue;
          const label = labels[y * width + x];
          if (label) neighbors.push(label);
        }
      }
      if (!neighbors.length) {
        next += 1;
        parent[next] = next;
        labels[index] = next;
      } else {
        let best = neighbors[0];
        for (const label of neighbors) best = Math.min(best, find(label));
        labels[index] = best;
        for (const label of neighbors) unite(best, label);
      }
    }
  }
  const compact = new Int32Array(next + 1);
  let count = 0;
  for (let id = 1; id <= next; id++) {
    const root = find(id);
    if (!compact[root]) compact[root] = ++count;
    compact[id] = compact[root];
  }
  for (let i = 0; i < labels.length; i++) if (labels[i]) labels[i] = compact[labels[i]];
  return { labels, count };
}

/**
 * Keep candidate pixels that belong to a large enough component anchored on the seed.
 * Dilation is only for connectivity. Accepted pixels are the original candidates.
 */
export function selectCanopy(
  candidate: Uint8Array,
  seed: Uint8Array,
  region: Uint8Array,
  width: number,
  height: number,
  pixelAreaM2: number,
  minAreaM2: number,
  seedAreaM2: number,
  bridge: Structure,
) {
  const dilated = dilate(candidate, width, height, bridge);
  const linked = new Uint8Array(candidate.length);
  for (let i = 0; i < linked.length; i++) linked[i] = dilated[i] && region[i] ? 1 : 0;
  const { labels, count } = labelMask(linked, width, height);
  const area = new Float64Array(count + 1);
  const core = new Float64Array(count + 1);
  for (let i = 0; i < candidate.length; i++) {
    if (!candidate[i]) continue;
    const id = labels[i];
    area[id] += pixelAreaM2;
    if (seed[i]) core[id] += pixelAreaM2;
  }
  const keep = new Uint8Array(count + 1);
  for (let id = 1; id <= count; id++) {
    if (area[id] >= minAreaM2 && core[id] >= seedAreaM2 && core[id] > 0) keep[id] = 1;
  }
  const accepted = new Uint8Array(candidate.length);
  for (let i = 0; i < candidate.length; i++) {
    if (candidate[i] && keep[labels[i]]) accepted[i] = 1;
  }
  return accepted;
}
