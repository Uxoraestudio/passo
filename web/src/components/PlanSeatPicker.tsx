"use client";

import { memo, useEffect, useMemo, useRef, type KeyboardEvent } from "react";
import { centroid, type EventPlan, type PlanSeat, type PlanSector } from "@/lib/seat-plan-types";
import styles from "./PlanSeatPicker.module.css";

// Seats of one plan sector as a box-office seat chart: rows in plan order,
// seats left to right, each row labelled at both ends and the stage marked on
// its side. The chart always fits the frame at 100%, so every row is visible
// without scrolling; zooming in scrolls inside the frame.

// A theatre seat seen from the front (backrest, cushion, armrests), drawn in a
// 22×16.5 box centred on the seat's point.
const CHAIR =
  "M-6,-9h12a2.5,2.5 0 0 1 2.5,2.5V-2h1a1.5,1.5 0 0 1 1.5,1.5V6a1.5,1.5 0 0 1-1.5,1.5h-19a1.5,1.5 0 0 1-1.5-1.5V-0.5a1.5,1.5 0 0 1 1.5-1.5h1V-6.5a2.5,2.5 0 0 1 2.5-2.5Z";
const CHAIR_DETAIL = "M-8.5,1.5H8.5M-8.5,-2V7.5M8.5,-2V7.5";
const CHECK = "M-4.2,-1.2l3,3l5.6-5.8";
/** Chair size inside a 1×1 seat cell. */
const CHAIR_SCALE = 0.86 / 22;
/** Room for the row letters at each end of a row, in cells. */
const LABEL_SPACE = 1.3;
/** Room for the row letters above and below a column, in cells. */
const LABEL_SPACE_V = 1.1;
/** Room for the stage marker, in cells. */
const STAGE_SPACE = 1.9;

type SeatStatus = "available" | "selected" | "taken";
type Side = "top" | "bottom";

function Chair({ status }: { status: SeatStatus }) {
  return (
    <>
      <path d={CHAIR} className={styles.chair} />
      <path d={CHAIR_DETAIL} className={styles.chairDetail} />
      {status === "selected" && <path d={CHECK} className={styles.check} />}
    </>
  );
}

/** Seat icon for legends, matching the seats on the chart. */
export function SeatGlyph({ status, color }: { status: SeatStatus; color?: string }) {
  return (
    <svg viewBox="-12 -10.5 24 19.5" className={styles.glyph} data-status={status} style={{ ["--seat" as string]: color }} aria-hidden="true">
      <Chair status={status} />
    </svg>
  );
}

const stateText: Record<PlanSeat["state"], string> = {
  AVAILABLE: "disponible",
  HELD: "reservado por otra persona",
  SOLD: "vendido",
  BLOCKED: "no disponible",
};

const Seat = memo(function Seat({
  seat,
  x,
  y,
  selected,
  color,
  onToggle,
}: {
  seat: PlanSeat;
  x: number;
  y: number;
  selected: boolean;
  color: string;
  onToggle: (seat: PlanSeat) => void;
}) {
  const available = seat.state === "AVAILABLE";
  const status: SeatStatus = selected ? "selected" : available ? "available" : "taken";
  const where = seat.rowLabel && seat.number != null ? `Fila ${seat.rowLabel}, asiento ${seat.number}` : `Asiento ${seat.label}`;
  const price = available ? `, $${seat.price.toLocaleString("es-CL")}` : "";
  const onKey = (e: KeyboardEvent<SVGGElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onToggle(seat);
    }
  };
  return (
    <g
      className={styles.seat}
      data-status={status}
      data-kind={seat.kind}
      role="button"
      tabIndex={available ? 0 : -1}
      aria-disabled={!available}
      aria-pressed={selected}
      aria-label={`${where}${seat.kind === "ACCESSIBLE" ? ", accesible" : seat.kind === "OBSTRUCTED" ? ", visión reducida" : ""}${price}, ${selected ? "seleccionado" : stateText[seat.state]}`}
      onClick={available ? () => onToggle(seat) : undefined}
      onKeyDown={available ? onKey : undefined}
      style={{ ["--seat" as string]: color }}
    >
      {/* The whole cell is clickable, not just the chair's outline. */}
      <rect x={x - 0.5} y={y - 0.5} width={1} height={1} className={styles.hit} />
      <g transform={`translate(${x} ${y}) scale(${CHAIR_SCALE})`}>
        <Chair status={status} />
        {seat.kind === "ACCESSIBLE" && !selected && <circle cx={0} cy={-3} r={2.6} className={styles.accessDot} />}
      </g>
    </g>
  );
});

