import { describe, expect, it } from "vitest";
import type { VenueMapContent } from "@/lib/venue-map-types";
import { reviewMap } from "./mapReview";
import { buildZone, emptyZone } from "./zoneBuilder";

const plan: VenueMapContent = {
  imagePath: null,
  imageWidth: 1600,
  imageHeight: 1000,
  scaleMPerPx: null,
  calibration: null,
  notes: null,
  sections: [],
  elements: [{ id: "st", kind: "STAGE", geometry: { shape: "rect", x: 0.35, y: 0.88, w: 0.3, h: 0.07 }, rotation: 0, label: "Escenario", color: null }],
};

const texts = (c: VenueMapContent) => reviewMap(c).map((i) => `${i.level}: ${i.text}`);

describe("plan review", () => {
  it("an empty plan can't be published", () => {
    expect(reviewMap(plan).some((i) => i.level === "error")).toBe(true);
  });

  it("a zone made from numbers facing the stage is clean", () => {
    const zone = buildZone({ ...emptyZone, name: "Platea", rows: 5, seatsPerRow: 10 }, plan);
    expect(texts({ ...plan, sections: [zone] })).toEqual([]);
  });

  it("flags a seated zone without seats and general admission without capacity", () => {
    const a = { ...buildZone({ ...emptyZone, name: "Vacía" }, plan), seats: [], rows: [] };
    const b = { ...buildZone({ ...emptyZone, kind: "GENERAL_ADMISSION", name: "Cancha" }, plan), capacity: null };
    const issues = reviewMap({ ...plan, sections: [a, b] });
    expect(issues.filter((i) => i.level === "error")).toHaveLength(2);
  });

  it("warns when row A ends up far from the stage", () => {
    const zone = buildZone({ ...emptyZone, name: "Platea", rows: 5, seatsPerRow: 10 }, plan);
    // Turn the rows around without telling the generator: A is now at the back.
    const flipped = { ...zone, seats: zone.seats.map((s) => ({ ...s, y: 1 - s.y })) };
    expect(texts({ ...plan, sections: [flipped] }).some((t) => t.includes("lejos del escenario"))).toBe(true);
  });

  it("doesn't warn when the zone is numbered from the back on purpose", () => {
    const zone = buildZone({ ...emptyZone, name: "Platea", rows: 5, seatsPerRow: 10, rowOrder: "back-to-front" }, plan);
    expect(texts({ ...plan, sections: [zone] })).toEqual([]);
  });

  it("flags duplicate labels, missing rows and gaps", () => {
    const zone = buildZone({ ...emptyZone, name: "Platea", rows: 2, seatsPerRow: 5 }, plan);
    const seats = zone.seats.map((s, i) => (i === 0 ? { ...s, rowLabel: null } : i === 1 ? { ...s, label: zone.seats[2].label } : s)).filter((s) => !(s.rowLabel === "B" && s.number === 3));
    const t = texts({ ...plan, sections: [{ ...zone, seats }] });
    expect(t.some((x) => x.startsWith("error") && x.includes("misma etiqueta"))).toBe(true);
    expect(t.some((x) => x.includes("no tiene fila"))).toBe(true);
    expect(t.some((x) => x.includes("salteados en la fila B"))).toBe(true);
  });

  it("odd/even numbering isn't a gap", () => {
    const zone = buildZone({ ...emptyZone, name: "Platea", rows: 3, seatsPerRow: 9, numbering: "odd-even-center" }, plan);
    expect(texts({ ...plan, sections: [zone] })).toEqual([]);
  });

  it("warns when there's no stage", () => {
    const zone = buildZone({ ...emptyZone, name: "Platea", rows: 2, seatsPerRow: 4 }, { ...plan, elements: [] });
    expect(texts({ ...plan, elements: [], sections: [zone] }).some((t) => t.includes("No hay escenario"))).toBe(true);
  });
});
