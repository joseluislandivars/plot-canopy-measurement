const US_FOOT = 1200 / 3937;
const FOOT = 0.3048;

export type LinearUnit = "m" | "ft" | "us-ft" | "degree" | "unknown";

export type Crs = {
  epsg: number | null;
  wkt: string | null;
  proj4: string | null;
  unit: LinearUnit;
  geographic: boolean;
};

export function epsgFromText(value: string | null | undefined) {
  if (!value) return null;
  const matches = [...value.matchAll(/AUTHORITY\s*\[\s*"EPSG"\s*,\s*"?(\d+)"?\s*\]/gi)];
  if (matches.length) return Number(matches[matches.length - 1][1]);
  const urn = value.match(/(?:EPSG|epsg)(?::|::)(\d+)/);
  if (urn) return Number(urn[1]);
  // ESRI .prj files carry no AUTHORITY; recognise the common UTM names.
  const utm = /PROJCS\s*\[\s*"(WGS_1984|WGS_84|NAD_1983)_UTM_Zone_(\d{1,2})([NS])"/i.exec(value);
  if (utm) {
    const zone = Number(utm[2]);
    const south = utm[3].toUpperCase() === "S";
    if (zone >= 1 && zone <= 60) {
      if (utm[1].toUpperCase().startsWith("NAD")) return !south && zone <= 23 ? 26900 + zone : null;
      return (south ? 32700 : 32600) + zone;
    }
  }
  return null;
}

export function epsgToProj4(epsg: number | null): string | null {
  if (epsg == null) return null;
  if (epsg === 4326 || epsg === 4269) return "+proj=longlat +datum=WGS84 +no_defs";
  if (epsg === 3857) {
    return "+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null +wktext +no_defs";
  }
  if (epsg >= 32601 && epsg <= 32660) return `+proj=utm +zone=${epsg - 32600} +datum=WGS84 +units=m +no_defs`;
  if (epsg >= 32701 && epsg <= 32760) return `+proj=utm +zone=${epsg - 32700} +south +datum=WGS84 +units=m +no_defs`;
  if (epsg >= 26901 && epsg <= 26923) return `+proj=utm +zone=${epsg - 26900} +datum=NAD83 +units=m +no_defs`;
  return null;
}

function stripOuter(wkt: string, name: string) {
  const upper = wkt.toUpperCase();
  const token = name.toUpperCase();
  const start = upper.indexOf(token);
  if (start < 0) return null;
  const bracket = wkt.indexOf("[", start);
  if (bracket < 0) return null;
  let depth = 0;
  for (let i = bracket; i < wkt.length; i++) {
    if (wkt[i] === "[") depth += 1;
    else if (wkt[i] === "]") {
      depth -= 1;
      if (depth === 0) return wkt.slice(bracket + 1, i);
    }
  }
  return null;
}

function removeBlock(wkt: string, name: string) {
  const start = wkt.toUpperCase().indexOf(name.toUpperCase());
  if (start < 0) return wkt;
  const bracket = wkt.indexOf("[", start);
  if (bracket < 0) return wkt;
  let depth = 0;
  for (let i = bracket; i < wkt.length; i++) {
    if (wkt[i] === "[") depth += 1;
    else if (wkt[i] === "]") {
      depth -= 1;
      if (depth === 0) return wkt.slice(0, start) + wkt.slice(i + 1);
    }
  }
  return wkt;
}

function paramsOf(body: string) {
  const out: Record<string, number> = {};
  const re = /PARAMETER\s*\[\s*"([^"]+)"\s*,\s*([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s*\]/gi;
  for (const match of body.matchAll(re)) out[match[1].toLowerCase().replace(/\s+/g, "_")] = Number(match[2]);
  return out;
}

function datumOf(wkt: string) {
  const upper = wkt.toUpperCase();
  if (upper.includes("NAD27") || upper.includes("NAD_1927") || upper.includes("NORTH_AMERICAN_1927")) return "NAD27";
  if (upper.includes("NAD83") || upper.includes("NAD_1983") || upper.includes("NORTH_AMERICAN_1983")) return "NAD83";
  return "WGS84";
}

export function unitOfProjected(wkt: string): LinearUnit {
  const proj = stripOuter(wkt, "PROJCS");
  const body = proj ?? wkt;
  const withoutGeog = removeBlock(body, "GEOGCS");
  const match = /UNIT\s*\[\s*"([^"]+)"\s*,\s*([+-]?\d+(?:\.\d+)?)\s*\]/i.exec(withoutGeog);
  if (!match) {
    if (/degree/i.test(wkt) && !/PROJCS/i.test(wkt)) return "degree";
    return "m";
  }
  const name = match[1].toLowerCase();
  const value = Number(match[2]);
  if (name.includes("degree") || value < 0.1) return "degree";
  if (name.includes("foot") || name.includes("feet")) return Math.abs(value - US_FOOT) < 1e-6 ? "us-ft" : "ft";
  if (Math.abs(value - US_FOOT) < 1e-7) return "us-ft";
  if (Math.abs(value - FOOT) < 1e-6) return "ft";
  return "m";
}

