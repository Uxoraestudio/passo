import type { Point, Section, Seat, VenueMapContent } from "@/lib/venue-map-types";
import { centroid } from "./geometry";

// Checks a plan before it's published. "error" stops publishing (the database
// would refuse it, or the buyer couldn't pick seats); "warn" is something the
// buyer would notice in the seat chart (web PlanSeatPicker), but can go out.

export type Issue = { level: "error" | "warn"; sectionId: string | null; text: string };

const stageCenter = (content: VenueMapContent): Point | null => {
  const g = content.elements.find((e) => e.kind === "STAGE")?.geometry;
  if (!g) return null;
  if (g.shape === "polygon") return centroid(g.points);
  if (g.shape === "point") return [g.x, g.y];
  return [g.x + g.w / 2, g.y + g.h / 2];
};

const naturalCompare = (a: string, b: string) => a.localeCompare(b, "es", { numeric: true });

/** Row labels in the buyer's order (A, B, C… / 1, 2, 3…), with their seats. */
function rowsOf(seats: Seat[]) {
  const map = new Map<string, Seat[]>();
  for (const s of seats) if (s.rowLabel) map.set(s.rowLabel, [...(map.get(s.rowLabel) ?? []), s]);
  return [...map.entries()].sort(([a], [b]) => naturalCompare(a, b));
}

function sectionIssues(s: Section, stage: Point | null, size: { width: number; height: number }): Issue[] {
  const out: Issue[] = [];
  const add = (level: Issue["level"], text: string) => out.push({ level, sectionId: s.id, text: `${s.name}: ${text}` });

  if (!s.name.trim()) add("warn", "no tiene nombre.");
  if (s.kind === "GENERAL_ADMISSION") {
    if (!(Number(s.capacity) > 0)) add("error", "no tiene capacidad. Indica cuántas personas caben.");
    return out;
  }
  if (s.seats.length === 0) {
    add("error", "no tiene asientos. Créalos con «Generar asientos».");
    return out;
  }

  const labels = new Map<string, number>();
  for (const seat of s.seats) labels.set(seat.label, (labels.get(seat.label) ?? 0) + 1);
  const dupLabels = [...labels.entries()].filter(([, n]) => n > 1).map(([l]) => l);
  if (dupLabels.length) add("error", `hay asientos con la misma etiqueta (${dupLabels.slice(0, 4).join(", ")}${dupLabels.length > 4 ? "…" : ""}). El comprador no podría distinguirlos.`);

  const noRow = s.seats.filter((x) => !x.rowLabel).length;
  if (noRow) add("warn", `${noRow} ${noRow === 1 ? "asiento no tiene" : "asientos no tienen"} fila: en la compra aparecerán agrupados por altura, sin letra.`);

  const rows = rowsOf(s.seats);
  const repeated: string[] = [];
  const gaps: string[] = [];
  for (const [row, list] of rows) {
    const nums = list.map((x) => x.number).filter((n): n is number => n != null).sort((a, b) => a - b);
    if (new Set(nums).size !== nums.length) repeated.push(row);
    // Odd/even numbering steps by 2 on each side; anything else should be consecutive.
    const odd = nums.filter((n) => n % 2 === 1);
    const even = nums.filter((n) => n % 2 === 0);
    const consecutive = (xs: number[], step: number) => xs.every((n, i) => i === 0 || n - xs[i - 1] === step);
    const ok = consecutive(nums, 1) || (consecutive(odd, 2) && consecutive(even, 2));
    if (nums.length > 1 && !ok) gaps.push(row);
  }
  if (repeated.length) add("warn", `números repetidos en la fila ${repeated.slice(0, 5).join(", ")}.`);
  if (gaps.length) add("warn", `números salteados en la fila ${gaps.slice(0, 5).join(", ")} (puede ser a propósito, por ejemplo, si quitaste asientos).`);

  // The buyer's chart puts the stage next to the nearest row: the first row
  // (A / 1) should be the one closest to it.
  // Skipped when the zone was numbered from the back on purpose.
  const fromBack = (s.generator as { rowOrder?: string } | null)?.rowOrder === "back-to-front";
  if (stage && rows.length > 1 && !fromBack) {
    const mid = (list: Seat[]) => [list.reduce((a, x) => a + x.x, 0) / list.length, list.reduce((a, x) => a + x.y, 0) / list.length];
    const dist = (p: number[]) => Math.hypot((p[0] - stage[0]) * size.width, (p[1] - stage[1]) * size.height);
    const first = dist(mid(rows[0][1]));
    const last = dist(mid(rows[rows.length - 1][1]));
    if (first > last * 1.05) add("warn", `la fila ${rows[0][0]} quedó lejos del escenario y la fila ${rows[rows.length - 1][0]} cerca. Gira la zona para que su primera fila mire al escenario, o en «Cambiar filas y asientos» cambia el orden de las filas.`);
  }
  return out;
}

export function reviewMap(content: VenueMapContent): Issue[] {
  const size = { width: content.imageWidth, height: content.imageHeight };
  const stage = stageCenter(content);
  const issues: Issue[] = [];
  if (content.sections.length === 0) issues.push({ level: "error", sectionId: null, text: "El plano no tiene zonas. Crea al menos una con «Nueva zona»." });

  const names = new Map<string, number>();
  for (const s of content.sections) names.set(s.name.trim().toLowerCase(), (names.get(s.name.trim().toLowerCase()) ?? 0) + 1);
  const dupNames = content.sections.filter((s) => s.name.trim() && (names.get(s.name.trim().toLowerCase()) ?? 0) > 1);
  if (dupNames.length) issues.push({ level: "warn", sectionId: dupNames[0].id, text: `Hay zonas con el mismo nombre («${dupNames[0].name}»): el comprador no sabría cuál elegir.` });

  if (!stage && content.sections.some((s) => s.kind === "SEATED" && s.seats.length)) {
    issues.push({ level: "warn", sectionId: null, text: "No hay escenario en el plano: la vista de asientos del comprador no mostrará hacia dónde mirar." });
  }
  for (const s of content.sections) issues.push(...sectionIssues(s, stage, size));
  // Errors first, then in plan order.
  return issues.sort((a, b) => (a.level === b.level ? 0 : a.level === "error" ? -1 : 1));
}