/** A row's seats in order: by seat number, or along the row's direction on the plan. */
function sortRow(list: PlanSeat[], w: number, h: number) {
  if (list.every((s) => s.number != null)) return [...list].sort((a, b) => a.number! - b.number!);
  const spread = (k: "x" | "y", scale: number) => (Math.max(...list.map((s) => s[k])) - Math.min(...list.map((s) => s[k]))) * scale;
  const k = spread("x", w) >= spread("y", h) ? "x" : "y";
  return [...list].sort((a, b) => a[k] - b[k]);
}

/** Rows of the sector, top to bottom as on the plan, each sorted left to right. */
function buildRows(seats: PlanSeat[], w: number, h: number) {
  // Seats without a row letter are grouped by their height on the plan.
  const ys = seats.map((s) => s.y * h).sort((a, b) => a - b);
  const gaps = ys
    .slice(1)
    .map((y, i) => y - ys[i])
    .filter((d) => d > 0.5)
    .sort((a, b) => a - b);
  const step = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 1;
  const groups = new Map<string, PlanSeat[]>();
  for (const seat of seats) {
    const key = seat.rowLabel ?? `~${Math.round((seat.y * h) / step)}`;
    groups.set(key, [...(groups.get(key) ?? []), seat]);
  }
  return [...groups.entries()]
    .map(([key, list]) => ({
      label: key.startsWith("~") ? "" : key,
      seats: sortRow(list, w, h),
      x: list.reduce((sum, s) => sum + s.x, 0) / list.length,
      y: list.reduce((sum, s) => sum + s.y, 0) / list.length,
    }))
    // Labelled rows go in their own order (A, B, C… or 1, 2, 3…), the rest top to bottom.
    .sort((a, b) => (a.label && b.label ? a.label.localeCompare(b.label, "es", { numeric: true }) : a.y - b.y));
}

