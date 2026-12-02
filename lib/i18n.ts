export type Locale = "en" | "es";

const STORAGE_KEY = "plot-locale";
let locale: Locale | null = null;
const listeners = new Set<() => void>();

export function getLocale(): Locale {
  if (locale) return locale;
  if (typeof window === "undefined") return "en";
  locale = window.localStorage.getItem(STORAGE_KEY) === "es" ? "es" : "en";
  return locale;
}

export function setLocale(next: Locale) {
  locale = next;
  if (typeof window !== "undefined") window.localStorage.setItem(STORAGE_KEY, next);
  for (const listener of listeners) listener();
}

export function subscribeLocale(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** English source text to Latin American Spanish. The product name stays Plot. */
export const ES: Record<string, string> = {
  Language: "Idioma",
  "Measure canopy length, width, area, and cover.": "Mide largo, ancho, área y cobertura del dosel.",
  "Files stay in this browser.": "Los archivos se quedan en este navegador.",
  "Measure canopy length, width, area, and cover from a local orthomosaic and canopy height model. Files stay in this browser.":
    "Mide largo, ancho, área y cobertura del dosel con un ortomosaico y un modelo de altura locales. Los archivos se quedan en este navegador.",
  Plots: "Parcelas",
  "GeoJSON or a zipped shapefile. Row and column become ids such as R01_C02 when they are present.":
    "GeoJSON o un shapefile comprimido. Si hay hilera y columna, el id queda como R01_C02.",
  "{n} plots": "{n} parcelas",
  "Plot id": "Id de parcela",
  Auto: "Auto",
  Imagery: "Imágenes",
  "Pair {k}": "Par {k}",
  "RGB mosaic": "Mosaico RGB",
  "GeoTIFF. An external .ovr is optional.": "GeoTIFF. Un .ovr externo es opcional.",
  "RGB overview": "Vista del mosaico",
  Optional: "Opcional",
  "Canopy height model": "Modelo de altura del dosel",
  GeoTIFF: "GeoTIFF",
  "CHM overview": "Vista del modelo de altura",
  "Add a pair": "Agregar un par",
  Remove: "Quitar",
  Choose: "Elegir",
  Settings: "Ajustes",
  Preset: "Preajuste",
  Rice: "Arroz",
  Peanut: "Cacahuate",
  Custom: "Personalizado",
  "Minimum height (m)": "Altura mínima (m)",
  "Pixels at or above this height are kept.": "Se conservan los píxeles con esta altura o más.",
  "Buffer (m)": "Buffer (m)",
  "Extra distance around each plot before the length search.": "Distancia extra alrededor de cada parcela antes de buscar el largo.",
  "Search length (m)": "Largo de búsqueda (m)",
  "Long-axis distance centered on the plot.": "Distancia en el eje largo, centrada en la parcela.",
  Advanced: "Avanzado",
  "Seed inset (m)": "Margen de la semilla (m)",
  "How far inside the plot the seed sits.": "Qué tan adentro de la parcela queda la semilla.",
  "Bridge radius (m)": "Radio de puente (m)",
  "Joins nearby canopy pixels for grouping only.": "Une píxeles cercanos solo para agruparlos.",
  "Minimum component (m²)": "Componente mínimo (m²)",
  "Drops pieces smaller than this area.": "Descarta piezas más chicas que esta área.",
  "Field name": "Nombre del campo",
  "Optional label copied into the results.": "Etiqueta opcional que se copia en los resultados.",
  "Include length lines": "Incluir líneas de largo",
  Measure: "Medir",
  Measuring: "Midiendo",
  Clear: "Limpiar",
  Results: "Resultados",
  Downloads: "Descargas",
  CSV: "CSV",
  Excel: "Excel",
  GeoJSON: "GeoJSON",
  Shapefile: "Shapefile",
  "No measurements yet.": "Aún no hay mediciones.",
  "All pairs": "Todos los pares",
  Length: "Largo",
  Width: "Ancho",
  Area: "Área",
  Cover: "Cobertura",
  Flags: "Avisos",
  Mosaic: "Mosaico",
  "Zoom in": "Acercar",
  "Zoom out": "Alejar",
  "Map style": "Estilo del mapa",
  Satellite: "Satélite",
  None: "Ninguno",
  Canopy: "Dosel",
  Help: "Ayuda",
  Close: "Cerrar",
  Method: "Método",
  "A pixel is canopy when Canopeo marks vegetation and the height is at least the minimum.":
    "Un píxel es dosel cuando Canopeo lo marca como vegetación y la altura alcanza el mínimo.",
  "The plot interior is always kept. Only the extra search ring is kept clear of neighbors.":
    "El interior de la parcela siempre se conserva. Solo el anillo extra de búsqueda se separa de las parcelas vecinas.",
  "Length and width follow the plot axes. The reported distances are geodesic metres on WGS84.":
    "El largo y el ancho siguen los ejes de la parcela. Las distancias son metros geodésicos en WGS84.",
  "Area is the canopy pixel count times the pixel area. Cover is the vegetation share of the usable pixels.":
    "El área es el número de píxeles de dosel por el área del píxel. La cobertura es la parte de vegetación entre los píxeles útiles.",
  "The mosaic must use a projected CRS in metres. A geographic mosaic is refused.":
    "El mosaico tiene que usar un CRS proyectado en metros. Un mosaico en grados se rechaza.",
  "A height model in another CRS is sampled onto the mosaic grid.":
    "Un modelo de altura en otro CRS se muestrea sobre la cuadrícula del mosaico.",
  "Rice is 0.30 m height, 0.5 m buffer, and 7 m search. Peanut is 0.05 m, 1 m, and 7 m.":
    "Arroz usa 0,30 m de altura, 0,5 m de buffer y 7 m de búsqueda. Cacahuate usa 0,05 m, 1 m y 7 m.",
  "No canopy means nothing passed the filters.": "Sin dosel quiere decir que nada pasó los filtros.",
  "May be clipped means the canopy reaches the end of the search.": "Posible recorte quiere decir que el dosel llega al final de la búsqueda.",
  "Low valid data means less than half of the search has usable pixels.": "Pocos datos válidos quiere decir que menos de la mitad de la búsqueda tiene píxeles útiles.",
  "Outside the mosaic means the search missed the image.": "Fuera del mosaico quiere decir que la búsqueda no tocó la imagen.",
  "Personal project. Not an official Texas A&M AgriLife Research product.":
    "Proyecto personal. No es un producto oficial de Texas A&M AgriLife Research.",
  "Developed by Jose Luis Landivar Scott.": "Desarrollado por Jose Luis Landivar Scott.",
  "Median length {m} m": "Largo mediano {m} m",
  "Opening the files": "Abriendo los archivos",
  "Checking the plots": "Revisando las parcelas",
  "Reading the mosaic": "Leyendo el mosaico",
  "Reading the height model": "Leyendo el modelo de altura",
  "Pair {k} of {pairs}, plot {i} of {n}": "Par {k} de {pairs}, parcela {i} de {n}",
  "No canopy": "Sin dosel",
  "May be clipped": "Posible recorte",
  "Low valid data": "Pocos datos válidos",
  "Outside the mosaic": "Fuera del mosaico",
  "Provide a GeoJSON file or a zipped shapefile (.zip).": "Usa un GeoJSON o un shapefile comprimido (.zip).",
  "No plots in the boundary file.": "El archivo de límites no tiene parcelas.",
  "Plot boundary has no coordinate system. Save it with a CRS and try again.":
    "Los límites no tienen sistema de coordenadas. Guárdalos con un CRS e inténtalo de nuevo.",
  "Boundaries must be valid nonempty polygons.": "Los límites tienen que ser polígonos válidos y no vacíos.",
  "Could not read the shapefile archive.": "No se pudo leer el archivo comprimido del shapefile.",
  "No .shp file was found in the archive.": "No se encontró un .shp dentro del archivo.",
  "The archive contains more than one shapefile. Zip only one.": "El archivo tiene más de un shapefile. Comprime solo uno.",
  "The shapefile is missing a .prj file, so its CRS is unknown.": "Al shapefile le falta el .prj, así que no se conoce el CRS.",
  "The shapefile is incomplete. It needs a .shp, .shx, .dbf, and .prj.": "El shapefile está incompleto. Necesita .shp, .shx, .dbf y .prj.",
  "Plot identifiers must be unique and nonempty.": "Los identificadores de parcela tienen que ser únicos y no vacíos.",
  "That ID field does not exist.": "Ese campo de id no existe.",
  "The RGB mosaic must be georeferenced.": "El mosaico RGB tiene que estar georreferenciado.",
  "The RGB mosaic uses geographic coordinates. Reproject it to a metre CRS such as UTM and try again.":
    "El mosaico RGB está en coordenadas geográficas. Reproyectalo a un CRS en metros, como UTM, e inténtalo de nuevo.",
  "The mosaic horizontal unit is not metres. Reproject it to metres and try again.":
    "La unidad horizontal del mosaico no es el metro. Reproyectalo a metros e inténtalo de nuevo.",
  "The canopy height model must be georeferenced and have at least one band.":
    "El modelo de altura del dosel tiene que estar georreferenciado y tener al menos una banda.",
  "RGB mosaics need at least 3 bands.": "El mosaico RGB necesita al menos 3 bandas.",
  "The mosaic pixel size is invalid.": "El tamaño de píxel del mosaico no es válido.",
  "This imagery is too fine for the bridge radius.": "Esta imagen es demasiado fina para el radio de puente.",
  "No plot search region overlaps the RGB mosaic.": "Ninguna zona de búsqueda cae sobre el mosaico RGB.",
  "Original plot interiors overlap. Correct them before measuring.": "Los interiores de las parcelas se traslapan. Corrígelos antes de medir.",
  "At most 65534 plots can be measured in one file.": "Se pueden medir como máximo 65534 parcelas en un archivo.",
  "Minimum height must be a positive number of metres.": "La altura mínima tiene que ser un número de metros mayor que cero.",
  "Buffer must be zero or greater, in metres.": "El buffer tiene que ser cero o más, en metros.",
  "Search length must be a positive number of metres.": "El largo de búsqueda tiene que ser un número de metros mayor que cero.",
  "Seed inset must be zero or greater, in metres.": "El margen de la semilla tiene que ser cero o más, en metros.",
  "Bridge radius must be zero or greater, in metres.": "El radio de puente tiene que ser cero o más, en metros.",
  "Minimum component area must be a positive number of square metres.": "El área mínima del componente tiene que ser un número de metros cuadrados mayor que cero.",
  "Search region has zero length.": "La zona de búsqueda tiene largo cero.",
  "The run failed.": "La medición falló.",
  "Each pair needs an RGB mosaic and a canopy height model.": "Cada par necesita un mosaico RGB y un modelo de altura del dosel.",
  "Choose plots and one RGB mosaic with a canopy height model.": "Elige las parcelas y un mosaico RGB con su modelo de altura.",
  "This coordinate system cannot be used. Use a projected CRS in metres.": "Este sistema de coordenadas no se puede usar. Usa un CRS proyectado en metros.",
  "The canopy height model could not be aligned to the mosaic. Use the same CRS or a CRS this app can reproject.":
    "No se pudo alinear el modelo de altura con el mosaico. Usa el mismo CRS u otro que esta app pueda reproyectar.",
  "The raster could not be read.": "No se pudo leer el ráster.",
  "A plot window is too large to read. Use coarser imagery or a shorter search.":
    "La ventana de una parcela es demasiado grande. Usa una imagen más gruesa o una búsqueda más corta.",
  "This coordinate system cannot be shown on the map. Downloads keep the mosaic coordinates.":
    "Este sistema de coordenadas no se puede mostrar en el mapa. Las descargas conservan las coordenadas del mosaico.",
};

export function translate(localeId: Locale, text: string) {
  if (localeId === "es") return ES[text] ?? text;
  return text;
}

export function fill(localeId: Locale, template: string, values: Record<string, string | number>) {
  return translate(localeId, template).replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));
}

export const FLAG_LABEL: Record<string, string> = {
  no_canopy: "No canopy",
  possible_canopy_clipping: "May be clipped",
  low_valid_fraction: "Low valid data",
  outside_mosaic: "Outside the mosaic",
};
