# Plot

Plot measures UAV field plots on an RGB orthomosaic and a canopy height model. It reports canopy length, width, area, and cover. The map is the main view. Drop in the plot boundary and the rasters, run the measurement, and download the table.

The measurement runs in the browser. The files are not uploaded. The server only serves this page.

## Run it

```bash
npm install
npm run dev
```

Open http://127.0.0.1:4721. No API key is required. `npm test` runs the unit tests, and `npm run lint` checks the project. Installing the packages also copies MapLibre's map worker into `public/`.

## How to use it

- Choose plot polygons: a GeoJSON file or a zipped shapefile (`.shp`, `.shx`, `.dbf`, and `.prj`).
- Pick the plot id field, or leave Auto. If the file has `row` and `col`, Auto builds ids such as `R01_C02`.
- Add one or more pairs. Each pair is an RGB GeoTIFF and a canopy height model GeoTIFF. An external `.ovr` is optional, and the name should match the raster (`mosaic.tif` and `mosaic.tif.ovr`).
- Type a field name if you want it copied into the results.
- Pick Rice or Peanut, or edit the numbers. Rice is 0.30 m height, 0.5 m buffer, and 7 m search. Peanut is 0.05 m, 1 m, and 7 m.
- Run. The plots, the canopy extent, and the length lines draw on the orthomosaic. Flagged plots are marked in the table.
- Download CSV, Excel, GeoJSON, or a zipped shapefile. Length lines are included when that box is checked. The shapefile zip then also contains `plots_len.shp`.

## Inputs

The RGB mosaic is the grid everything else is read onto. It has to be georeferenced in a projected CRS whose horizontal unit is metres, such as UTM. A geographic mosaic, or one in feet, is refused.

The canopy height model can use the same grid or another CRS. A different CRS is reprojected onto the mosaic, nearest pixel, one plot window at a time. The full raster is not held in memory.

RGB GeoTIFF with red, green, and blue as bands 1–3. A fourth band is used as alpha only when it is tagged as alpha, and only when that window is not all zeros. An unused fourth band does not clear the image.

Plot boundaries are GeoJSON with a CRS name, or a zipped shapefile with a `.prj`. They are reprojected to the mosaic. Original plot interiors that overlap are refused.

## Parameters

| Parameter | Default | What it does |
| --- | --- | --- |
| Minimum height | 0.05 m (Peanut), 0.30 m (Rice) | Canopy height below this is dropped. |
| Buffer | 1 m (Peanut), 0.5 m (Rice) | Extra distance around the plot before the length is fixed. |
| Search length | 7 m | Long-axis search, centered on the plot. |
| Seed inset | 0.1 m | The seed is the plot moved inward by this distance. |
| Bridge radius | 0.03 m | Joins nearby canopy pixels for grouping only. It does not fill gaps in the area. |
| Minimum component | 0.01 m² | Drops a component smaller than this. The seed also has to cover 0.01 m². |

## Method

A pixel is kept when Canopeo calls it vegetation and the canopy height model is at least the minimum height. Canopeo uses the thresholds 0.95, 0.95, and 20. Reflectance stored as 0–1 is scaled to 0–255 first. The same thresholds are used for 8-bit data.

For each plot:

1. Buffer the plot, then stretch the long axis of the minimum rotated rectangle to the search length, about the plot centroid.
2. Keep the original plot. Only the extra search ring is made exclusive of neighboring searches.
3. The seed is the plot inset by 0.1 m. If that inset is empty, the seed is the plot.
4. Candidate pixels are Canopeo vegetation and tall enough, inside the owned region. A 3 cm bridge joins them for connectivity only.
5. Connected components that touch the seed and pass the minimum area are kept.
6. Length and width are the canopy extent on the plot axes. The numbers written out are the geodesic length and width of those segments on WGS84. Area is the kept pixel count times the pixel area. Cover is the Canopeo share of the usable pixels in the owned region.

Large rasters are read from an internal overview, or from an external `.ovr`, in windows. The measurement itself uses the full-resolution mosaic window for each plot. A full-size label raster is not built.

## Status flags

| Flag | When it is set |
| --- | --- |
| `no_canopy` | No component passed the filters. |
| `possible_canopy_clipping` | The canopy extent reaches the end of the search, within about one pixel. |
| `low_valid_fraction` | Less than half of the owned region has usable RGB and height pixels. |
| `outside_mosaic` | That plot's search does not meet the mosaic. |

## Privacy

The boundary and the rasters stay in the browser. Nothing is sent to a server except the files that make up this app.

## Credit

Developed by Jose Luis Landivar Scott.

Plot is a personal project and is not affiliated with or endorsed by Texas A&M AgriLife Research.

How to cite: Landivar Scott, Jose Luis. Plot. 2026.

## License

Plot is licensed under the MIT License. See [LICENSE](LICENSE).
