import { CARACAS, CHILE_DOTS, LAND_DOTS, MAP_HEIGHT, MAP_WIDTH, SANTIAGO, VENEZUELA_DOTS } from "@/lib/world-map-dots";
import styles from "./WorldMap.module.css";

export type MapCountry = "chile" | "venezuela";

type Pin = { id: MapCountry; label: string; status: string; x: number; y: number; labelSide: "left" | "right" };

const PINS: Pin[] = [
  { id: "venezuela", label: "Venezuela", status: "Pronto", x: CARACAS.x, y: CARACAS.y, labelSide: "right" },
  { id: "chile", label: "Chile", status: "Disponible", x: SANTIAGO.x, y: SANTIAGO.y, labelSide: "right" },
];

/**
 * Dotted world map with Aforiq's countries marked. `active` lights up the
 * country whose option the visitor is pointing at.
 */
export default function WorldMap({ active }: { active: MapCountry | null }) {
  return (
    <div className={styles.wrap} data-active={active ?? undefined}>
      <svg viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} className={styles.map} role="img" aria-label="Mapa del mundo con Chile y Venezuela marcados">
        <defs>
          <linearGradient id="route" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#8b6cff" />
            <stop offset="1" stopColor="#ff7a2d" />
          </linearGradient>
        </defs>

        <path d={LAND_DOTS} className={styles.land} />
        <path d={VENEZUELA_DOTS} className={`${styles.country} ${styles.venezuela}`} />
        <path d={CHILE_DOTS} className={`${styles.country} ${styles.chile}`} />

        <path
          d={`M${SANTIAGO.x} ${SANTIAGO.y} Q ${SANTIAGO.x - 40} ${(SANTIAGO.y + CARACAS.y) / 2} ${CARACAS.x} ${CARACAS.y}`}
          className={styles.route}
          stroke="url(#route)"
        />

        {PINS.map((pin) => {
          const right = pin.labelSide === "right";
          const lx = right ? pin.x + 16 : pin.x - 16;
          return (
            <g key={pin.id} className={styles.pin} data-country={pin.id}>
              <circle cx={pin.x} cy={pin.y} r="14" className={styles.pulse} />
              <circle cx={pin.x} cy={pin.y} r="6.5" className={styles.dot} />
              <g transform={`translate(${lx} ${pin.y})`}>
                <rect x={right ? 0 : -112} y="-17" width="112" height="34" rx="17" className={styles.labelBg} />
                <text x={right ? 14 : -98} y="-1" className={styles.labelName}>
                  {pin.label}
                </text>
                <text x={right ? 14 : -98} y="11" className={styles.labelStatus}>
                  {pin.status}
                </text>
              </g>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
