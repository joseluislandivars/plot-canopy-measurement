import JSZip from "jszip";
import { combine, parseDbf, parseShp } from "shpjs";
import { crsFromParts, epsgFromText, type Crs } from "@/lib/crs";
import { PlotError } from "@/lib/errors";
import { asGeom, bboxOf, isEmptyGeom, isValidGeom, type Geom } from "@/lib/geometry";
import type { Scalar } from "@/lib/measure";

export type PlotFeature = {
  properties: Record<string, Scalar>;
  geometry: Geom;
};

const ID_FIELDS = ["plot_id", "Plot", "PLOT_ID", "id_label", "id", "ID", "fid", "FID", "name", "Name"];

export async function loadBoundary(filename: string, bytes: ArrayBuffer): Promise<{ features: PlotFeature[]; crs: Crs }> {
  const suffix = filename.toLowerCase().split(".").pop() ?? "";
  if (suffix === "geojson" || suffix === "json") return loadGeoJSON(bytes);
  if (suffix === "zip") return loadShapefile(bytes);
  throw new PlotError("Provide a GeoJSON file or a zipped shapefile (.zip).");
}

export function identifyPlots(features: PlotFeature[], idField: string | null) {
  if (idField) {
    if (!features.every((feature) => idField in feature.properties)) {
      throw new PlotError("That ID field does not exist.");
    }
    const ids = features.map((feature) => String(feature.properties[idField] ?? ""));
    requireUnique(ids);
    return ids.map((id) => id.trim());
  }
  const fromRow = rowColIds(features);
  if (fromRow) return fromRow;
  for (const name of ID_FIELDS) {
    if (!features.every((feature) => name in feature.properties)) continue;
    const ids = features.map((feature) => String(feature.properties[name] ?? ""));
    try {
      requireUnique(ids);
    } catch {
      continue;
    }
    return ids.map((id) => id.trim());
  }
  return features.map((_, index) => `P${String(index + 1).padStart(3, "0")}`);
}

export function propertyNames(features: PlotFeature[]) {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const feature of features) {
    for (const name of Object.keys(feature.properties)) {
      if (seen.has(name)) continue;
      seen.add(name);
      names.push(name);
    }
  }
  return names;
}

export function positiveInt(value: Scalar | undefined) {
  if (typeof value === "boolean" || value == null) return null;
  const number = typeof value === "number" ? value : Number(String(value).trim());
  if (!Number.isFinite(number) || number <= 0 || number % 1 !== 0) return null;
  return number;
}

async function loadGeoJSON(bytes: ArrayBuffer) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new PlotError("Provide a GeoJSON file or a zipped shapefile (.zip).");
  }
  const record = parsed as { type?: string; crs?: { properties?: { name?: string } }; features?: unknown[]; geometry?: unknown; properties?: unknown };
  const raw = record.type === "FeatureCollection" ? record.features ?? [] : record.type === "Feature" ? [record] : record.type === "Polygon" || record.type === "MultiPolygon" ? [{ type: "Feature", geometry: record, properties: {} }] : [];
  const features = raw.map((item) => featureFrom(item as { geometry?: unknown; properties?: unknown }));
  if (!features.length) throw new PlotError("No plots in the boundary file.");
  const crs = crsFromGeoJSON(record, features);
  if (!crs?.proj4) throw new PlotError("Plot boundary has no coordinate system. Save it with a CRS and try again.");
  return { features, crs };
}

function crsFromGeoJSON(record: { crs?: { properties?: { name?: string } } }, features: PlotFeature[]) {
  const name = record.crs?.properties?.name;
  // RFC 7946: a GeoJSON without a crs member is WGS84 longitude/latitude (CRS84).
  if (!name) return features.every((feature) => looksLonLat(feature.geometry)) ? crsFromParts(4326, null) : null;
  if (/CRS:?84\b|OGC:(?:1\.3:)?CRS84/i.test(name)) return crsFromParts(4326, null);
  return crsFromParts(epsgFromText(name), name);
}

