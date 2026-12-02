import proj4 from "proj4";
import { describe, expect, it } from "vitest";
import { windowTransform, type Affine } from "@/lib/affine";
import { rgbValidity } from "@/lib/canopeo";
import { PlotError } from "@/lib/errors";
import { measurePlots, PEANUT_PARAMS, type MeasureParams, type PlotInput, type RasterView } from "@/lib/measure";
import { geomFromRings } from "@/lib/geometry";
import { sampleNearest } from "@/lib/sample";

const PROJ = "+proj=utm +zone=14 +datum=WGS84 +units=m +no_defs";
const transform: Affine = { a: 0.1, b: 0, c: 500000, d: 0, e: -0.1, f: 3390000 };
const width = 150;
const height = 100;

function rect(id: string, west: number, south: number, east: number, north: number): PlotInput {
  return {
    id,
    row: null,
    col: null,
    properties: {},
    geometry: geomFromRings([[[west, north], [east, north], [east, south], [west, south]]]),
  };
}

function blank() {
  const rgb: [Float64Array, Float64Array, Float64Array] = [new Float64Array(width * height), new Float64Array(width * height), new Float64Array(width * height)];
  const chm = new Float64Array(width * height);
  for (let i = 0; i < chm.length; i++) {
    rgb[0][i] = 180;
    rgb[1][i] = 150;
    rgb[2][i] = 120;
  }
  return { rgb, chm };
}

function paint(rgb: [Float64Array, Float64Array, Float64Array], chm: Float64Array, west: number, south: number, east: number, north: number, canopy: boolean) {
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const x = transform.c + (col + 0.5) * transform.a;
      const y = transform.f + (row + 0.5) * transform.e;
      if (x < west || x > east || y < south || y > north) continue;
      const index = row * width + col;
      if (canopy) {
        rgb[0][index] = 40;
        rgb[1][index] = 160;
        rgb[2][index] = 50;
        chm[index] = 1;
      }
    }
  }
}

function viewOf(rgb: [Float64Array, Float64Array, Float64Array], chm: Float64Array): RasterView {
  return {
    width,
    height,
    transform,
    async read(win) {
      const count = win.width * win.height;
      const slice = (plane: Float64Array) => {
        const out = new Float64Array(count);
        for (let row = 0; row < win.height; row++) {
          for (let col = 0; col < win.width; col++) out[row * win.width + col] = plane[(win.row + row) * width + (win.col + col)];
        }
        return out;
      };
      const bands: [Float64Array, Float64Array, Float64Array] = [slice(rgb[0]), slice(rgb[1]), slice(rgb[2])];
      return {
        width: win.width,
        height: win.height,
        transform: windowTransform(transform, win.col, win.row),
        rgb: bands,
        valid: rgbValidity(bands, [null, null, null], null, null, false),
        chm: slice(chm),
      };
    },
  };
}

const toLonLat = (x: number, y: number) => {
  const out = proj4(PROJ, "WGS84", [x, y]);
  return [out[0], out[1]] as [number, number];
};

async function measure(plots: PlotInput[], rgb: [Float64Array, Float64Array, Float64Array], chm: Float64Array, params: MeasureParams) {
  return measurePlots(plots, viewOf(rgb, chm), params, toLonLat);
}

describe("synthetic plot field", () => {
  it("measures a known 4 m by 2 m canopy", async () => {
    const { rgb, chm } = blank();
    paint(rgb, chm, 500003, 3389996, 500007, 3389998, true);
    const [plot] = await measure([rect("A", 500003, 3389996, 500007, 3389998)], rgb, chm, { ...PEANUT_PARAMS, bufferM: 0 });
    expect(plot.areaM2).toBeCloseTo(8, 6);
    expect(plot.lengthM).toBeGreaterThan(3.99);
    expect(plot.lengthM).toBeLessThan(4.02);
    expect(plot.widthM).toBeGreaterThan(1.99);
    expect(plot.widthM).toBeLessThan(2.02);
    expect(plot.flags).not.toContain("no_canopy");
    expect(plot.flags).not.toContain("possible_canopy_clipping");
    expect(plot.coverPct).toBeGreaterThan(50);
    expect(plot.coverPct).toBeLessThan(70);
  });

  it("keeps both interiors when the search rings meet", async () => {
    const { rgb, chm } = blank();
    paint(rgb, chm, 500003, 3389996, 500007, 3389998, true);
    paint(rgb, chm, 500003, 3389992, 500007, 3389994, true);
    const plots = await measure(
      [rect("A", 500003, 3389996, 500007, 3389998), rect("B", 500003, 3389992, 500007, 3389994)],
      rgb,
      chm,
      PEANUT_PARAMS,
    );
    expect(plots[0].areaM2).toBeCloseTo(8, 5);
    expect(plots[1].areaM2).toBeCloseTo(8, 5);
    expect(plots.every((plot) => plot.lengthM != null && plot.lengthM > 3.5 && plot.lengthM < 4.5)).toBe(true);
  });

  it("flags canopy that reaches the search end", async () => {
    const { rgb, chm } = blank();
    for (let i = 0; i < chm.length; i++) {
      rgb[0][i] = 40;
      rgb[1][i] = 160;
      rgb[2][i] = 50;
      chm[i] = 1;
    }
    const [plot] = await measure([rect("A", 500003, 3389996, 500007, 3389998)], rgb, chm, { ...PEANUT_PARAMS, bufferM: 0 });
    expect(plot.flags).toContain("possible_canopy_clipping");
    expect(plot.lengthM).toBeGreaterThan(6.9);
    expect(plot.lengthM).toBeLessThan(7.2);
  });

  it("flags an empty canopy and a window with no valid pixels", async () => {
    const { rgb, chm } = blank();
    const [bare] = await measure([rect("A", 500003, 3389996, 500007, 3389998)], rgb, chm, { ...PEANUT_PARAMS, bufferM: 0 });
    expect(bare.areaM2).toBe(0);
    expect(bare.lengthM).toBeNull();
    expect(bare.flags).toContain("no_canopy");

    rgb[0].fill(Number.NaN);
    rgb[1].fill(Number.NaN);
    rgb[2].fill(Number.NaN);
    const [missing] = await measure([rect("A", 500003, 3389996, 500007, 3389998)], rgb, chm, { ...PEANUT_PARAMS, bufferM: 0 });
    expect(missing.flags).toContain("no_canopy");
    expect(missing.flags).toContain("low_valid_fraction");
  });

  it("refuses overlapping plot interiors", async () => {
    const { rgb, chm } = blank();
    const plot = rect("A", 500003, 3389996, 500007, 3389998);
    await expect(measure([plot, { ...plot, id: "B" }], rgb, chm, PEANUT_PARAMS)).rejects.toBeInstanceOf(PlotError);
  });
});

describe("CHM nearest sample", () => {
  it("reads the source pixel that contains each mosaic center", () => {
    const source = Float64Array.from([1, 2, 3, 4]);
    const sourceTransform: Affine = { a: 0.2, b: 0, c: 0, d: 0, e: -0.2, f: 0.4 };
    const dest: Affine = { a: 0.1, b: 0, c: 0, d: 0, e: -0.1, f: 0.4 };
    const sampled = sampleNearest(4, 1, dest, source, 2, 2, sourceTransform, null);
    expect(Array.from(sampled)).toEqual([1, 1, 2, 2]);
  });
});
