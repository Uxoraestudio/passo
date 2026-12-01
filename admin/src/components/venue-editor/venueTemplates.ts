import type { MapElement, Point, VenueMapContent } from "@/lib/venue-map-types";
import { ELEMENT_LABELS } from "./contentOps";
import { buildZone, emptyZone, type ZoneForm, type ZonePlacement } from "./zoneBuilder";

// Ready-made venues for the «Nuevo recinto» assistant. Each one is a stage
// plus zones with their numbers and a sensible place on a blank plan
// (1600 × 1000); everything can be changed afterwards in the editor.

export type TemplateZone = ZoneForm & { placement?: ZonePlacement };

export type VenueTemplate = {
  id: "teatro" | "auditorio" | "estadio" | "club" | "blanco";
  name: string;
  icon: string;
  description: string;
  /** Stage area (normalised rect); null = no stage. */
  stage: { x: number; y: number; w: number; h: number } | null;
  zones: TemplateZone[];
};

const seated = (name: string, shortLabel: string, rows: number, seatsPerRow: number, placement: ZonePlacement, extra: Partial<ZoneForm> = {}): TemplateZone => ({
  ...emptyZone,
  name,
  shortLabel,
  rows,
  seatsPerRow,
  prefix: `${shortLabel}-`,
  ...extra,
  placement: { fixedSpacing: true, ...placement },
});

const general = (name: string, shortLabel: string, capacity: number, center: Point, half: [number, number]): TemplateZone => ({
  ...emptyZone,
  kind: "GENERAL_ADMISSION",
  name,
  shortLabel,
  capacity,
  placement: { center, half },
});

export const VENUE_TEMPLATES: VenueTemplate[] = [
  {
    id: "teatro",
    name: "Teatro",
    icon: "theater_comedy",
    description: "Escenario al frente, platea y balcón con asientos numerados.",
    stage: { x: 0.3, y: 0.05, w: 0.4, h: 0.07 },
    zones: [
      seated("Platea", "PL", 14, 24, { center: [0.5, 0.36], rotation: 0 }),
      seated("Balcón", "BA", 6, 28, { center: [0.5, 0.72], rotation: 0 }),
    ],
  },
  {
    id: "auditorio",
    name: "Auditorio",
    icon: "co_present",
    description: "Tres bloques de butacas con pasillos entre ellos, frente al escenario.",
    stage: { x: 0.3, y: 0.05, w: 0.4, h: 0.07 },
    zones: [
      seated("Bloque izquierdo", "BI", 12, 8, { center: [0.27, 0.4], rotation: 0 }),
      seated("Bloque central", "BC", 12, 14, { center: [0.5, 0.4], rotation: 0 }),
      seated("Bloque derecho", "BD", 12, 8, { center: [0.73, 0.4], rotation: 0 }),
    ],
  },
  {
    id: "estadio",
    name: "Estadio",
    icon: "stadium",
    description: "Cancha de pie al centro y cuatro tribunas numeradas alrededor.",
    stage: { x: 0.4, y: 0.3, w: 0.2, h: 0.05 },
    zones: [
      general("Cancha", "CAN", 2000, [0.5, 0.5], [0.2, 0.17]),
      seated("Tribuna Norte", "TN", 10, 40, { center: [0.5, 0.13], rotation: 180 }),
      seated("Tribuna Sur", "TS", 10, 40, { center: [0.5, 0.87], rotation: 0 }),
      seated("Tribuna Oriente", "TO", 10, 30, { center: [0.86, 0.5], rotation: 270 }),
      seated("Tribuna Poniente", "TP", 10, 30, { center: [0.14, 0.5], rotation: 90 }),
    ],
  },
  {
    id: "club",
    name: "Club o discoteca",
    icon: "nightlife",
    description: "Todo de pie: pista general, VIP junto al escenario y palcos laterales.",
    stage: { x: 0.35, y: 0.05, w: 0.3, h: 0.07 },
    zones: [
      general("VIP", "VIP", 100, [0.5, 0.25], [0.2, 0.08]),
      general("General", "GEN", 400, [0.5, 0.58], [0.25, 0.22]),
      general("Palco izquierdo", "PI", 40, [0.12, 0.45], [0.07, 0.2]),
      general("Palco derecho", "PD", 40, [0.88, 0.45], [0.07, 0.2]),
    ],
  },
  {
    id: "blanco",
    name: "En blanco",
    icon: "draft",
    description: "Sin zonas: las creas tú en el plano.",
    stage: null,
    zones: [],
  },
];

export const templateById = (id: VenueTemplate["id"]) => VENUE_TEMPLATES.find((t) => t.id === id)!;

export const zoneSeats = (z: ZoneForm) =>
  z.kind === "GENERAL_ADMISSION"
    ? Math.max(0, Math.floor(z.capacity) || 0)
    : Array.from({ length: Math.max(1, z.rows) }, (_, r) => z.seatsPerRowList?.[r] ?? z.seatsPerRow).reduce((a, b) => a + Math.max(0, b || 0), 0);

export const templateCapacity = (zones: ZoneForm[]) => zones.reduce((a, z) => a + zoneSeats(z), 0);

/**
 * The first draft of a plan: the template's stage and the zones as edited in
 * the assistant. Zones added in the assistant (no placement) find a free spot.
 */
export function buildTemplateContent(template: VenueTemplate, zones: TemplateZone[]): VenueMapContent {
  let content: VenueMapContent = {
    imagePath: null,
    imageWidth: 1600,
    imageHeight: 1000,
    scaleMPerPx: null,
    calibration: null,
    notes: null,
    sections: [],
    elements: [],
  };
  if (template.stage) {
    const stage: MapElement = {
      id: crypto.randomUUID(),
      kind: "STAGE",
      geometry: { shape: "rect", ...template.stage },
      rotation: 0,
      label: ELEMENT_LABELS.STAGE,
      color: null,
    };
    content = { ...content, elements: [stage] };
  }
  for (const z of zones) {
    const { placement, ...form } = z;
    content = { ...content, sections: [...content.sections, buildZone(form, content, placement)] };
  }
  return content;
}
