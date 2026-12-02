import { PlotError } from "@/lib/errors";
import { centroidOf, coordinatesOf, isEmptyGeom, mapGeom, type Geom, type Position } from "@/lib/geometry";

export type Axis = { u: [number, number]; v: [number, number] };

/** Long-axis unit vector from the minimum rotated rectangle, then the short axis. */
export function axisOf(geom: Geom): Axis {
  const center = centroidOf(geom);
  const shifted = coordinatesOf(geom).map((position) => [position[0] - center[0], position[1] - center[1]] as Position);
  const rect = minimumRotatedRectangle(shifted);
  const corners = rect.slice(0, 4);
  let best = 0;
  let bestLength = -1;
  const edges: [number, number][] = [];
  for (let i = 0; i < 4; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % 4];
    const edge: [number, number] = [b[0] - a[0], b[1] - a[1]];
    edges.push(edge);
    const length = Math.hypot(edge[0], edge[1]);
    if (length > bestLength) {
      bestLength = length;
      best = i;
    }
  }
  const scale = Math.max(bestLength, 1e-12);
  let ux = edges[best][0] / scale;
  let uy = edges[best][1] / scale;
  if (ux < 0 || (ux === 0 && uy < 0)) {
    ux = -ux;
    uy = -uy;
  }
  return { u: [ux, uy], v: [-uy, ux] };
}

/**
 * Stretch only the long axis about the existing centroid so the span becomes `lengthM`.
 * The cross-axis coordinates stay put.
 */
export function setSearchLength(geom: Geom, direction: [number, number], lengthM: number): Geom {
  if (isEmptyGeom(geom)) throw new PlotError("Search region has zero length.");
  const center = centroidOf(geom);
  const points = coordinatesOf(geom);
  let min = Infinity;
  let max = -Infinity;
  for (const position of points) {
    const projected = (position[0] - center[0]) * direction[0] + (position[1] - center[1]) * direction[1];
    min = Math.min(min, projected);
    max = Math.max(max, projected);
  }
  const span = max - min;
  if (!(span > 0)) throw new PlotError("Search region has zero length.");
  const extra = lengthM / span - 1;
  const [dx, dy] = direction;
  const m00 = 1 + extra * dx * dx;
  const m01 = extra * dx * dy;
  const m10 = extra * dy * dx;
  const m11 = 1 + extra * dy * dy;
  return mapGeom(geom, (position) => {
    const x = position[0] - center[0];
    const y = position[1] - center[1];
    return [center[0] + m00 * x + m01 * y, center[1] + m10 * x + m11 * y];
  });
}

export function projectExtent(points: Position[], origin: Position, axis: Axis) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const position of points) {
    const dx = position[0] - origin[0];
    const dy = position[1] - origin[1];
    const x = dx * axis.u[0] + dy * axis.u[1];
    const y = dx * axis.v[0] + dy * axis.v[1];
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  return { minX, maxX, minY, maxY, length: maxX - minX, width: maxY - minY };
}

export function axisPoint(origin: Position, axis: Axis, x: number, y: number): Position {
  return [origin[0] + x * axis.u[0] + y * axis.v[0], origin[1] + x * axis.u[1] + y * axis.v[1]];
}

export function extentRect(origin: Position, axis: Axis, minX: number, maxX: number, minY: number, maxY: number): Geom {
  const a = axisPoint(origin, axis, minX, minY);
  const b = axisPoint(origin, axis, maxX, minY);
  const c = axisPoint(origin, axis, maxX, maxY);
  const d = axisPoint(origin, axis, minX, maxY);
  return { type: "Polygon", coordinates: [[a, b, c, d, a]] };
}

export function minimumRotatedRectangle(points: Position[]): Position[] {
  const hull = convexHull(points);
  if (hull.length < 3) throw new PlotError("Search region has zero length.");
  let bestArea = Infinity;
  let best: Position[] | null = null;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    const edgeLength = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (edgeLength === 0) continue;
    const ux = (b[0] - a[0]) / edgeLength;
    const uy = (b[1] - a[1]) / edgeLength;
    const vx = -uy;
    const vy = ux;
    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (const point of hull) {
      const u = point[0] * ux + point[1] * uy;
      const v = point[0] * vx + point[1] * vy;
      minU = Math.min(minU, u);
      maxU = Math.max(maxU, u);
      minV = Math.min(minV, v);
      maxV = Math.max(maxV, v);
    }
    const area = (maxU - minU) * (maxV - minV);
    if (area < bestArea) {
      bestArea = area;
      const corner = (u: number, v: number): Position => [u * ux + v * vx, u * uy + v * vy];
      const p0 = corner(minU, minV);
      best = [p0, corner(maxU, minV), corner(maxU, maxV), corner(minU, maxV), p0];
    }
  }
  if (!best) throw new PlotError("Search region has zero length.");
  return best;
}

function convexHull(points: Position[]): Position[] {
  const unique: Position[] = [];
  const seen = new Set<string>();
  for (const point of points) {
    const key = `${point[0]},${point[1]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(point);
  }
  unique.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (unique.length <= 2) return unique;
  const cross = (o: Position, a: Position, b: Position) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Position[] = [];
  for (const point of unique) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0) lower.pop();
    lower.push(point);
  }
  const upper: Position[] = [];
  for (let i = unique.length - 1; i >= 0; i--) {
    const point = unique[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0) upper.pop();
    upper.push(point);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}
