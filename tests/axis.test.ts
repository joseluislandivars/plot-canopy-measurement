import { describe, expect, it } from "vitest";
import { axisOf, minimumRotatedRectangle, projectExtent, setSearchLength } from "@/lib/axis";
import { bboxOf, type Geom } from "@/lib/geometry";

function rect(west: number, south: number, east: number, north: number): Geom {
  return { type: "Polygon", coordinates: [[[west, north], [east, north], [east, south], [west, south], [west, north]]] };
}

describe("plot axes", () => {
  it("uses the long side of an east-west rectangle", () => {
    const axis = axisOf(rect(0, 0, 10, 2));
    expect(axis.u[0]).toBeCloseTo(1, 6);
    expect(axis.u[1]).toBeCloseTo(0, 6);
    expect(axis.v[0]).toBeCloseTo(0, 6);
    expect(axis.v[1]).toBeCloseTo(1, 6);
  });

  it("points a north-south rectangle upward", () => {
    const axis = axisOf(rect(0, 0, 2, 10));
    expect(axis.u[0]).toBeCloseTo(0, 6);
    expect(axis.u[1]).toBeCloseTo(1, 6);
  });

  it("measures extent along those axes", () => {
    const axis = axisOf(rect(0, 0, 10, 2));
    const span = projectExtent(
      [
        [1, 0],
        [4, 2],
      ],
      [0, 0],
      axis,
    );
    expect(span.length).toBeCloseTo(3, 6);
    expect(span.width).toBeCloseTo(2, 6);
  });

  it("stretches only the long axis about the centroid", () => {
    const geom = rect(0, 0, 4, 2);
    const stretched = setSearchLength(geom, [1, 0], 8);
    const box = bboxOf(stretched);
    expect(box[2] - box[0]).toBeCloseTo(8, 6);
    expect(box[3] - box[1]).toBeCloseTo(2, 6);
    expect((box[0] + box[2]) / 2).toBeCloseTo(2, 6);
    expect((box[1] + box[3]) / 2).toBeCloseTo(1, 6);
  });

  it("returns the rectangle itself as the minimum rotated rectangle", () => {
    const corners = minimumRotatedRectangle([
      [0, 0],
      [6, 0],
      [6, 2],
      [0, 2],
    ]);
    const xs = corners.map((point) => point[0]);
    const ys = corners.map((point) => point[1]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(6, 6);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(2, 6);
  });
});
