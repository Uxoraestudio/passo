import { describe, expect, it } from "vitest";
import { pointInPolygon, bounds } from "./geometry";
import { reviewMap } from "./mapReview";
import { VENUE_TEMPLATES, buildTemplateContent, templateCapacity } from "./venueTemplates";

describe("venue templates", () => {
  for (const t of VENUE_TEMPLATES) {
    it(`${t.name}: builds the zones it promises, inside the plan`, () => {
      const c = buildTemplateContent(t, t.zones);
      expect(c.sections).toHaveLength(t.zones.length);
      const total = c.sections.reduce((a, s) => a + (s.kind === "SEATED" ? s.seats.length : s.capacity ?? 0), 0);
      expect(total).toBe(templateCapacity(t.zones));
      for (const s of c.sections) {
        const b = bounds(s.polygon);
        expect(b.minX).toBeGreaterThanOrEqual(0);
        expect(b.maxX).toBeLessThanOrEqual(1);
        expect(b.minY).toBeGreaterThanOrEqual(0);
        expect(b.maxY).toBeLessThanOrEqual(1);
        expect(s.seats.every((seat) => pointInPolygon([seat.x, seat.y], s.polygon))).toBe(true);
      }
    });

    if (t.zones.length) {
      it(`${t.name}: zones don't overlap and pass the review`, () => {
        const c = buildTemplateContent(t, t.zones);
        const boxes = c.sections.map((s) => bounds(s.polygon));
        for (let i = 0; i < boxes.length; i++)
          for (let j = i + 1; j < boxes.length; j++) {
            const a = boxes[i];
            const b = boxes[j];
            const overlap = a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
            expect(overlap, `${c.sections[i].name} / ${c.sections[j].name}`).toBe(false);
          }
        expect(reviewMap(c).map((i) => i.text)).toEqual([]);
      });
    }
  }
});
