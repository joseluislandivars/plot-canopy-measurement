"use client";

import * as maplibregl from "maplibre-gl";
import { useEffect, useRef } from "react";
import { BASEMAPS, type BasemapId } from "@/components/map/basemaps";
import "maplibre-gl/dist/maplibre-gl.css";

maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");

export type MapImage = {
  url: string;
  coordinates: [[number, number], [number, number], [number, number], [number, number]];
};

type Props = {
  basemap: BasemapId;
  plots: GeoJSON.FeatureCollection | null;
  canopy: GeoJSON.FeatureCollection | null;
  lines: GeoJSON.FeatureCollection | null;
  image: MapImage | null;
  fitKey: string;
  zoom: { dir: 1 | -1; n: number } | null;
  onSelect: (id: string) => void;
};

const empty = (): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features: [] });

export function MapCanvas({ basemap, plots, canopy, lines, image, fitKey, zoom, onSelect }: Props) {
  const node = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const dataRef = useRef({ plots, canopy, lines, image });
  const selectRef = useRef(onSelect);
  const fitted = useRef("");

  useEffect(() => {
    dataRef.current = { plots, canopy, lines, image };
  }, [plots, canopy, lines, image]);

  useEffect(() => {
    selectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    if (!node.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: node.current,
      style: BASEMAPS[basemap],
      center: [-96.34, 30.6],
      zoom: 12,
      attributionControl: { compact: true },
    });
    map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");
    map.on("load", () => applyData(map, dataRef.current, selectRef));
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
    // The map is created once. Basemap changes are handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!map.isStyleLoaded()) {
      map.once("load", () => map.setStyle(BASEMAPS[basemap]));
      return;
    }
    map.setStyle(BASEMAPS[basemap]);
    map.once("style.load", () => applyData(map, dataRef.current, selectRef));
  }, [basemap]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    let cancelled = false;
    const run = () => {
      if (cancelled || !map.isStyleLoaded()) return;
      if (!map.getSource("plots")) applyData(map, { plots, canopy, lines, image }, selectRef);
      else {
        (map.getSource("plots") as maplibregl.GeoJSONSource).setData(plots ?? empty());
        (map.getSource("canopy") as maplibregl.GeoJSONSource).setData(canopy ?? empty());
        (map.getSource("lines") as maplibregl.GeoJSONSource).setData(lines ?? empty());
        syncImage(map, image);
      }
      if (!fitKey || fitted.current === fitKey) return;
      const bounds = boundsOf(plots);
      if (!bounds) return;
      fitted.current = fitKey;
      const wide = window.innerWidth >= 768;
      map.fitBounds(bounds, {
        padding: { top: 72, bottom: wide ? 48 : 300, left: 40, right: wide ? 520 : 40 },
        duration: 500,
        maxZoom: 19,
      });
    };
    if (map.isStyleLoaded()) run();
    else map.once("load", run);
    return () => {
      cancelled = true;
      map.off("load", run);
    };
  }, [plots, canopy, lines, image, fitKey]);

  useEffect(() => {
    if (!zoom || !mapRef.current) return;
    mapRef.current.zoomTo(mapRef.current.getZoom() + zoom.dir, { duration: 200 });
  }, [zoom]);

  return <div ref={node} className="map-root absolute inset-0" data-sheet="open" />;
}

function applyData(
  map: maplibregl.Map,
  data: { plots: GeoJSON.FeatureCollection | null; canopy: GeoJSON.FeatureCollection | null; lines: GeoJSON.FeatureCollection | null; image: MapImage | null },
  selectRef: { current: (id: string) => void },
) {
  if (!map.getSource("plots")) {
    map.addSource("plots", { type: "geojson", data: data.plots ?? empty() });
    map.addSource("canopy", { type: "geojson", data: data.canopy ?? empty() });
    map.addSource("lines", { type: "geojson", data: data.lines ?? empty() });
    map.addLayer({
      id: "canopy-fill",
      type: "fill",
      source: "canopy",
      paint: { "fill-color": "#f5c542", "fill-opacity": 0.28 },
    });
    map.addLayer({
      id: "canopy-line",
      type: "line",
      source: "canopy",
      paint: { "line-color": "#c8960a", "line-width": 1.5 },
    });
    map.addLayer({
      id: "plots-fill",
      type: "fill",
      source: "plots",
      paint: { "fill-color": "#ffffff", "fill-opacity": 0.04 },
    });
    map.addLayer({
      id: "plots-line",
      type: "line",
      source: "plots",
      paint: {
        "line-color": ["case", ["==", ["get", "selected"], 1], "#0071e3", ["==", ["get", "flagged"], 1], "#b45309", "#ffffff"],
        "line-width": ["case", ["==", ["get", "selected"], 1], 3, 1.6],
        "line-dasharray": [2, 1.2],
      },
    });
    map.addLayer({
      id: "length-line",
      type: "line",
      source: "lines",
      paint: { "line-color": "#0071e3", "line-width": 2.5 },
    });
    map.on("click", "plots-fill", (event) => {
      const id = event.features?.[0]?.properties?.id;
      if (id != null) selectRef.current(String(id));
    });
    map.on("mouseenter", "plots-fill", () => {
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", "plots-fill", () => {
      map.getCanvas().style.cursor = "";
    });
  } else {
    (map.getSource("plots") as maplibregl.GeoJSONSource).setData(data.plots ?? empty());
    (map.getSource("canopy") as maplibregl.GeoJSONSource).setData(data.canopy ?? empty());
    (map.getSource("lines") as maplibregl.GeoJSONSource).setData(data.lines ?? empty());
  }
  syncImage(map, data.image);
}

function syncImage(map: maplibregl.Map, image: MapImage | null) {
  if (!map.isStyleLoaded()) return;
  if (map.getLayer("ortho")) map.removeLayer("ortho");
  if (map.getSource("ortho")) map.removeSource("ortho");
  if (!image) return;
  map.addSource("ortho", { type: "image", url: image.url, coordinates: image.coordinates });
  const before = map.getLayer("canopy-fill") ? "canopy-fill" : undefined;
  map.addLayer({ id: "ortho", type: "raster", source: "ortho" }, before);
}

function boundsOf(data: GeoJSON.FeatureCollection | null): [[number, number], [number, number]] | null {
  if (!data?.features.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const visit = (coords: unknown) => {
    if (!Array.isArray(coords)) return;
    if (typeof coords[0] === "number") {
      minX = Math.min(minX, coords[0] as number);
      minY = Math.min(minY, coords[1] as number);
      maxX = Math.max(maxX, coords[0] as number);
      maxY = Math.max(maxY, coords[1] as number);
      return;
    }
    coords.forEach(visit);
  };
  for (const feature of data.features) visit(feature.geometry && "coordinates" in feature.geometry ? feature.geometry.coordinates : null);
  if (!Number.isFinite(minX)) return null;
  return [
    [minX, minY],
    [maxX, maxY],
  ];
}
