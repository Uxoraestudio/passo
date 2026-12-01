import type { Point, Seat, Section, VenueMapContent } from "@/lib/venue-map-types";
import { bounds, centroid, clamp01, type Size } from "./geometry";
import { GENERATOR_LIMITS, generateSeats, rotationTowards, seatRadiusPx, type GeneratorParams, type RowLabelStyle, type RowOrder, type SeatNumbering } from "./seatGenerator";
import { SECTION_COLORS, nextSectionName } from "./contentOps";

// «Nueva zona»: a zone made from numbers (rows × seats) instead of a drawn
// outline. The block is placed on the plan already generated, unclipped, with
// an outline that hugs its seats; dragging, rotating or regenerating keeps
// the outline fitted (generator.autoOutline).

export type ZoneForm = {
  name: string;
  shortLabel: string;
  kind: "SEATED" | "GENERAL_ADMISSION";
  /** General admission only. */
  capacity: number;
  rows: number;
  /** Same number of seats in every row… */
  seatsPerRow: number;
  /** …or one per row (front row first); null = all the same. */
  seatsPerRowList: number[] | null;
  rowLabels: RowLabelStyle;
  rowStart: string;
  rowOrder: RowOrder;
  numbering: SeatNumbering;
  seatStart: number;
  /** Seat numbers after which an aisle opens. */
  aisles: number[];
  prefix: string;
};

export const emptyZone: ZoneForm = {
  name: "",
  shortLabel: "",
  kind: "SEATED",
  capacity: 100,
  rows: 10,
  seatsPerRow: 20,
  seatsPerRowList: null,
  rowLabels: "letters",
  rowStart: "A",
  rowOrder: "front-to-back",
  numbering: "ltr",
  seatStart: 1,
  aisles: [],
  prefix: "",
};

/** Seats in each row, front row first, within the generator limits. */
export function rowCounts(f: Pick<ZoneForm, "rows" | "seatsPerRow" | "seatsPerRowList">): number[] {
  const rows = Math.max(1, Math.min(GENERATOR_LIMITS.rows, Math.floor(f.rows) || 1));
  return Array.from({ length: rows }, (_, r) =>
    Math.max(0, Math.min(GENERATOR_LIMITS.seatsPerRow, Math.floor(f.seatsPerRowList?.[r] ?? f.seatsPerRow) || 0))
  );
}

export const zoneTotal = (f: ZoneForm) => (f.kind === "GENERAL_ADMISSION" ? Math.max(0, Math.floor(f.capacity) || 0) : rowCounts(f).reduce((a, b) => a + b, 0));

/**
 * Rectangle around the seats in the block's own frame (rows along x), padded
 * by about one seat, so the outline follows the block when it is rotated.
 */
export function outlineAround(seats: Pick<Seat, "x" | "y">[], rotation: number, size: Size, pad: number): Point[] {
  if (seats.length === 0) return [];
  const a = (rotation * Math.PI) / 180;
  const ux = { x: Math.cos(a), y: Math.sin(a) };
  const uy = { x: -Math.sin(a), y: Math.cos(a) };
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (const s of seats) {
    const px = s.x * size.width;
    const py = s.y * size.height;
    const u = px * ux.x + py * ux.y;
    const v = px * uy.x + py * uy.y;
    minU = Math.min(minU, u);
    maxU = Math.max(maxU, u);
    minV = Math.min(minV, v);
    maxV = Math.max(maxV, v);
  }
  minU -= pad;
  maxU += pad;
  minV -= pad;
  maxV += pad;
  const corner = (u: number, v: number): Point => [clamp01((u * ux.x + v * uy.x) / size.width), clamp01((u * ux.y + v * uy.y) / size.height)];
  return [corner(minU, minV), corner(maxU, minV), corner(maxU, maxV), corner(minU, maxV)];
}

/** Padding of an auto outline: a bit more than one seat. */
export const outlinePad = (size: Size, scaleMPerPx: number | null) => seatRadiusPx(size, scaleMPerPx) * 2.2;

/** Where a new zone goes: the first free spot of a 3×3 grid, the centre otherwise. */
function freeSpot(content: VenueMapContent, halfW: number, halfH: number): Point {
  // Other zones and the areas on the plan (stage, bars) are taken.
  const taken = [
    ...content.sections.map((s) => bounds(s.polygon)),
    ...content.elements.flatMap((e) => {
      const g = e.geometry;
      if (g.shape === "polygon") return [bounds(g.points)];
      if (g.shape === "point") return [];
      return [{ minX: g.x, minY: g.y, maxX: g.x + g.w, maxY: g.y + g.h }];
    }),
  ];
  const candidates: Point[] = [
    [0.5, 0.5],
    [0.5, 0.3],
    [0.5, 0.7],
    [0.25, 0.5],
    [0.75, 0.5],
    [0.25, 0.3],
    [0.75, 0.3],
    [0.25, 0.7],
    [0.75, 0.7],
  ];
  const fits = ([x, y]: Point) =>
    x - halfW >= 0 &&
    x + halfW <= 1 &&
    y - halfH >= 0 &&
    y + halfH <= 1 &&
    !taken.some((b) => x - halfW < b.maxX && x + halfW > b.minX && y - halfH < b.maxY && y + halfH > b.minY);
  return candidates.find(fits) ?? [0.5, 0.5];
}

