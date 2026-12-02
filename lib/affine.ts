export type Affine = { a: number; b: number; c: number; d: number; e: number; f: number };

export type BBox = [number, number, number, number];

export type PixelWindow = { col: number; row: number; width: number; height: number };

export function pixelArea(transform: Affine) {
  return Math.abs(transform.a * transform.e - transform.b * transform.d);
}

export function mapFromPixel(transform: Affine, col: number, row: number): [number, number] {
  return [
    transform.c + col * transform.a + row * transform.b,
    transform.f + col * transform.d + row * transform.e,
  ];
}

export function pixelFromMap(transform: Affine, x: number, y: number): [number, number] {
  const det = transform.a * transform.e - transform.b * transform.d;
  const col = (transform.e * (x - transform.c) - transform.b * (y - transform.f)) / det;
  const row = (-transform.d * (x - transform.c) + transform.a * (y - transform.f)) / det;
  return [col, row];
}

export function windowTransform(transform: Affine, col: number, row: number): Affine {
  return {
    a: transform.a,
    b: transform.b,
    c: transform.c + col * transform.a + row * transform.b,
    d: transform.d,
    e: transform.e,
    f: transform.f + col * transform.d + row * transform.e,
  };
}

export function rasterBounds(transform: Affine, width: number, height: number): BBox {
  const corners = [
    mapFromPixel(transform, 0, 0),
    mapFromPixel(transform, width, 0),
    mapFromPixel(transform, 0, height),
    mapFromPixel(transform, width, height),
  ];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of corners) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return [minX, minY, maxX, maxY];
}

export function bboxHits(a: BBox, b: BBox) {
  return a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
}

export function windowForBounds(transform: Affine, box: BBox, width: number, height: number): PixelWindow | null {
  const corners: [number, number][] = [
    [box[0], box[1]],
    [box[2], box[1]],
    [box[2], box[3]],
    [box[0], box[3]],
  ];
  let minC = Infinity;
  let minR = Infinity;
  let maxC = -Infinity;
  let maxR = -Infinity;
  for (const [x, y] of corners) {
    const [col, row] = pixelFromMap(transform, x, y);
    minC = Math.min(minC, col);
    minR = Math.min(minR, row);
    maxC = Math.max(maxC, col);
    maxR = Math.max(maxR, row);
  }
  const col = Math.max(0, Math.floor(minC));
  const row = Math.max(0, Math.floor(minR));
  const col1 = Math.min(width, Math.ceil(maxC));
  const row1 = Math.min(height, Math.ceil(maxR));
  if (col1 <= col || row1 <= row) return null;
  return { col, row, width: col1 - col, height: row1 - row };
}

export function minSingularValue(transform: Affine) {
  const aa = transform.a * transform.a + transform.d * transform.d;
  const bb = transform.b * transform.b + transform.e * transform.e;
  const cross = transform.a * transform.b + transform.d * transform.e;
  const trace = aa + bb;
  const det = aa * bb - cross * cross;
  const smaller = (trace - Math.sqrt(Math.max(0, trace * trace - 4 * det))) / 2;
  return Math.sqrt(Math.max(0, smaller));
}
