"use client";

import { useState, type ReactNode } from "react";
import { MaterialIcon } from "@/components/icons";
import Select from "@/components/Select";
import type { Point, Section } from "@/lib/venue-map-types";
import { alignToSection, GENERATOR_LIMITS, rotationTowards, type GeneratorParams, type GeneratorResult } from "./seatGenerator";
import { centroid, type Size } from "./geometry";
import styles from "./VenueEditor.module.css";

type Props = {
  section: Section;
  params: GeneratorParams;
  prefix: string;
  result: GeneratorResult;
  /** Generated seats dropped because a hand-edited seat already uses that label or spot. */
  dropped: number;
  manualCount: number;
  size: Size;
  scaleMPerPx: number | null;
  stage: Point | null;
  onChange: (params: GeneratorParams) => void;
  onPrefix: (prefix: string) => void;
  onApply: () => void;
  onCancel: () => void;
};

function Num({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: ReactNode;
}) {
  const shown = Number.isFinite(value) ? String(Math.round(value * 100) / 100) : "";
  // The raw text while typing: the field can be emptied to type a new number
  // (a controlled number input would snap back to the old value).
  const [text, setText] = useState(shown);
  const [editing, setEditing] = useState(false);
  const clamp = (v: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));
  return (
    <label className={styles.field}>
      <span>{label}</span>
      <div className={styles.inputSuffix}>
        <input
          type="number"
          inputMode="decimal"
          value={editing ? text : shown}
          min={min}
          max={max}
          step={step}
          onFocus={(e) => {
            setText(shown);
            setEditing(true);
            e.target.select();
          }}
          onChange={(e) => {
            setText(e.target.value);
            const v = Number(e.target.value);
            if (e.target.value !== "" && Number.isFinite(v) && v >= (min ?? -Infinity)) onChange(clamp(v));
          }}
          onBlur={() => setEditing(false)}
        />
        {suffix && <small>{suffix}</small>}
      </div>
    </label>
  );
}

/**
 * Free-text field that updates the preview on every keystroke (no blur needed,
 * so "Aplicar" right after typing uses the new value). Keeps the raw text locally.
 */
function LiveText({
  label,
  initial,
  placeholder,
  hint,
  maxLength,
  onValue,
}: {
  label: string;
  initial: string;
  placeholder?: string;
  hint?: ReactNode;
  maxLength?: number;
  onValue: (text: string) => void;
}) {
  const [text, setText] = useState(initial);
  return (
    <label className={styles.field}>
      <span>{label}</span>
      <input
        value={text}
        placeholder={placeholder}
        maxLength={maxLength}
        onChange={(e) => {
          setText(e.target.value);
          onValue(e.target.value);
        }}
      />
      {hint && <small>{hint}</small>}
    </label>
  );
}

const parseList = (text: string) =>
  text
    .split(/[,\s]+/)
    .map((t) => Number.parseInt(t, 10))
    .filter((n) => Number.isFinite(n) && n > 0);

