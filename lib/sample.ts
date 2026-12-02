import { pixelFromMap, type Affine } from "@/lib/affine";

/** Nearest source pixel for each destination pixel center. `project` maps destination CRS into the source CRS. */
export function sampleNearest(
  destWidth: number,
  destHeight: number,
  dest: Affine,
  source: ArrayLike<number>,
  sourceWidth: number,
  sourceHeight: number,
  sourceTransform: Affine,
  nodata: number | null,
  project?: (x: number, y: number) => [number, number],
) {
  const out = new Float64Array(destWidth * destHeight);
  out.fill(Number.NaN);
  // Float32 rasters store nodata rounded to single precision; compare both ways.
  const nodata32 = nodata == null ? null : Math.fround(nodata);
  for (let row = 0; row < destHeight; row++) {
    for (let col = 0; col < destWidth; col++) {
      let x = dest.c + (col + 0.5) * dest.a + (row + 0.5) * dest.b;
      let y = dest.f + (col + 0.5) * dest.d + (row + 0.5) * dest.e;
      if (project) {
        const moved = project(x, y);
        x = moved[0];
        y = moved[1];
      }
      const [colF, rowF] = pixelFromMap(sourceTransform, x, y);
      const sourceCol = Math.floor(colF);
      const sourceRow = Math.floor(rowF);
      if (sourceCol < 0 || sourceRow < 0 || sourceCol >= sourceWidth || sourceRow >= sourceHeight) continue;
      const value = source[sourceRow * sourceWidth + sourceCol];
      if (!Number.isFinite(value) || (nodata != null && (value === nodata || Math.fround(value) === nodata32))) continue;
      out[row * destWidth + col] = value;
    }
  }
  return out;
}
