import { describe, expect, it } from "vitest";
import type { VenueMapContent } from "@/lib/venue-map-types";
import { pointInPolygon } from "./geometry";
import { buildZone, emptyZone, hasAutoOutline, outlineAround, rowCounts, zoneTotal } from "./zoneBuilder";
import { transformSection, translateItems } from "./contentOps";

const plan: VenueMapContent = {
  imagePath: null,
  imageWidth: 1600,
  imageHeight: 1000,
  scaleMPerPx: null,
  calibration: null,
  notes: null,
  sections: [],
  elements: [],
};

describe("zone from numbers", () => {
  it("makes exactly rows × seats, none clipped", () => {
    const s = buildZone({ ...emptyZone, name: "Platea", rows: 10, seatsPerRow: 20 }, plan);
    expect(s.kind).toBe("SEATED");
    expect(s.seats).toHaveLength(200);
    expect(s.rows.map((r) => r.label)).toEqual(["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"]);
    expect(hasAutoOutline(s)).toBe(true);
  });

  it("uses a different count per row", () => {
    const form = { ...emptyZone, rows: 3, seatsPerRowList: [18, 20, 22] };
    expect(rowCounts(form)).toEqual([18, 20, 22]);
    expect(zoneTotal(form)).toBe(60);
    expect(buildZone(form, plan).seats).toHaveLength(60);
  });

  it("keeps every seat inside its outline", () => {
    const s = buildZone({ ...emptyZone, rows: 8, seatsPerRow: 15 }, plan);
    expect(s.seats.every((seat) => pointInPolygon([seat.x, seat.y], s.polygon))).toBe(true);
  });

  it("faces the stage and still fits its outline when turned", () => {
    const withStage: VenueMapContent = {
      ...plan,
      elements: [{ id: "st", kind: "STAGE", geometry: { shape: "rect", x: 0.05, y: 0.4, w: 0.05, h: 0.2 }, rotation: 0, label: "Escenario", color: null }],
    };
    const s = buildZone({ ...emptyZone, rows: 5, seatsPerRow: 12 }, withStage);
    const rotation = (s.generator as { rotation: number }).rotation;
    expect(rotation % 15).toBe(0);
    expect(rotation).not.toBe(0);
    expect(s.seats.every((seat) => pointInPolygon([seat.x, seat.y], s.polygon))).toBe(true);
  });

  it("general admission is a box with its capacity", () => {
    const s = buildZone({ ...emptyZone, kind: "GENERAL_ADMISSION", name: "Cancha", capacity: 800 }, plan);
    expect(s.kind).toBe("GENERAL_ADMISSION");
    expect(s.capacity).toBe(800);
    expect(s.seats).toHaveLength(0);
    expect(s.polygon).toHaveLength(4);
  });

  it("a second zone goes somewhere else", () => {
    const first = buildZone({ ...emptyZone, rows: 4, seatsPerRow: 10 }, plan);
    const second = buildZone({ ...emptyZone, rows: 4, seatsPerRow: 10 }, { ...plan, sections: [first] });
    expect(second.generator?.center).not.toEqual(first.generator?.center);
    expect(second.name).not.toBe(first.name);
  });

  it("outline of an empty set is empty", () => {
    expect(outlineAround([], 0, { width: 100, height: 100 }, 2)).toEqual([]);
  });
});

describe("moving a zone keeps its generator in place", () => {
  it("dragging shifts the generator centre", () => {
    const s = buildZone({ ...emptyZone, rows: 2, seatsPerRow: 4 }, plan);
    const c = translateItems({ ...plan, sections: [s] }, [{ kind: "section", id: s.id }], 0.1, -0.05);
    const [cx, cy] = s.generator!.center as [number, number];
    const [nx, ny] = c.sections[0].generator!.center as [number, number];
    expect(nx).toBeCloseTo(cx + 0.1);
    expect(ny).toBeCloseTo(cy - 0.05);
  });

  it("turning adds to the generator rotation", () => {
    const s = buildZone({ ...emptyZone, rows: 2, seatsPerRow: 4 }, plan);
    const rad = Math.PI / 2;
    const c = transformSection({ ...plan, sections: [s] }, s.id, [Math.cos(rad), Math.sin(rad), -Math.sin(rad), Math.cos(rad), 0, 0]);
    expect(c.sections[0].generator!.rotation).toBeCloseTo(90);
  });
});

describe("placement", () => {
  it("doesn't land on the stage", () => {
    const withStage: VenueMapContent = {
      ...plan,
      elements: [{ id: "st", kind: "STAGE", geometry: { shape: "rect", x: 0.3, y: 0.4, w: 0.4, h: 0.2 }, rotation: 0, label: "Escenario", color: null }],
    };
    const s = buildZone({ ...emptyZone, kind: "GENERAL_ADMISSION", capacity: 200 }, withStage);
    const xs = s.polygon.map((p) => p[0]);
    const ys = s.polygon.map((p) => p[1]);
    const overlaps = Math.min(...xs) < 0.7 && Math.max(...xs) > 0.3 && Math.min(...ys) < 0.6 && Math.max(...ys) > 0.4;
    expect(overlaps).toBe(false);
  });
});
