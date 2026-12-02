import GeoJSONReader from "jsts/org/locationtech/jts/io/GeoJSONReader.js";
import GeoJSONWriter from "jsts/org/locationtech/jts/io/GeoJSONWriter.js";
import BufferOp from "jsts/org/locationtech/jts/operation/buffer/BufferOp.js";
import OverlayOp from "jsts/org/locationtech/jts/operation/overlay/OverlayOp.js";
import UnaryUnionOp from "jsts/org/locationtech/jts/operation/union/UnaryUnionOp.js";
import IsValidOp from "jsts/org/locationtech/jts/operation/valid/IsValidOp.js";
import CentroidOp from "jsts/org/locationtech/jts/algorithm/Centroid.js";
import ArrayList from "jsts/java/util/ArrayList.js";
import type { Affine, BBox } from "@/lib/affine";

export type Position = [number, number];
export type Ring = Position[];
export type Geom = { type: "Polygon"; coordinates: Ring[] } | { type: "MultiPolygon"; coordinates: Ring[][] };

type JstsGeom = {
  isEmpty(): boolean;
  getArea(): number;
  getGeometryType(): string;
  getNumGeometries(): number;
  getGeometryN(index: number): JstsGeom;
};

const reader = new GeoJSONReader(undefined as never);
const writer = new GeoJSONWriter();

export function emptyGeom(): Geom {
  return { type: "Polygon", coordinates: [] };
}

export function isEmptyGeom(geom: Geom) {
  if (geom.type === "Polygon") return geom.coordinates.length === 0 || geom.coordinates[0].length < 4;
  return geom.coordinates.length === 0;
}

export function closeRing(ring: Ring): Ring {
  if (ring.length === 0) return ring;
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] === last[0] && first[1] === last[1]) return ring.map(clone);
  return [...ring.map(clone), clone(first)];
}

function clone(position: Position): Position {
  return [position[0], position[1]];
}

export function geomFromRings(rings: Ring[]): Geom {
  const closed = rings.map(closeRing).filter((ring) => ring.length >= 4);
  if (!closed.length) return emptyGeom();
  return { type: "Polygon", coordinates: closed };
}

export function asGeom(value: { type?: string; coordinates?: unknown; geometries?: unknown[] } | null): Geom {
  if (!value?.type) return emptyGeom();
  if (value.type === "Polygon" && Array.isArray(value.coordinates)) return cleanPolygon(value.coordinates as number[][][]);
  if (value.type === "MultiPolygon" && Array.isArray(value.coordinates)) {
    const parts = (value.coordinates as number[][][][]).map((part) => cleanPolygon(part)).filter((part) => !isEmptyGeom(part));
    return flatten(parts);
  }
  if (value.type === "GeometryCollection" && Array.isArray(value.geometries)) {
    return flatten(value.geometries.map((part) => asGeom(part as { type?: string; coordinates?: unknown })));
  }
  return emptyGeom();
}

function cleanPolygon(rings: number[][][]): Geom {
  const closed = rings
    .map((ring) => closeRing(ring.map((position) => [Number(position[0]), Number(position[1])] as Position)))
    .filter((ring) => ring.length >= 4 && ring.every((position) => Number.isFinite(position[0]) && Number.isFinite(position[1])));
  if (!closed.length) return emptyGeom();
  return { type: "Polygon", coordinates: closed };
}

function flatten(parts: Geom[]): Geom {
  const polygons: Ring[][] = [];
  for (const part of parts) {
    if (isEmptyGeom(part)) continue;
    if (part.type === "Polygon") polygons.push(part.coordinates);
    else polygons.push(...part.coordinates);
  }
  if (!polygons.length) return emptyGeom();
  if (polygons.length === 1) return { type: "Polygon", coordinates: polygons[0] };
  return { type: "MultiPolygon", coordinates: polygons };
}

function read(geom: Geom): JstsGeom {
  return reader.read(geom) as JstsGeom;
}

function write(geom: JstsGeom): Geom {
  if (!geom || geom.isEmpty()) return emptyGeom();
  const type = geom.getGeometryType();
  if (type === "GeometryCollection") {
    const parts: Geom[] = [];
    for (let i = 0; i < geom.getNumGeometries(); i++) parts.push(write(geom.getGeometryN(i)));
    return flatten(parts);
  }
  if (type !== "Polygon" && type !== "MultiPolygon") return emptyGeom();
  return asGeom(writer.write(geom) as { type: string; coordinates: unknown });
}

export function bboxOf(geom: Geom): BBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const position of coordinatesOf(geom)) {
    minX = Math.min(minX, position[0]);
    minY = Math.min(minY, position[1]);
    maxX = Math.max(maxX, position[0]);
    maxY = Math.max(maxY, position[1]);
  }
  if (!Number.isFinite(minX)) return [0, 0, 0, 0];
  return [minX, minY, maxX, maxY];
}

export function coordinatesOf(geom: Geom): Position[] {
  const out: Position[] = [];
  const rings = geom.type === "Polygon" ? geom.coordinates : geom.coordinates.flat();
  for (const ring of rings) for (const position of ring) out.push(position);
  return out;
}

export function mapGeom(geom: Geom, project: (position: Position) => Position): Geom {
  const mapRing = (ring: Ring) => closeRing(ring.map(project));
  if (isEmptyGeom(geom)) return emptyGeom();
  if (geom.type === "Polygon") return { type: "Polygon", coordinates: geom.coordinates.map(mapRing) };
  return { type: "MultiPolygon", coordinates: geom.coordinates.map((part) => part.map(mapRing)) };
}

