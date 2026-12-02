import { describe, expect, it } from "vitest";
import { rgbScale } from "@/lib/canopeo";
import { dilate } from "@/lib/select";
import { bridgeStructure } from "@/lib/bridge";

function naive(input: Uint8Array, width: number, height: number, data: Uint8Array, size: number) {
  const origin = (size / 2) | 0;
  const out = new Uint8Array(input.length);
  for (let row = 0; row < height; row++)
    for (let col = 0; col < width; col++)
      for (let sy = 0; sy < size; sy++)
        for (let sx = 0; sx < size; sx++) {
          const x = col + sx - origin;
          const y = row + sy - origin;
          if (data[sy * size + sx] && x >= 0 && y >= 0 && x < width && y < height && input[y * width + x]) out[row * width + col] = 1;
        }
  return out;
}

function oldScale(rgb: [ArrayLike<number>, ArrayLike<number>, ArrayLike<number>], valid: Uint8Array) {
  const samples: number[] = [];
  const any = valid.some((v) => v);
  for (const plane of rgb) for (let i = 0; i < valid.length; i++) if ((!any || valid[i]) && Number.isFinite(plane[i])) samples.push(plane[i]);
  samples.sort((a, b) => a - b);
  const index = (samples.length - 1) * 0.99;
  const lo = Math.floor(index);
  const hi = Math.ceil(index);
  const peak = lo === hi ? samples[lo] : samples[lo] * (hi - index) + samples[hi] * (index - lo);
  return peak <= 1.5 ? 255 : peak <= 255.5 ? 1 : 255 / peak;
}

describe("fast paths match the plain versions", () => {
  it("dilation with a disc", () => {
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const width = 61;
    const height = 47;
    const input = new Uint8Array(width * height).map(() => (rand() < 0.02 ? 1 : 0));
    for (const transform of [
      { a: 0.0034, b: 0, c: 0, d: 0, e: -0.0034, f: 0 },
      { a: 0.003, b: 0.001, c: 0, d: 0.001, e: -0.003, f: 0 },
    ]) {
      const structure = bridgeStructure(transform, 0.03);
      expect(Array.from(dilate(input, width, height, structure))).toEqual(Array.from(naive(input, width, height, structure.data, structure.size)));
    }
  });

  it("RGB scale for 8-bit, 16-bit, and float data", () => {
    let seed = 3;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const n = 5000;
    const valid = new Uint8Array(n).map(() => (rand() < 0.9 ? 1 : 0));
    for (const make of [() => Math.floor(rand() * 256), () => Math.floor(rand() * 4096), () => rand(), () => rand() * 900.5]) {
      const rgb: [Float64Array, Float64Array, Float64Array] = [new Float64Array(n).map(make), new Float64Array(n).map(make), new Float64Array(n).map(make)];
      expect(rgbScale(rgb, valid)).toBeCloseTo(oldScale(rgb, valid), 12);
    }
  });
});
