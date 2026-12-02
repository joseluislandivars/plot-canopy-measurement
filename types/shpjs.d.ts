declare module "shpjs" {
  export type ShpGeometry = {
    type: string;
    coordinates: number[] | number[][] | number[][][] | number[][][][];
  };

  export function parseShp(shp: ArrayBuffer | ArrayBufferView, prj?: string): ShpGeometry[];
  export function parseDbf(dbf: ArrayBuffer | ArrayBufferView, cpg?: string): Record<string, unknown>[];
  export function combine(parts: [ShpGeometry[], Record<string, unknown>[]?]): {
    type: "FeatureCollection";
    features: { type: "Feature"; geometry: ShpGeometry; properties: Record<string, unknown> }[];
  };
}