export function centroidOf(geom: Geom): Position {
  if (isEmptyGeom(geom)) return [NaN, NaN];
  const point = CentroidOp.getCentroid(read(geom)) as { x: number; y: number };
  return [point.x, point.y];
}

export function areaOf(geom: Geom) {
  if (isEmptyGeom(geom)) return 0;
  return read(geom).getArea();
}

export function isValidGeom(geom: Geom) {
  if (isEmptyGeom(geom)) return false;
  return Boolean(IsValidOp.isValid(read(geom)));
}

/** Round caps and joins, 16 segments per quadrant, matching Shapely's default buffer. */
export function bufferGeom(geom: Geom, distance: number): Geom {
  if (isEmptyGeom(geom) || distance === 0) return geom;
  return write(BufferOp.bufferOp(read(geom), distance, 16) as JstsGeom);
}

export function differenceGeom(a: Geom, b: Geom): Geom {
  if (isEmptyGeom(a)) return emptyGeom();
  if (isEmptyGeom(b)) return a;
  return write(OverlayOp.difference(read(a), read(b)) as JstsGeom);
}

export function intersectionGeom(a: Geom, b: Geom): Geom {
  if (isEmptyGeom(a) || isEmptyGeom(b)) return emptyGeom();
  return write(OverlayOp.intersection(read(a), read(b)) as JstsGeom);
}

export function unionGeoms(parts: Geom[]): Geom {
  const list = new ArrayList(undefined);
  for (const part of parts) {
    if (!isEmptyGeom(part)) list.add(read(part));
  }
  if (list.size() === 0) return emptyGeom();
  if (list.size() === 1) return write(list.get(0) as JstsGeom);
  return write(UnaryUnionOp.union(list) as JstsGeom);
}

export function intersectionArea(a: Geom, b: Geom) {
  return areaOf(intersectionGeom(a, b));
}

/** Keep the plot. Only the search ring outside the plot is made exclusive of neighbors. */
export function ownedRegion(plot: Geom, search: Geom, overlap: Geom): Geom {
  let extra = differenceGeom(search, plot);
  if (!isEmptyGeom(overlap)) extra = differenceGeom(extra, overlap);
  if (isEmptyGeom(extra)) return plot;
  return unionGeoms([plot, extra]);
}

export function pointInGeom(geom: Geom, x: number, y: number) {
  if (isEmptyGeom(geom)) return false;
  const parts = geom.type === "Polygon" ? [geom.coordinates] : geom.coordinates;
  for (const part of parts) {
    if (part.length === 0) continue;
    if (!ringContains(part[0], x, y)) continue;
    let inHole = false;
    for (let i = 1; i < part.length; i++) {
      if (ringContains(part[i], x, y)) {
        inHole = true;
        break;
      }
    }
    if (!inHole) return true;
  }
  return false;
}

function ringContains(ring: Ring, x: number, y: number) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    if (yi === yj) continue;
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Pixel centers inside the geometry. North-up grids use a scanline; other affines use point tests. */
export function rasterMask(geom: Geom, width: number, height: number, transform: Affine) {
  const mask = new Uint8Array(width * height);
  if (isEmptyGeom(geom) || width <= 0 || height <= 0) return mask;
  if (transform.b === 0 && transform.d === 0 && transform.a > 0 && transform.e < 0) {
    scanline(geom, width, height, transform, mask);
    return mask;
  }
  const box = bboxOf(geom);
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const x = transform.c + (col + 0.5) * transform.a + (row + 0.5) * transform.b;
      const y = transform.f + (col + 0.5) * transform.d + (row + 0.5) * transform.e;
      if (x < box[0] || x > box[2] || y < box[1] || y > box[3]) continue;
      if (pointInGeom(geom, x, y)) mask[row * width + col] = 1;
    }
  }
  return mask;
}

function scanline(geom: Geom, width: number, height: number, transform: Affine, mask: Uint8Array) {
  const edges: { x0: number; y0: number; x1: number; y1: number }[] = [];
  const rings = geom.type === "Polygon" ? geom.coordinates : geom.coordinates.flat();
  for (const ring of rings) {
    for (let i = 0; i < ring.length - 1; i++) {
      const a = ring[i];
      const b = ring[i + 1];
      if (a[0] === b[0] && a[1] === b[1]) continue;
      edges.push({ x0: a[0], y0: a[1], x1: b[0], y1: b[1] });
    }
  }
  const xs: number[] = [];
  for (let row = 0; row < height; row++) {
    const y = transform.f + (row + 0.5) * transform.e;
    xs.length = 0;
    for (const edge of edges) {
      if (edge.y0 === edge.y1) continue;
      const ymin = edge.y0 < edge.y1 ? edge.y0 : edge.y1;
      const ymax = edge.y0 < edge.y1 ? edge.y1 : edge.y0;
      if (y < ymin || y >= ymax) continue;
      const t = (y - edge.y0) / (edge.y1 - edge.y0);
      xs.push(edge.x0 + t * (edge.x1 - edge.x0));
    }
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const left = (xs[i] - transform.c) / transform.a - 0.5;
      const right = (xs[i + 1] - transform.c) / transform.a - 0.5;
      let col0 = Math.ceil(left - 1e-9);
      let col1 = Math.floor(right + 1e-9);
      if (col0 < 0) col0 = 0;
      if (col1 >= width) col1 = width - 1;
      for (let col = col0; col <= col1; col++) mask[row * width + col] = 1;
    }
  }
}