const STAGE_POINT = (content: VenueMapContent): Point | null => {
  const stage = content.elements.find((e) => e.kind === "STAGE");
  if (!stage) return null;
  const g = stage.geometry;
  if (g.shape === "polygon") return centroid(g.points);
  if (g.shape === "point") return [g.x, g.y];
  return [g.x + g.w / 2, g.y + g.h / 2];
};

/** Where a template puts a zone; anything left out is chosen automatically. */
export type ZonePlacement = {
  center?: Point;
  /** Degrees, clockwise; 0 = front row towards the top of the plan. */
  rotation?: number;
  /** General admission: half width and half height, normalised. */
  half?: [number, number];
  /** Keep the default seat spacing (no shrinking to fit): templates size their zones themselves. */
  fixedSpacing?: boolean;
};

/**
 * Builds the section for a zone: generated seats (or a general admission
 * area), placed in a free spot, facing the stage when there is one.
 */
export function buildZone(form: ZoneForm, content: VenueMapContent, placement: ZonePlacement = {}): Section {
  const size = { width: content.imageWidth, height: content.imageHeight };
  const scale = content.scaleMPerPx;
  const r = seatRadiusPx(size, scale);
  const counts = rowCounts(form);
  const widest = Math.max(1, ...counts);

  // Real spacing once calibrated; otherwise a comfortable on-screen size,
  // shrunk when the block wouldn't fit in ~70% of the plan.
  // Uncalibrated: a bit roomier than the generator's minimum so the block reads
  // well on the plan (about a seat and a half between centres).
  let seatSpacing = scale ? 0.5 / scale : r * 3.2;
  let rowSpacing = scale ? 0.9 / scale : r * 4.2;
  const fit = placement.fixedSpacing ? 1 : Math.min(1, (size.width * 0.7) / (widest * seatSpacing), (size.height * 0.7) / (counts.length * rowSpacing));
  seatSpacing *= fit;
  rowSpacing *= fit;

  const id = crypto.randomUUID();
  const color = SECTION_COLORS[content.sections.length % SECTION_COLORS.length];
  const name = form.name.trim() || nextSectionName(content);
  const shortLabel = form.shortLabel.trim() || null;

  if (form.kind === "GENERAL_ADMISSION") {
    // A box sized to the people standing in it (~2 per m² once calibrated).
    const side = scale ? Math.sqrt(Math.max(1, form.capacity) / 2) / scale : Math.min(size.width, size.height) * 0.2;
    const [halfW, halfH] = placement.half ?? [Math.min(0.45, side / 2 / size.width), Math.min(0.45, side / 2 / size.height)];
    const [cx, cy] = placement.center ?? freeSpot(content, halfW, halfH);
    return {
      id,
      name,
      shortLabel,
      kind: "GENERAL_ADMISSION",
      polygon: [
        [cx - halfW, cy - halfH],
        [cx + halfW, cy - halfH],
        [cx + halfW, cy + halfH],
        [cx - halfW, cy + halfH],
      ],
      capacity: Math.max(1, Math.floor(form.capacity)),
      color,
      labelPoint: null,
      seatPrefix: "",
      generator: null,
      rows: [],
      seats: [],
    };
  }

  const halfW = (widest * seatSpacing) / 2 / size.width + 0.02;
  const halfH = (counts.length * rowSpacing) / 2 / size.height + 0.02;
  const center = placement.center ?? freeSpot(content, halfW, halfH);
  const stage = STAGE_POINT(content);
  // Front row towards the stage, rounded to 15° so blocks sit square.
  const rotation = placement.rotation ?? (stage ? (Math.round(rotationTowards(center, stage, size) / 15) * 15) % 360 : 0);

  const params: GeneratorParams = {
    rows: counts.length,
    seatsPerRow: form.seatsPerRow,
    seatsPerRowList: form.seatsPerRowList,
    seatSpacing,
    rowSpacing,
    curved: false,
    arcRadius: Math.max(widest * seatSpacing, counts.length * rowSpacing) * 1.5,
    rotation,
    aisles: form.aisles,
    aisleWidth: 1,
    alignment: "center",
    center,
    rowLabels: form.rowLabels,
    rowStart: form.rowStart,
    rowOrder: form.rowOrder,
    numbering: form.numbering,
    seatStart: form.seatStart,
    clip: false,
  };
  const prefix = form.prefix.trim().replace(/[^A-Za-z0-9._-]/g, "");
  const result = generateSeats(params, [center], size, prefix);
  return {
    id,
    name,
    shortLabel,
    kind: "SEATED",
    polygon: outlineAround(result.seats, rotation, size, outlinePad(size, scale)),
    capacity: null,
    color,
    labelPoint: null,
    seatPrefix: prefix,
    generator: { ...params, autoOutline: true },
    rows: result.rows,
    seats: result.seats,
  };
}

/** The section's outline follows its seats (zones made from numbers). */
export const hasAutoOutline = (s: Pick<Section, "generator">) => Boolean((s.generator as { autoOutline?: boolean } | null)?.autoOutline);
