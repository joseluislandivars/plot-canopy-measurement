import proj4 from "proj4";
import { bboxOf, mapGeom, type Position } from "@/lib/geometry";
import { mosaicCrsError, sameCrs, type Crs } from "@/lib/crs";
import { PlotError } from "@/lib/errors";
import { measurePlots, type MeasureParams, type MeasuredPlot, type PlotInput, type RasterView } from "@/lib/measure";
import { identifyPlots, loadBoundary, positiveInt } from "@/lib/plots";
import { openRaster, previewRgb, readChmOnGrid, readRgbWindow, type OpenedRaster, type RgbPreview } from "@/lib/raster";

export type PairInput = {
  name: string;
  rgb: Blob;
  rgbOvr: Blob | null;
  chm: Blob;
  chmOvr: Blob | null;
};

export type RunInput = {
  boundaryName: string;
  boundary: ArrayBuffer;
  idField: string | null;
  fieldName: string;
  params: MeasureParams;
  pairs: PairInput[];
};

export type ResultPlot = MeasuredPlot & { field: string; mosaic: string; pair: number };

export type RunPreview = { pair: number; name: string; rgba: Uint8Array; width: number; height: number; corners: [Position, Position, Position, Position] };

export type RunResult = {
  crs: Crs;
  plots: ResultPlot[];
  previews: RunPreview[];
};

export async function runMeasurement(input: RunInput, onProgress: (pct: number, template: string, values: Record<string, string | number>) => void) {
  if (!input.pairs.length) throw new PlotError("Each pair needs an RGB mosaic and a canopy height model.");
  const field = input.fieldName.trim().slice(0, 80);
  onProgress(2, "Opening the files", {});
  const boundary = await loadBoundary(input.boundaryName, input.boundary);
  onProgress(8, "Checking the plots", {});
  const ids = identifyPlots(boundary.features, input.idField);
  const plots = boundary.features.map((feature, index) => ({ feature, id: ids[index] }));
  const results: ResultPlot[] = [];
  const previews: RunPreview[] = [];
  let crs: Crs | null = null;

  for (let pairIndex = 0; pairIndex < input.pairs.length; pairIndex++) {
    const pair = input.pairs[pairIndex];
    const base = (pairIndex / input.pairs.length) * 100;
    const share = 100 / input.pairs.length;
    onProgress(base + share * 0.05, "Reading the mosaic", {});
    const rgb = await openRaster(pair.rgb, pair.rgbOvr);
    const problem = mosaicCrsError(rgb.crs);
    if (problem) throw new PlotError(problem);
    if (rgb.samples < 3) throw new PlotError("RGB mosaics need at least 3 bands.");
    if (!rgb.crs.proj4) throw new PlotError("This coordinate system cannot be used. Use a projected CRS in metres.");
    onProgress(base + share * 0.12, "Reading the height model", {});
    const chm = await openRaster(pair.chm, pair.chmOvr);
    if (chm.samples < 1 || (!chm.crs.proj4 && chm.crs.epsg == null && !chm.crs.wkt)) {
      throw new PlotError("The canopy height model must be georeferenced and have at least one band.");
    }
    const project = projectToChm(rgb, chm);
    const mosaicProj = rgb.crs.proj4;
    let projected: PlotInput[];
    try {
      projected = plots.map(({ feature, id }) => ({
        id,
        row: positiveInt(feature.properties.row),
        col: positiveInt(feature.properties.col),
        properties: feature.properties,
        geometry: sameCrs(boundary.crs, rgb.crs) ? feature.geometry : reproject(feature.geometry, requiredProj(boundary.crs), mosaicProj),
      }));
    } catch {
      throw new PlotError("This coordinate system cannot be used. Use a projected CRS in metres.");
    }
    const toLonLat = lonLat(mosaicProj);
    const view: RasterView = {
      width: rgb.width,
      height: rgb.height,
      transform: rgb.transform,
      async read(win) {
        const color = await readRgbWindow(rgb, win);
        const heights = await readChmOnGrid(chm, color.transform, win.width, win.height, project);
        return { width: win.width, height: win.height, transform: color.transform, rgb: color.rgb, valid: color.valid, chm: heights };
      },
    };
    const measured = await measurePlots(projected, view, input.params, toLonLat, (done, total) => {
      onProgress(base + share * (0.2 + 0.7 * (done / total)), "Pair {k} of {pairs}, plot {i} of {n}", {
        k: pairIndex + 1,
        pairs: input.pairs.length,
        i: done,
        n: total,
      });
    });
    for (const plot of measured) results.push({ ...plot, field, mosaic: pair.name, pair: pairIndex });
    crs = rgb.crs;
    try {
      const boxes = projected.map((plot) => bboxOf(plot.geometry));
      if (boxes.length) {
        const box = boxes.reduce(
          (acc, item) => [Math.min(acc[0], item[0]), Math.min(acc[1], item[1]), Math.max(acc[2], item[2]), Math.max(acc[3], item[3])] as [number, number, number, number],
          [Infinity, Infinity, -Infinity, -Infinity] as [number, number, number, number],
        );
        const preview = await previewRgb(rgb, box);
        if (preview) previews.push(projectedPreview(preview, pairIndex, pair.name, toLonLat));
      }
    } catch (error) {
      if (error instanceof PlotError) throw error;
    }
  }
  if (!crs) throw new PlotError("The run failed.");
  return { crs, plots: results, previews };
}

function projectToChm(rgb: OpenedRaster, chm: OpenedRaster) {
  if (sameCrs(rgb.crs, chm.crs)) return null;
  if (!rgb.crs.proj4 || !chm.crs.proj4) {
    throw new PlotError("The canopy height model could not be aligned to the mosaic. Use the same CRS or a CRS this app can reproject.");
  }
  const converter = proj4(rgb.crs.proj4, chm.crs.proj4);
  return (x: number, y: number) => {
    const out = converter.forward([x, y]);
    return [out[0], out[1]] as [number, number];
  };
}

function reproject(geometry: PlotInput["geometry"], from: string, to: string) {
  const converter = proj4(from, to);
  return mapGeom(geometry, (position) => {
    const out = converter.forward(position);
    return [out[0], out[1]];
  });
}

function lonLat(proj: string) {
  const converter = proj4(proj, "WGS84");
  return (x: number, y: number) => {
    const out = converter.forward([x, y]);
    return [out[0], out[1]] as [number, number];
  };
}

function projectedPreview(preview: RgbPreview, pair: number, name: string, toLonLat: (x: number, y: number) => [number, number]): RunPreview {
  return {
    pair,
    name,
    rgba: preview.rgba,
    width: preview.width,
    height: preview.height,
    corners: preview.corners.map((corner) => toLonLat(corner[0], corner[1])) as [Position, Position, Position, Position],
  };
}

function requiredProj(crs: Crs) {
  if (!crs.proj4) throw new PlotError("This coordinate system cannot be used. Use a projected CRS in metres.");
  return crs.proj4;
}
