"use client";

import { useMemo } from "react";
import type { MapElement, Seat, Section } from "@/lib/venue-map-types";
import { centroid } from "./geometry";
import styles from "./BuyerPreview.module.css";

// Read-only copy of the buyer's seat chart (web/src/components/PlanSeatPicker.tsx,
// by Abraham): same rows, same columns for side zones, same stage side, same
// chairs. Nothing here is clickable. If the web chart changes, update this
// copy too so the preview keeps matching what buyers see.

const CHAIR =
  "M-6,-9h12a2.5,2.5 0 0 1 2.5,2.5V-2h1a1.5,1.5 0 0 1 1.5,1.5V6a1.5,1.5 0 0 1-1.5,1.5h-19a1.5,1.5 0 0 1-1.5-1.5V-0.5a1.5,1.5 0 0 1 1.5-1.5h1V-6.5a2.5,2.5 0 0 1 2.5-2.5Z";
const CHAIR_DETAIL = "M-8.5,1.5H8.5M-8.5,-2V7.5M8.5,-2V7.5";
const CHAIR_SCALE = 0.86 / 22;
const LABEL_SPACE = 1.3;
const LABEL_SPACE_V = 1.1;
const STAGE_SPACE = 1.9;

type Side = "top" | "bottom";

function sortRow(list: Seat[], w: number, h: number) {
  if (list.every((s) => s.number != null)) return [...list].sort((a, b) => a.number! - b.number!);
  const spread = (k: "x" | "y", scale: number) => (Math.max(...list.map((s) => s[k])) - Math.min(...list.map((s) => s[k]))) * scale;
  const k = spread("x", w) >= spread("y", h) ? "x" : "y";
  return [...list].sort((a, b) => a[k] - b[k]);
}

function buildRows(seats: Seat[], w: number, h: number) {
  const ys = seats.map((s) => s.y * h).sort((a, b) => a - b);
  const gaps = ys
    .slice(1)
    .map((y, i) => y - ys[i])
    .filter((d) => d > 0.5)
    .sort((a, b) => a - b);
  const step = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 1;
  const groups = new Map<string, Seat[]>();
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
    .sort((a, b) => (a.label && b.label ? a.label.localeCompare(b.label, "es", { numeric: true }) : a.y - b.y));
}

function stageCenter(elements: MapElement[]): [number, number] | null {
  const g = elements.find((e) => e.kind === "STAGE")?.geometry;
  if (!g) return null;
  if (g.shape === "polygon") return centroid(g.points);
  if (g.shape === "point") return [g.x, g.y];
  return [g.x + g.w / 2, g.y + g.h / 2];
}

export default function BuyerPreview({ section, elements, width, height }: { section: Section; elements: MapElement[]; width: number; height: number }) {
  const w = width;
  const h = height;
  const rows = useMemo(() => buildRows(section.seats, w, h), [section.seats, w, h]);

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

  const lines = useMemo(
    () => (vertical ? [...rows].sort((a, b) => a.x - b.x).map((r) => ({ ...r, seats: [...r.seats].sort((a, b) => a.y - b.y) })) : rows),
    [rows, vertical]
  );

  const stageSide = useMemo<Side | null>(() => {
    const center = stageCenter(elements);
    if (!center || lines.length === 0) return null;
    if (vertical) {
      const ys = lines.flatMap((r) => r.seats.map((s) => s.y));
      return center[1] <= ys.reduce((a, b) => a + b, 0) / ys.length ? "top" : "bottom";
    }
    const dist = (r: { x: number; y: number }) => Math.hypot((r.x - center[0]) * w, (r.y - center[1]) * h);
    return dist(lines[0]) <= dist(lines[lines.length - 1]) ? "top" : "bottom";
  }, [elements, lines, vertical, w, h]);

  const chart = useMemo(() => {
    const len = Math.max(1, ...lines.map((r) => r.seats.length));
    const n = lines.length;
    const pad = 0.3;
    const stageTop = stageSide === "top" ? STAGE_SPACE : 0;
    const stageBottom = stageSide === "bottom" ? STAGE_SPACE : 0;
    if (vertical) {
      const top = pad + stageTop + LABEL_SPACE_V;
      const cw = pad + n + pad;
      const ch = top + len + LABEL_SPACE_V + pad + stageBottom;
      const placed = lines.map((row, ri) => {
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
      const stage = stageSide ? { x: pad, y: stageSide === "top" ? pad : top + len + LABEL_SPACE_V + 0.15, width: n, height: STAGE_SPACE - 0.75 } : null;
      return { rows: placed, width: cw, height: ch, stage };
    }
    const left = LABEL_SPACE;
    const top = pad + stageTop;
    const cw = left + len + LABEL_SPACE;
    const ch = top + n + pad + stageBottom;
    const placed = lines.map((row, ri) => {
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
    return { rows: placed, width: cw, height: ch, stage };
  }, [lines, vertical, stageSide]);

  if (section.seats.length === 0) return <p className={styles.empty}>Esta zona todavía no tiene asientos.</p>;

  return (
    <div className={styles.frame} data-vertical={vertical || undefined} style={{ ["--chart-ratio" as string]: `${chart.width} / ${chart.height}` }}>
      <svg viewBox={`0 0 ${chart.width} ${chart.height}`} className={styles.svg} preserveAspectRatio="xMidYMid meet" role="img" aria-label={`Vista del comprador de ${section.name}`}>
        {chart.stage && (
          <g>
            <rect x={chart.stage.x} y={chart.stage.y} width={chart.stage.width} height={chart.stage.height} rx={0.3} className={styles.stage} />
            <text x={chart.stage.x + chart.stage.width / 2} y={chart.stage.y + chart.stage.height / 2} className={styles.stageLabel}>
              ESCENARIO
            </text>
          </g>
        )}
        <g className={styles.rowLabels}>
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
            <g
              key={seat.label}
              className={styles.seat}
              data-status={seat.baseStatus === "BLOCKED" ? "taken" : "available"}
              data-kind={seat.kind}
              style={{ ["--seat" as string]: section.color }}
            >
              <title>{`${seat.label}${seat.baseStatus === "BLOCKED" ? " · bloqueado" : ""}`}</title>
              <g transform={`translate(${x} ${y}) scale(${CHAIR_SCALE})`}>
                <path d={CHAIR} className={styles.chair} />
                <path d={CHAIR_DETAIL} className={styles.chairDetail} />
                {seat.kind === "ACCESSIBLE" && <circle cx={0} cy={-3} r={2.6} className={styles.accessDot} />}
              </g>
            </g>
          ))
        )}
      </svg>
    </div>
  );
}