export default function SeatGeneratorPanel(props: Props) {
  const { section, params, result, scaleMPerPx, stage, size, onChange } = props;
  const set = (patch: Partial<GeneratorParams>) => onChange({ ...params, ...patch });
  // Distances are edited in meters once the plan is calibrated, in pixels before.
  const unit = scaleMPerPx ? "m" : "px";
  const toUnit = (px: number) => (scaleMPerPx ? px * scaleMPerPx : px);
  const fromUnit = (v: number) => (scaleMPerPx ? v / scaleMPerPx : v);
  const total = result.seats.length - props.dropped + props.manualCount;
  const blocked = result.duplicates.length > 0 || total === 0 || total > GENERATOR_LIMITS.seats;
  // Zones made from numbers: the outline follows the seats, nothing to clip.
  const autoOutline = Boolean((section.generator as { autoOutline?: boolean } | null)?.autoOutline);

  return (
    <section className={styles.panelCard} aria-labelledby="generador-titulo">
      <h3 id="generador-titulo" className={styles.panelTitle}>
        <MaterialIcon decorative name="event_seat" />
        Generar asientos · {section.name}
      </h3>
      <p className={styles.muted}>La vista previa en naranjo muestra el resultado. Nada cambia hasta que pulses «Aplicar».</p>

      <fieldset className={styles.group}>
        <legend>Filas y asientos</legend>
        <div className={styles.fieldRow}>
          <Num label="Filas" value={params.rows} min={1} max={GENERATOR_LIMITS.rows} onChange={(v) => set({ rows: Math.round(v) })} />
          <Num label="Asientos por fila" value={params.seatsPerRow} min={1} max={GENERATOR_LIMITS.seatsPerRow} onChange={(v) => set({ seatsPerRow: Math.round(v) })} />
        </div>
        <LiveText
          label="Asientos distintos por fila (opcional)"
          initial={(params.seatsPerRowList ?? []).join(", ")}
          placeholder="Ej: 18, 20, 22, 24"
          hint="Uno por fila, desde la primera; las filas sin valor usan el número general."
          onValue={(text) => {
            const list = parseList(text);
            set({ seatsPerRowList: list.length ? list : null, rows: list.length ? Math.max(params.rows, list.length) : params.rows });
          }}
        />
        <div className={styles.fieldRow}>
          <LiveText label="Pasillo después del asiento" initial={params.aisles.join(", ")} placeholder="Ej: 6, 14" onValue={(text) => set({ aisles: parseList(text) })} />
          <Num label="Ancho del pasillo" value={params.aisleWidth} step={0.5} min={0} suffix="asientos" onChange={(v) => set({ aisleWidth: Math.max(0, v) })} />
        </div>
      </fieldset>

      <details className={styles.advanced}>
        <summary>Ajustes avanzados: medidas, forma y giro</summary>
      <fieldset className={styles.group}>
        <legend>Medidas</legend>
        <div className={styles.fieldRow}>
          <Num label="Entre asientos" value={toUnit(params.seatSpacing)} step={scaleMPerPx ? 0.05 : 1} min={0} suffix={unit} onChange={(v) => set({ seatSpacing: fromUnit(v) })} />
          <Num label="Entre filas" value={toUnit(params.rowSpacing)} step={scaleMPerPx ? 0.05 : 1} min={0} suffix={unit} onChange={(v) => set({ rowSpacing: fromUnit(v) })} />
        </div>
      </fieldset>

      <fieldset className={styles.group}>
        <legend>Forma y orientación</legend>
        <div className={styles.segmented} role="radiogroup" aria-label="Forma de las filas">
          <button type="button" role="radio" aria-checked={!params.curved} onClick={() => set({ curved: false })}>
            Rectas
          </button>
          <button type="button" role="radio" aria-checked={params.curved} onClick={() => set({ curved: true })}>
            En arco
          </button>
        </div>
        {params.curved && (
          <Num label="Radio del arco (primera fila)" value={toUnit(params.arcRadius)} step={scaleMPerPx ? 0.5 : 5} min={0} suffix={unit} onChange={(v) => set({ arcRadius: fromUnit(v) })} />
        )}
        <div className={styles.fieldRow}>
          <Num label="Rotación" value={params.rotation} step={1} suffix="°" onChange={(v) => set({ rotation: ((v % 360) + 360) % 360 })} />
          <label className={styles.field}>
            <span>Alineación</span>
            <Select
              size="sm"
              value={params.alignment}
              onChange={(v) => set({ alignment: v as GeneratorParams["alignment"] })}
              options={[
                { value: "center", label: "Centrada" },
                { value: "left", label: "Izquierda" },
                { value: "right", label: "Derecha" },
              ]}
            />
          </label>
        </div>
        {stage && (
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => set({ rotation: alignToSection(rotationTowards(params.center ?? centroid(section.polygon), stage, size), section.polygon, size) })}
          >
            <MaterialIcon decorative name="explore" />
            Orientar hacia el escenario
          </button>
        )}
        {!autoOutline && (
          <label className={styles.checkField}>
            <input type="checkbox" checked={params.clip} onChange={(e) => set({ clip: e.target.checked })} />
            Recortar los asientos que quedan fuera del sector
          </label>
        )}
      </fieldset>
      </details>

      <fieldset className={styles.group}>
        <legend>Numeración</legend>
        <div className={styles.fieldRow}>
          <label className={styles.field}>
            <span>Filas con</span>
            <Select
              size="sm"
              value={params.rowLabels}
              onChange={(v) => {
                const rowLabels = v as GeneratorParams["rowLabels"];
                set({ rowLabels, rowStart: rowLabels === "letters" ? "A" : "1" });
              }}
              options={[
                { value: "letters", label: "Letras (A, B, C…)" },
                { value: "numbers", label: "Números (1, 2, 3…)" },
              ]}
            />
          </label>
          <LiveText
            key={params.rowLabels}
            label="Primera fila"
            initial={params.rowStart}
            maxLength={params.rowLabels === "letters" ? 2 : 3}
            onValue={(text) => {
              const v = text.trim().toUpperCase();
              if (params.rowLabels === "letters" ? /^[A-Z]{1,2}$/.test(v) : /^\d{1,3}$/.test(v)) set({ rowStart: v });
            }}
          />
        </div>
        <label className={styles.field}>
          <span>Orden de las filas</span>
          <Select
            size="sm"
            value={params.rowOrder}
            onChange={(v) => set({ rowOrder: v as GeneratorParams["rowOrder"] })}
            options={[
              { value: "front-to-back", label: "Desde el escenario hacia atrás" },
              { value: "back-to-front", label: "Desde atrás hacia el escenario" },
            ]}
          />
        </label>
        <div className={styles.fieldRow}>
          <label className={styles.field}>
            <span>Asientos</span>
            <Select
              size="sm"
              value={params.numbering}
              onChange={(v) => set({ numbering: v as GeneratorParams["numbering"] })}
              options={[
                { value: "ltr", label: "Izquierda → derecha" },
                { value: "rtl", label: "Derecha → izquierda" },
                { value: "odd-even-center", label: "Impares / pares desde el centro" },
              ]}
            />
          </label>
          <Num label="Primer número" value={params.seatStart} min={0} onChange={(v) => set({ seatStart: Math.max(0, Math.round(v)) })} />
        </div>
        <LiveText
          label="Prefijo del sector"
          initial={props.prefix}
          maxLength={8}
          placeholder="Ej: PB-"
          hint={`Izquierda y derecha se entienden mirando hacia el escenario. Ej. de etiqueta: ${result.seats[0]?.label ?? "—"}`}
          onValue={(text) => props.onPrefix(text.trim().replace(/[^A-Za-z0-9._-]/g, ""))}
        />
      </fieldset>

      <div className={styles.summary} data-error={blocked}>
        <b>{total.toLocaleString("es-CL")} asientos</b> en {result.rows.length} filas
        {result.clipped > 0 && <span> · {result.clipped.toLocaleString("es-CL")} recortados por la forma del sector</span>}
        {props.manualCount > 0 && <span> · se mantienen {props.manualCount} editados a mano</span>}
        {props.dropped > 0 && <span> · {props.dropped} omitidos porque chocan con asientos editados a mano</span>}
        {result.duplicates.length > 0 && (
          <span role="alert">
            {" "}
            · Etiquetas repetidas: {result.duplicates.slice(0, 5).join(", ")}
            {result.duplicates.length > 5 ? "…" : ""}. Cambia la numeración o el prefijo.
          </span>
        )}
        {total > GENERATOR_LIMITS.seats && <span role="alert"> · Supera el máximo de {GENERATOR_LIMITS.seats.toLocaleString("es-CL")} asientos.</span>}
      </div>

      <div className={styles.fieldRow}>
        <button type="button" className={styles.secondaryButton} onClick={props.onCancel}>
          Cancelar
        </button>
        <button type="button" className={styles.primaryButton} onClick={props.onApply} disabled={blocked}>
          Aplicar
        </button>
      </div>
    </section>
  );
}

