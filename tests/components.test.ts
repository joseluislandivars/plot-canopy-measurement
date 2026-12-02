import { describe, expect, it } from "vitest";
import type { Affine } from "@/lib/affine";
import { bridgeStructure } from "@/lib/bridge";
import { PlotError } from "@/lib/errors";
import { selectCanopy } from "@/lib/select";

const pixel = 0.02;
const transform: Affine = { a: pixel, b: 0, c: 0, d: 0, e: -pixel, f: 1 };

describe("canopy components", () => {
  it("keeps both pixels when the bridge joins them, without filling the gap", () => {
    const width = 5;
    const height = 1;
    const candidate = Uint8Array.from([1, 0, 1, 0, 0]);
    const seed = Uint8Array.from([1, 0, 0, 0, 0]);
    const region = Uint8Array.from([1, 1, 1, 1, 1]);
    const accepted = selectCanopy(candidate, seed, region, width, height, pixel * pixel, 0.0001, 0.0001, bridgeStructure(transform, 0.03));
    expect(Array.from(accepted)).toEqual([1, 0, 1, 0, 0]);
  });

  it("drops a component that does not touch the seed when there is no bridge", () => {
    const candidate = Uint8Array.from([1, 0, 1, 0, 0]);
    const seed = Uint8Array.from([1, 0, 0, 0, 0]);
    const region = Uint8Array.from([1, 1, 1, 1, 1]);
    const accepted = selectCanopy(candidate, seed, region, 5, 1, pixel * pixel, 0.0001, 0.0001, bridgeStructure(transform, 0));
    expect(Array.from(accepted)).toEqual([1, 0, 0, 0, 0]);
  });

  it("drops a seeded component smaller than the minimum area", () => {
    const candidate = Uint8Array.of(1);
    const accepted = selectCanopy(candidate, candidate, candidate, 1, 1, 0.001, 0.01, 0.01, { data: Uint8Array.of(1), size: 1 });
    expect(accepted[0]).toBe(0);
  });

  it("refuses a bridge that would be hundreds of pixels", () => {
    const fine: Affine = { a: 0.0001, b: 0, c: 0, d: 0, e: -0.0001, f: 0 };
    expect(() => bridgeStructure(fine, 0.03)).toThrow(PlotError);
  });
});
