"use client";

import { useEffect, useState } from "react";
import Select from "@/components/Select";
import ConfirmDialog from "@/components/dashboard/ConfirmDialog";
import { GENERATOR_LIMITS, rowLabelFor, seatLabel, seatNumbers } from "./seatGenerator";
import { emptyZone, rowCounts, zoneTotal, type ZoneForm } from "./zoneBuilder";
import styles from "./VenueEditor.module.css";

const parseList = (text: string) =>
  text
    .split(/[,\s]+/)
    .map((t) => Number.parseInt(t, 10))
    .filter((n) => Number.isFinite(n) && n > 0);

const n = (v: string, fallback = 0) => {
  const x = Number.parseInt(v, 10);
  return Number.isFinite(x) ? x : fallback;
};

/**
 * «Nueva zona»: a zone described by its numbers. Seated: how many rows, how
 * many seats in each and how they're numbered, with the total always in
 * sight. General admission: how many people fit.
 */
export default function NewZoneDialog({
  open,
  existingNames,
  onClose,
  onCreate,
}: {
  open: boolean;
  existingNames: string[];
  onClose: () => void;
  onCreate: (form: ZoneForm) => void;
}) {
  const [form, setForm] = useState<ZoneForm>(emptyZone);
  const [perRow, setPerRow] = useState(false);
  const [aislesText, setAislesText] = useState("");
  const [error, setError] = useState("");

  // Each opening starts clean.
  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => {
      setForm(emptyZone);
      setPerRow(false);
      setAislesText("");
      setError("");
    }, 0);
    return () => window.clearTimeout(id);
  }, [open]);

  const set = (patch: Partial<ZoneForm>) => {
    setForm((f) => ({ ...f, ...patch }));
    setError("");
  };

  const seated = form.kind === "SEATED";
  const counts = rowCounts(form);
  const total = zoneTotal(form);
  const labelOf = (i: number) => rowLabelFor(form.rowOrder === "front-to-back" ? i : counts.length - 1 - i, form.rowLabels, form.rowStart);
  const range = (i: number) => {
    const count = counts[i];
    if (!count) return "sin asientos";
    const nums = seatNumbers(count, form.numbering, form.seatStart);
    const row = labelOf(i);
    const first = seatLabel(form.prefix, row, nums[0], form.rowLabels);
    const last = seatLabel(form.prefix, row, nums[nums.length - 1], form.rowLabels);
    return count === 1 ? first : `${first} … ${last}`;
  };

  const setRows = (rows: number) => {
    const r = Math.max(1, Math.min(GENERATOR_LIMITS.rows, rows));
    set({ rows: r, seatsPerRowList: form.seatsPerRowList ? Array.from({ length: r }, (_, i) => form.seatsPerRowList?.[i] ?? form.seatsPerRow) : null });
  };

  const togglePerRow = (on: boolean) => {
    setPerRow(on);
    set({ seatsPerRowList: on ? Array.from({ length: counts.length }, () => form.seatsPerRow) : null });
  };

  const submit = () => {
    const name = form.name.trim();
    if (name && existingNames.some((x) => x.toLowerCase() === name.toLowerCase())) {
      setError(`Ya hay una zona llamada «${name}». Usa otro nombre.`);
      return;
    }
    if (seated) {
      if (total < 1) return setError("La zona necesita al menos un asiento.");
      if (total > GENERATOR_LIMITS.seats) return setError(`Una zona admite hasta ${GENERATOR_LIMITS.seats.toLocaleString("es-CL")} asientos.`);
    } else if (total < 1) {
      return setError("Indica cuántas personas caben.");
    }
    onCreate({ ...form, aisles: parseList(aislesText) });
  };

  return (
    <ConfirmDialog
      open={open}
      kind="form"
      wide
      icon="event_seat"
      title="Nueva zona"
      onClose={onClose}
      actions={[
        { label: "Cancelar", variant: "soft", onClick: onClose },
        {
          label: seated ? `Crear zona · ${total.toLocaleString("es-CL")} asientos` : `Crear zona · ${total.toLocaleString("es-CL")} personas`,
          variant: "primary",
          onClick: submit,
        },
      ]}
    >
      <div className={styles.zoneForm}>
        <div className={styles.segmented} role="radiogroup" aria-label="Tipo de zona">
          <button type="button" role="radio" aria-checked={seated} onClick={() => set({ kind: "SEATED" })}>
            Con asientos numerados
          </button>
          <button type="button" role="radio" aria-checked={!seated} onClick={() => set({ kind: "GENERAL_ADMISSION" })}>
            Entrada general
          </button>
        </div>

        <div className={styles.fieldRow}>
          <label className={styles.field}>
            <span>Nombre</span>
            <input data-autofocus value={form.name} maxLength={60} placeholder={seated ? "Ej: Platea baja" : "Ej: Cancha"} onChange={(e) => set({ name: e.target.value })} />
          </label>
          <label className={styles.field}>
            <span>Abreviatura (opcional)</span>
            <input value={form.shortLabel} maxLength={12} placeholder={seated ? "Ej: PB" : "Ej: CAN"} onChange={(e) => set({ shortLabel: e.target.value })} />
          </label>
        </div>

        {!seated ? (
          <label className={styles.field}>
            <span>¿Cuántas personas caben?</span>
            <input type="number" min={1} inputMode="numeric" value={form.capacity || ""} onChange={(e) => set({ capacity: n(e.target.value) })} />
            <small>Sin asientos: el comprador elige la zona y cantidad, no un lugar.</small>
          </label>
        ) : (
          <>
            <fieldset className={styles.group}>
              <legend>Filas</legend>
              <div className={styles.fieldRow3}>
                <label className={styles.field}>
                  <span>Cantidad de filas</span>
                  <input type="number" min={1} max={GENERATOR_LIMITS.rows} inputMode="numeric" value={form.rows || ""} onChange={(e) => setRows(n(e.target.value, 1))} />
                </label>
                <label className={styles.field}>
                  <span>Se llaman</span>
                  <Select
                    size="sm"
                    value={form.rowLabels}
                    onChange={(v) => set({ rowLabels: v as ZoneForm["rowLabels"], rowStart: v === "letters" ? "A" : "1" })}
                    options={[
                      { value: "letters", label: "A, B, C…" },
                      { value: "numbers", label: "1, 2, 3…" },
                    ]}
                  />
                </label>
                <label className={styles.field}>
                  <span>Primera fila</span>
                  <input
                    key={form.rowLabels}
                    defaultValue={form.rowStart}
                    maxLength={form.rowLabels === "letters" ? 2 : 3}
                    onChange={(e) => {
                      const v = e.target.value.trim().toUpperCase();
                      if (form.rowLabels === "letters" ? /^[A-Z]{1,2}$/.test(v) : /^\d{1,3}$/.test(v)) set({ rowStart: v });
                    }}
                  />
                </label>
              </div>
              <label className={styles.field}>
                <span>La fila {form.rowStart} está</span>
                <Select
                  size="sm"
                  value={form.rowOrder}
                  onChange={(v) => set({ rowOrder: v as ZoneForm["rowOrder"] })}
                  options={[
                    { value: "front-to-back", label: "Adelante, junto al escenario" },
                    { value: "back-to-front", label: "Atrás, la más lejana al escenario" },
                  ]}
                />
              </label>
            </fieldset>

            <fieldset className={styles.group}>
              <legend>Asientos</legend>
              <div className={styles.segmented} role="radiogroup" aria-label="Asientos por fila">
                <button type="button" role="radio" aria-checked={!perRow} onClick={() => togglePerRow(false)}>
                  Todas las filas iguales
                </button>
                <button type="button" role="radio" aria-checked={perRow} onClick={() => togglePerRow(true)}>
                  Distinto por fila
                </button>
              </div>
              {!perRow ? (
                <label className={styles.field}>
                  <span>Asientos por fila</span>
                  <input
                    type="number"
                    min={1}
                    max={GENERATOR_LIMITS.seatsPerRow}
                    inputMode="numeric"
                    value={form.seatsPerRow || ""}
                    onChange={(e) => set({ seatsPerRow: Math.min(GENERATOR_LIMITS.seatsPerRow, n(e.target.value)) })}
                  />
                </label>
              ) : (
                <div className={styles.rowGrid} role="group" aria-label="Asientos en cada fila">
                  {counts.map((count, i) => (
                    <label key={i} className={styles.rowCell}>
                      <span>Fila {labelOf(i)}</span>
                      <input
                        type="number"
                        min={0}
                        max={GENERATOR_LIMITS.seatsPerRow}
                        inputMode="numeric"
                        value={form.seatsPerRowList?.[i] ?? count}
                        onChange={(e) => {
                          const list = [...(form.seatsPerRowList ?? counts)];
                          list[i] = Math.min(GENERATOR_LIMITS.seatsPerRow, Math.max(0, n(e.target.value)));
                          set({ seatsPerRowList: list });
                        }}
                      />
                    </label>
                  ))}
                </div>
              )}
              <div className={styles.fieldRow}>
                <label className={styles.field}>
                  <span>Numeración</span>
                  <Select
                    size="sm"
                    value={form.numbering}
                    onChange={(v) => set({ numbering: v as ZoneForm["numbering"] })}
                    options={[
                      { value: "ltr", label: "De izquierda a derecha" },
                      { value: "rtl", label: "De derecha a izquierda" },
                      { value: "odd-even-center", label: "Impares a la izquierda, pares a la derecha" },
                    ]}
                  />
                </label>
                <label className={styles.field}>
                  <span>Primer número</span>
                  <input type="number" min={0} inputMode="numeric" value={form.seatStart} onChange={(e) => set({ seatStart: Math.max(0, n(e.target.value, 1)) })} />
                </label>
              </div>
              <div className={styles.fieldRow}>
                <label className={styles.field}>
                  <span>Pasillo después del asiento (opcional)</span>
                  <input value={aislesText} placeholder="Ej: 6, 14" onChange={(e) => setAislesText(e.target.value)} />
                </label>
                <label className={styles.field}>
                  <span>Prefijo (opcional)</span>
                  <input value={form.prefix} maxLength={8} placeholder="Ej: PB-" onChange={(e) => set({ prefix: e.target.value.replace(/[^A-Za-z0-9._-]/g, "") })} />
                </label>
              </div>
              <p className={styles.hint}>Izquierda y derecha se entienden mirando hacia el escenario, como el público.</p>
            </fieldset>
          </>
        )}

        <div className={styles.zoneTotal} aria-live="polite">
          <b>{total.toLocaleString("es-CL")}</b>
          <span>
            {seated ? `asientos en ${counts.length} ${counts.length === 1 ? "fila" : "filas"}` : total === 1 ? "persona" : "personas"}
          </span>
          {seated && total > 0 && (
            <small>
              Fila {labelOf(0)}: {range(0)}
              {counts.length > 1 && (
                <>
                  {" · "}Fila {labelOf(counts.length - 1)}: {range(counts.length - 1)}
                </>
              )}
            </small>
          )}
        </div>

        <p className={styles.muted}>
          {seated
            ? "La zona aparecerá en el plano mirando hacia el escenario (si ya lo pusiste). Después la arrastras a su lugar, la giras con las esquinas del recuadro y, si hace falta, cambias sus filas y asientos desde el panel."
            : "La zona aparecerá en el plano como un rectángulo. Después la arrastras a su lugar y ajustas su forma moviendo sus puntos."}
        </p>

        {error && (
          <p className={styles.formError} role="alert">
            {error}
          </p>
        )}
      </div>
    </ConfirmDialog>
  );
}