export default function PlanSeatPicker({
  plan,
  sector,
  selected,
  zoom,
  onToggle,
}: {
  plan: EventPlan;
  sector: PlanSector;
  selected: string[];
  zoom: number;
  onToggle: (seat: PlanSeat) => void;
}) {
  const w = plan.width;
  const h = plan.height;

  const rows = useMemo(() => buildRows(sector.seats, w, h), [sector.seats, w, h]);

  // Side sectors (rows running up and down the plan) keep that orientation:
  // each row becomes a column, so the chart looks like the venue.
  const vertical = useMemo(() => {
    let along = 0;
    let across = 0;
    for (const row of rows) {
      if (row.seats.length < 2) continue;
      const xs = row.seats.map((s) => s.x * w);
      const ys = row.seats.map((s) => s.y * h);
      along += Math.max(...ys) - Math.min(...ys);
      across += Math.max(...xs) - Math.min(...xs);
    }
    return along > across;
  }, [rows, w, h]);

  // Columns go left to right as on the plan, seats top to bottom.
  const lines = useMemo(
    () => (vertical ? [...rows].sort((a, b) => a.x - b.x).map((r) => ({ ...r, seats: [...r.seats].sort((a, b) => a.y - b.y) })) : rows),
    [rows, vertical]
  );

  // Stage marker: above or below the chart, on the side nearest the stage.
  const stageSide = useMemo<Side | null>(() => {
    const g = plan.elements.find((e) => e.kind === "STAGE")?.geometry;
    if (!g || lines.length === 0) return null;
    const center = g.x != null && g.y != null && g.w != null && g.h != null ? [g.x + g.w / 2, g.y + g.h / 2] : g.points ? centroid(g.points) : null;
    if (!center) return null;
    if (vertical) {
      const ys = lines.flatMap((r) => r.seats.map((s) => s.y));
      return center[1] <= ys.reduce((a, b) => a + b, 0) / ys.length ? "top" : "bottom";
    }
    const dist = (r: { x: number; y: number }) => Math.hypot((r.x - center[0]) * w, (r.y - center[1]) * h);
    return dist(lines[0]) <= dist(lines[lines.length - 1]) ? "top" : "bottom";
  }, [plan.elements, lines, vertical, w, h]);

  const chart = useMemo(() => {
    const len = Math.max(1, ...lines.map((r) => r.seats.length));
    const n = lines.length;
    const pad = 0.3;
    const stageTop = stageSide === "top" ? STAGE_SPACE : 0;
    const stageBottom = stageSide === "bottom" ? STAGE_SPACE : 0;
    if (vertical) {
      const top = pad + stageTop + LABEL_SPACE_V;
      const width = pad + n + pad;
      const height = top + len + LABEL_SPACE_V + pad + stageBottom;
      const placed = lines.map((row, ri) => {
        // Shorter columns are centred.
        const offset = (len - row.seats.length) / 2;
        const x = pad + ri + 0.5;
        return {
          label: row.label,
          labels: [
            { x, y: top + offset - 0.6 },
            { x, y: top + offset + row.seats.length + 0.6 },
          ],
          seats: row.seats.map((seat, i) => ({ seat, x, y: top + offset + i + 0.5 })),
        };
      });
      const stage = stageSide
        ? { x: pad, y: stageSide === "top" ? pad : top + len + LABEL_SPACE_V + 0.15, width: n, height: STAGE_SPACE - 0.75 }
        : null;
      return { rows: placed, width, height, stage };
    }
    const left = LABEL_SPACE;
    const top = pad + stageTop;
    const width = left + len + LABEL_SPACE;
    const height = top + n + pad + stageBottom;
    const placed = lines.map((row, ri) => {
      // Shorter rows are centred, like a theatre's curved rows.
      const offset = (len - row.seats.length) / 2;
      const y = top + ri + 0.5;
      return {
        label: row.label,
        labels: [
          { x: left + offset - 0.75, y },
          { x: left + offset + row.seats.length + 0.75, y },
        ],
        seats: row.seats.map((seat, i) => ({ seat, x: left + offset + i + 0.5, y })),
      };
    });
    const stage = stageSide ? { x: left, y: stageSide === "top" ? pad : top + n + 0.45, width: len, height: STAGE_SPACE - 0.75 } : null;
    return { rows: placed, width, height, stage };
  }, [lines, vertical, stageSide]);

  const stage = chart.stage;

  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const zoneColors = useMemo(() => new Map(plan.zones.map((z) => [z.id, z.color])), [plan.zones]);
  const frameRef = useRef<HTMLDivElement>(null);

  // Zooming keeps the view centred instead of drifting to the top-left corner.
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
    el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
  }, [zoom]);

  return (
    <div
      className={styles.frame}
      ref={frameRef}
      data-vertical={vertical || undefined}
      style={{
        ["--chart-ratio" as string]: `${chart.width} / ${chart.height}`,
        ["--cw" as string]: chart.width,
        ["--ch" as string]: chart.height,
        ["--z" as string]: zoom,
      }}
    >
      <svg
        viewBox={`0 0 ${chart.width} ${chart.height}`}
        className={styles.svg}
        preserveAspectRatio="xMidYMid meet"
        role="group"
        aria-label={`Asientos de ${sector.name}`}
      >
        {stage && (
          <g aria-hidden="true">
            <rect x={stage.x} y={stage.y} width={stage.width} height={stage.height} rx={0.3} className={styles.stage} />
            <text
              x={stage.x + stage.width / 2}
              y={stage.y + stage.height / 2}
              className={styles.stageLabel}
            >
              ESCENARIO
            </text>
          </g>
        )}
        <g aria-hidden="true" className={styles.rowLabels}>
          {chart.rows.map((row, i) =>
            row.label ? (
              <g key={`${row.label}-${i}`}>
                {row.labels.map((p, j) => (
                  <text key={j} x={p.x} y={p.y}>
                    {row.label}
                  </text>
                ))}
              </g>
            ) : null
          )}
        </g>
        {chart.rows.flatMap((row) =>
          row.seats.map(({ seat, x, y }) => (
            <Seat
              key={seat.label}
              seat={seat}
              x={x}
              y={y}
              selected={selectedSet.has(seat.label)}
              // Seats with a price zone wear its colour, so the buyer can tell prices apart.
              color={(seat.zoneId && zoneColors.get(seat.zoneId)) || sector.color}
              onToggle={onToggle}
            />
          ))
        )}
      </svg>
    </div>
  );
}
