import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { epsgFromText } from "@/lib/crs";
import { loadBoundary } from "@/lib/plots";

const ESRI_UTM14 =
  'PROJCS["WGS_1984_UTM_Zone_14N",GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",500000.0],PARAMETER["False_Northing",0.0],PARAMETER["Central_Meridian",-99.0],PARAMETER["Scale_Factor",0.9996],PARAMETER["Latitude_Of_Origin",0.0],UNIT["Meter",1.0]]';

/** Minimal polygon shapefile: one ring per record, one character field "name". */
function polygonShapefile(rings: [number, number][][], names: string[]) {
  const records = rings.map((ring) => {
    const bytes = new ArrayBuffer(44 + 4 + ring.length * 16);
    const view = new DataView(bytes);
    const xs = ring.map((p) => p[0]);
    const ys = ring.map((p) => p[1]);
    view.setInt32(0, 5, true);
    [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].forEach((v, i) => view.setFloat64(4 + i * 8, v, true));
    view.setInt32(36, 1, true);
    view.setInt32(40, ring.length, true);
    view.setInt32(44, 0, true);
    ring.forEach((p, i) => {
      view.setFloat64(48 + i * 16, p[0], true);
      view.setFloat64(56 + i * 16, p[1], true);
    });
    return new Uint8Array(bytes);
  });
  const all = rings.flat();
  const box = [Math.min(...all.map((p) => p[0])), Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[0])), Math.max(...all.map((p) => p[1]))];
  const header = (lengthBytes: number) => {
    const bytes = new ArrayBuffer(100);
    const view = new DataView(bytes);
    view.setInt32(0, 9994, false);
    view.setInt32(24, lengthBytes / 2, false);
    view.setInt32(28, 1000, true);
    view.setInt32(32, 5, true);
    box.forEach((v, i) => view.setFloat64(36 + i * 8, v, true));
    return new Uint8Array(bytes);
  };
  const shpLength = 100 + records.reduce((sum, r) => sum + 8 + r.length, 0);
  const shp = new Uint8Array(shpLength);
  const shx = new Uint8Array(100 + records.length * 8);
  shp.set(header(shpLength));
  shx.set(header(shx.length));
  let offset = 100;
  records.forEach((record, index) => {
    const view = new DataView(shp.buffer, offset, 8);
    view.setInt32(0, index + 1, false);
    view.setInt32(4, record.length / 2, false);
    new DataView(shx.buffer, 100 + index * 8, 8).setInt32(0, offset / 2, false);
    new DataView(shx.buffer, 100 + index * 8, 8).setInt32(4, record.length / 2, false);
    shp.set(record, offset + 8);
    offset += 8 + record.length;
  });
  const fieldLength = 20;
  const recordSize = 1 + fieldLength;
  const dbf = new Uint8Array(32 + 32 + 1 + names.length * recordSize + 1);
  const dview = new DataView(dbf.buffer);
  dbf[0] = 3;
  dview.setUint32(4, names.length, true);
  dview.setUint16(8, 32 + 32 + 1, true);
  dview.setUint16(10, recordSize, true);
  dbf.set(new TextEncoder().encode("name"), 32);
  dbf[32 + 11] = "C".charCodeAt(0);
  dbf[32 + 16] = fieldLength;
  dbf[64] = 0x0d;
  names.forEach((name, index) => {
    const start = 65 + index * recordSize;
    dbf[start] = 0x20;
    const text = new TextEncoder().encode(name.padEnd(fieldLength, " "));
    dbf.set(text.slice(0, fieldLength), start + 1);
  });
  dbf[dbf.length - 1] = 0x1a;
  return { shp, shx, dbf };
}

function rect(x: number, y: number, w: number, h: number): [number, number][] {
  return [
    [x, y],
    [x, y + h],
    [x + w, y + h],
    [x + w, y],
    [x, y],
  ];
}

describe("boundary files", () => {
  it("reads a zipped shapefile in a folder with macOS junk, an ESRI .prj, and a .cpg", async () => {
    const { shp, shx, dbf } = polygonShapefile([rect(641750, 3073500, 6, 2), rect(641760, 3073500, 6, 2)], ["Alpha", "Maní"]);
    const zip = new JSZip();
    zip.folder("Shapefile");
    zip.file("Shapefile/plot_boundary.shp", shp);
    zip.file("Shapefile/plot_boundary.shx", shx);
    zip.file("Shapefile/plot_boundary.dbf", dbf);
    zip.file("Shapefile/plot_boundary.prj", ESRI_UTM14);
    zip.file("Shapefile/plot_boundary.cpg", "UTF-8");
    zip.file("Shapefile/plot_boundary.qmd", "<qgis/>");
    zip.file("__MACOSX/Shapefile/._plot_boundary.shp", "junk");
    const bytes = await zip.generateAsync({ type: "arraybuffer" });
    const loaded = await loadBoundary("Shapefile.zip", bytes);
    expect(loaded.features).toHaveLength(2);
    expect(loaded.crs.epsg).toBe(32614);
    expect(loaded.crs.unit).toBe("m");
    expect(loaded.features[1].properties.name).toBe("Maní");
  });

  it("treats CRS84 and crs-less GeoJSON as WGS84 longitude and latitude", async () => {
    const feature = { type: "Feature", properties: { id: 1 }, geometry: { type: "Polygon", coordinates: [rect(-97.5613, 27.7787, 0.00006, 0.00002)] } };
    const named = { type: "FeatureCollection", crs: { type: "name", properties: { name: "urn:ogc:def:crs:OGC:1.3:CRS84" } }, features: [feature] };
    const bare = { type: "FeatureCollection", features: [feature] };
    for (const doc of [named, bare]) {
      const loaded = await loadBoundary("plots.geojson", new TextEncoder().encode(JSON.stringify(doc)).buffer as ArrayBuffer);
      expect(loaded.crs.epsg).toBe(4326);
      expect(loaded.crs.proj4).toContain("longlat");
    }
  });

  it("refuses crs-less GeoJSON whose coordinates are not longitude and latitude", async () => {
    const doc = { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [rect(641750, 3073500, 6, 2)] } }] };
    await expect(loadBoundary("plots.geojson", new TextEncoder().encode(JSON.stringify(doc)).buffer as ArrayBuffer)).rejects.toThrow(/coordinate system/);
  });

  it("recognises ESRI UTM names", () => {
    expect(epsgFromText(ESRI_UTM14)).toBe(32614);
    expect(epsgFromText('PROJCS["WGS_1984_UTM_Zone_19S",GEOGCS["x"]]')).toBe(32719);
    expect(epsgFromText('PROJCS["NAD_1983_UTM_Zone_15N",GEOGCS["x"]]')).toBe(26915);
  });
});
