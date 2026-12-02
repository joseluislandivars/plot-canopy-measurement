import type { Structure } from "@/lib/bridge";

/** One dilation step. Pixels outside the window stay empty. The bridge is not written into the measurement. */
export function dilate(input: Uint8Array, width: number, height: number, structure: Structure) {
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
