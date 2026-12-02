import { describe, expect, it } from "vitest";
import { alphaSampleIndex, canopeoMask, rgbScale, rgbValidity } from "@/lib/canopeo";

function planes(values: number[][]): [Float64Array, Float64Array, Float64Array] {
  return [Float64Array.from(values[0]), Float64Array.from(values[1]), Float64Array.from(values[2])];
}

describe("Canopeo", () => {
  it("keeps green vegetation and drops soil", () => {
    const valid = Uint8Array.from([1, 1]);
    const mask = canopeoMask(planes([[40, 180], [160, 150], [50, 120]]), valid);
    expect(Array.from(mask)).toEqual([1, 0]);
  });

  it("scales reflectance and large digital numbers without changing the class", () => {
    const valid = Uint8Array.of(1);
    const reflectance = canopeoMask(planes([[0.2], [0.8], [0.1]]), valid);
    const wide = canopeoMask(planes([[1000], [4000], [500]]), valid);
    expect(Array.from(reflectance)).toEqual([1]);
    expect(Array.from(wide)).toEqual([1]);
    expect(rgbScale(planes([[0.2], [0.8], [0.1]]), valid)).toBe(255);
    expect(rgbScale(planes([[40], [160], [50]]), valid)).toBe(1);
  });

  it("does not call a zero green pixel vegetation", () => {
    const mask = canopeoMask(planes([[10], [0], [0]]), Uint8Array.of(1));
    expect(mask[0]).toBe(0);
  });

  it("ignores an untagged or all-zero alpha band", () => {
    const rgb = planes([[40], [160], [50]]);
    const zeros = Float64Array.of(0);
    expect(rgbValidity(rgb, [null, null, null], null, zeros, false)[0]).toBe(1);
    expect(rgbValidity(rgb, [null, null, null], null, zeros, true)[0]).toBe(1);
    expect(rgbValidity(rgb, [null, null, null], null, Float64Array.of(0), true)[0]).toBe(1);
    const mixed = rgbValidity(
      planes([[40, 40], [160, 160], [50, 50]]),
      [null, null, null],
      null,
      Float64Array.of(0, 255),
      true,
    );
    expect(Array.from(mixed)).toEqual([0, 1]);
  });

  it("ignores an all-zero mask and an untagged extra sample", () => {
    const rgb = planes([[40], [160], [50]]);
    const masks: [Float64Array, Float64Array, Float64Array] = [Float64Array.of(0), Float64Array.of(0), Float64Array.of(0)];
    expect(rgbValidity(rgb, [null, null, null], masks, null, false)[0]).toBe(1);
    expect(alphaSampleIndex(2, [0], 4)).toBeNull();
    expect(alphaSampleIndex(2, [2], 4)).toBe(3);
    expect(alphaSampleIndex(2, null, 4)).toBeNull();
  });
});