function looksLonLat(geometry: Geom) {
  const [minX, minY, maxX, maxY] = bboxOf(geometry);
  return minX >= -180 && maxX <= 180 && minY >= -90 && maxY <= 90;
}

async function loadShapefile(bytes: ArrayBuffer) {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new PlotError("Could not read the shapefile archive.");
  }
  const names = Object.keys(zip.files).filter((name) => !zip.files[name].dir && !isJunk(name));
  const shpNames = names.filter((name) => name.toLowerCase().endsWith(".shp"));
  if (!shpNames.length) throw new PlotError("No .shp file was found in the archive.");
  if (shpNames.length > 1) throw new PlotError("The archive contains more than one shapefile. Zip only one.");
  const shpName = shpNames[0];
  const stem = shpName.slice(0, -4);
  const shx = findSibling(names, stem, "shx");
  const dbf = findSibling(names, stem, "dbf");
  const prj = findSibling(names, stem, "prj");
  const cpg = findSibling(names, stem, "cpg");
  if (!prj) throw new PlotError("The shapefile is missing a .prj file, so its CRS is unknown.");
  if (!shx || !dbf) throw new PlotError("The shapefile is incomplete. It needs a .shp, .shx, .dbf, and .prj.");
  const prjText = await zip.files[prj].async("text");
  const crs = crsFromParts(epsgFromText(prjText), prjText);
  if (!crs.proj4 && crs.epsg == null) throw new PlotError("This coordinate system cannot be used. Use a projected CRS in metres.");
  const shpBytes = await zip.files[shpName].async("arraybuffer");
  const dbfBytes = await zip.files[dbf].async("arraybuffer");
  const cpgText = cpg ? await zip.files[cpg].async("text") : undefined;
  const geometries = parseShp(shpBytes);
  const table = parseDbf(dbfBytes, cpgText);
  const collection = combine([geometries, table]);
  const features = collection.features.map((feature) => featureFrom(feature));
  if (!features.length) throw new PlotError("No plots in the boundary file.");
  return { features, crs };
}

function findSibling(names: string[], stem: string, suffix: string) {
  const wanted = `${stem}.${suffix}`.toLowerCase();
  return names.find((name) => name.toLowerCase() === wanted);
}

function isJunk(path: string) {
  const name = path.split("/").pop() ?? path;
  return name.startsWith(".") || name.startsWith("._") || path.startsWith("__MACOSX/") || path.includes("/__MACOSX/");
}

function featureFrom(feature: { geometry?: unknown; properties?: unknown }): PlotFeature {
  const geometry = asGeom(feature.geometry as { type?: string; coordinates?: unknown } | null);
  if (isEmptyGeom(geometry) || !isValidGeom(geometry)) throw new PlotError("Boundaries must be valid nonempty polygons.");
  const properties: Record<string, Scalar> = {};
  const source = feature.properties && typeof feature.properties === "object" ? (feature.properties as Record<string, unknown>) : {};
  for (const [key, value] of Object.entries(source)) {
    if (value == null) properties[key] = null;
    else if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") properties[key] = value;
  }
  return { geometry, properties };
}

function rowColIds(features: PlotFeature[]) {
  if (!features.length || !features.every((feature) => "row" in feature.properties && "col" in feature.properties)) return null;
  const ids: string[] = [];
  for (const feature of features) {
    const row = positiveInt(feature.properties.row);
    const col = positiveInt(feature.properties.col);
    if (row == null || col == null) return null;
    ids.push(`R${String(row).padStart(2, "0")}_C${String(col).padStart(2, "0")}`);
  }
  try {
    requireUnique(ids);
  } catch {
    return null;
  }
  return ids;
}

function requireUnique(ids: string[]) {
  const seen = new Set<string>();
  for (const id of ids) {
    const text = id.trim();
    if (!text || seen.has(text)) throw new PlotError("Plot identifiers must be unique and nonempty.");
    seen.add(text);
  }
}
