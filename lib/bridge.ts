import { minSingularValue, type Affine } from "@/lib/affine";
import { PlotError } from "@/lib/errors";

export type Structure = { data: Uint8Array; size: number };

/** Circular structuring element in map metres, on the mosaic pixel grid. */
export function bridgeStructure(transform: Affine, radiusM: number): Structure {
  if (radiusM === 0) return { data: Uint8Array.of(1), size: 1 };
  const step = minSingularValue(transform);
  if (!(step > 0)) throw new PlotError("The mosaic pixel size is invalid.");
  const radiusPx = Math.ceil(radiusM / step);
  if (radiusPx > 200) throw new PlotError("This imagery is too fine for the bridge radius.");
  const size = radiusPx * 2 + 1;
  const data = new Uint8Array(size * size);
  const limit = radiusM * radiusM + 1e-15;
  for (let row = -radiusPx; row <= radiusPx; row++) {
    for (let col = -radiusPx; col <= radiusPx; col++) {
      const dx = transform.a * col + transform.b * row;
      const dy = transform.d * col + transform.e * row;
      if (dx * dx + dy * dy <= limit) data[(row + radiusPx) * size + (col + radiusPx)] = 1;
    }
  }
  return { data, size };
}