export function wktToProj4(wkt: string | null): string | null {
  if (!wkt) return null;
  const epsg = epsgFromText(wkt);
  const known = epsgToProj4(epsg);
  if (known) return known;
  const proj = stripOuter(wkt, "PROJCS");
  if (!proj) {
    if (/GEOGCS/i.test(wkt)) return "+proj=longlat +datum=WGS84 +no_defs";
    return null;
  }
  const params = paramsOf(proj);
  const datum = datumOf(wkt);
  const datumStr = datum === "NAD83" ? "+datum=NAD83" : datum === "NAD27" ? "+datum=NAD27" : "+datum=WGS84";
  const unit = unitOfProjected(wkt);
  const units = unit === "ft" ? "+units=ft" : unit === "us-ft" ? "+units=us-ft" : "+units=m";
  const lon = params.central_meridian ?? params.longitude_of_origin ?? params.lon_0;
  const lat = params.latitude_of_origin ?? params.lat_0 ?? 0;
  const k = params.scale_factor ?? params.scale_factor_at_natural_origin ?? 1;
  const x0 = params.false_easting ?? 0;
  const y0 = params.false_northing ?? 0;
  const upper = proj.toUpperCase();
  if (upper.includes("TRANSVERSE_MERCATOR") && lon != null) {
    return `+proj=tmerc +lat_0=${lat} +lon_0=${lon} +k=${k} +x_0=${x0} +y_0=${y0} ${datumStr} ${units} +no_defs`;
  }
  const lat1 = params.standard_parallel_1;
  const lat2 = params.standard_parallel_2 ?? lat1;
  if (upper.includes("LAMBERT") && lon != null && lat1 != null) {
    return `+proj=lcc +lat_1=${lat1} +lat_2=${lat2} +lat_0=${lat} +lon_0=${lon} +x_0=${x0} +y_0=${y0} ${datumStr} ${units} +no_defs`;
  }
  return null;
}

export function crsFromParts(epsg: number | null, wkt: string | null, unitHint?: LinearUnit): Crs {
  const knownEpsg = epsg === 0 || epsg === 32767 ? null : epsg;
  const unit = unitHint ?? (wkt ? unitOfProjected(wkt) : knownEpsg === 4326 || knownEpsg === 4269 ? "degree" : "m");
  const geographic = unit === "degree" || knownEpsg === 4326 || knownEpsg === 4269;
  return {
    epsg: knownEpsg,
    wkt,
    proj4: wktToProj4(wkt) ?? epsgToProj4(knownEpsg),
    unit: geographic ? "degree" : unit,
    geographic,
  };
}

export function sameCrs(a: Crs, b: Crs) {
  if (a.epsg != null && b.epsg != null) return a.epsg === b.epsg;
  if (a.proj4 && b.proj4 && a.proj4 === b.proj4) return true;
  if (a.wkt && b.wkt) return a.wkt.replace(/\s+/g, "").toUpperCase() === b.wkt.replace(/\s+/g, "").toUpperCase();
  return false;
}

export function mosaicCrsError(crs: Crs) {
  if (!crs.proj4 && crs.epsg == null && !crs.wkt) return "The RGB mosaic must be georeferenced.";
  if (crs.geographic) {
    return "The RGB mosaic uses geographic coordinates. Reproject it to a metre CRS such as UTM and try again.";
  }
  if (crs.unit === "ft" || crs.unit === "us-ft") {
    return "The mosaic horizontal unit is not metres. Reproject it to metres and try again.";
  }
  if (!crs.proj4) return "This coordinate system cannot be used. Use a projected CRS in metres.";
  return null;
}

export function utmWkt(epsg: number) {
  const zone = epsg >= 32701 ? epsg - 32700 : epsg >= 32601 ? epsg - 32600 : epsg - 26900;
  const south = epsg >= 32701 && epsg <= 32760;
  const datum = epsg >= 26901 && epsg <= 26923 ? "NAD83" : "WGS 84";
  const meridian = -183 + zone * 6;
  const northing = south ? 10000000 : 0;
  return `PROJCS["EPSG:${epsg}",GEOGCS["${datum}",DATUM["${datum}",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",${meridian}],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",${northing}],UNIT["metre",1],AUTHORITY["EPSG","${epsg}"]]`;
}

export function prjText(crs: Crs) {
  if (crs.wkt && /PROJCS|GEOGCS/i.test(crs.wkt)) return crs.wkt;
  if (crs.epsg != null && ((crs.epsg >= 32601 && crs.epsg <= 32660) || (crs.epsg >= 32701 && crs.epsg <= 32760) || (crs.epsg >= 26901 && crs.epsg <= 26923))) {
    return utmWkt(crs.epsg);
  }
  if (crs.epsg != null) return `EPSG:${crs.epsg}`;
  return 'LOCAL_CS["Unknown"]';
}
