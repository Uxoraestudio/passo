"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MaterialIcon } from "@/components/icons";
import Select from "@/components/Select";
import ConfirmDialog from "@/components/dashboard/ConfirmDialog";
import { createVenue } from "@/lib/venues-data";
import { createVenueMapDraft, saveVenueMap } from "@/lib/venue-maps-data";
import { GENERATOR_LIMITS } from "./seatGenerator";
import { emptyZone } from "./zoneBuilder";
import { VENUE_TEMPLATES, buildTemplateContent, templateById, templateCapacity, zoneSeats, type TemplateZone, type VenueTemplate } from "./venueTemplates";
import styles from "./VenueWizard.module.css";

const STEPS = ["Datos", "Tipo de recinto", "Zonas", "Confirmar"] as const;

const num = (v: string) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
};

/**
 * «Nuevo recinto», step by step: its details, a type to start from (teatro,
 * auditorio, estadio, club or blank), its zones with their numbers, and a
 * summary. Creates the venue with a first draft of its plan and opens it.
 */
export default function VenueWizard({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [info, setInfo] = useState({ name: "", city: "", address: "" });
  const [templateId, setTemplateId] = useState<VenueTemplate["id"]>("teatro");
  const [zones, setZones] = useState<TemplateZone[]>(() => templateById("teatro").zones);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Each opening starts clean.
  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => {
      setStep(0);
      setInfo({ name: "", city: "", address: "" });
      setTemplateId("teatro");
      setZones(templateById("teatro").zones);
      setError("");
      setBusy(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [open]);

  const template = templateById(templateId);
  const total = templateCapacity(zones);

  const pickTemplate = (id: VenueTemplate["id"]) => {
    setTemplateId(id);
    setZones(templateById(id).zones);
    setError("");
  };

  const setZone = (i: number, patch: Partial<TemplateZone>) => {
    setZones((list) => list.map((z, k) => (k === i ? { ...z, ...patch } : z)));
    setError("");
  };

  const addZone = () =>
    setZones((list) => [...list, { ...emptyZone, name: `Zona ${list.length + 1}`, rows: 10, seatsPerRow: 20 }]);

  const validate = (): string => {
    if (step === 0 && (!info.name.trim() || !info.city.trim())) return "Escribe el nombre y la ciudad del recinto.";
    if (step === 2) {
      const names = zones.map((z) => z.name.trim().toLowerCase());
      if (zones.some((z) => !z.name.trim())) return "Cada zona necesita un nombre.";
      if (new Set(names).size !== names.length) return "Hay dos zonas con el mismo nombre.";
      if (zones.some((z) => zoneSeats(z) < 1)) return "Cada zona necesita asientos o capacidad.";
      if (zones.some((z) => z.kind === "SEATED" && zoneSeats(z) > GENERATOR_LIMITS.seats))
        return `Una zona admite hasta ${GENERATOR_LIMITS.seats.toLocaleString("es-CL")} asientos.`;
    }
    return "";
  };

  const next = () => {
    const problem = validate();
    if (problem) return setError(problem);
    setError("");
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };

  const back = () => {
    setError("");
    setStep((s) => Math.max(0, s - 1));
  };

  const create = async () => {
    setBusy(true);
    setError("");
    let venueId: string | null = null;
    try {
      const venue = await createVenue({ name: info.name.trim(), city: info.city.trim(), address: info.address });
      venueId = venue.id;
      if (zones.length > 0 || template.stage) {
        const draft = await createVenueMapDraft(venue.id);
        await saveVenueMap(draft.id, buildTemplateContent(template, zones));
      }
      router.push(`/recintos/${venue.id}/plano/`);
    } catch {
      if (venueId) {
        // The venue exists; its plan can be made in the editor.
        router.push(`/recintos/${venueId}/plano/`);
        return;
      }
      setError("No pudimos crear el recinto. Inténtalo de nuevo.");
      setBusy(false);
    }
  };

  const last = step === STEPS.length - 1;

  return (
    <ConfirmDialog
      open={open}
      kind="form"
      wide
      icon="stadium"
      title="Nuevo recinto"
      busy={busy}
      onClose={onClose}
      actions={[
        last
          ? { label: "Crear recinto y abrir plano", variant: "primary", onClick: create, busyLabel: "Creando…" }
          : { label: "Siguiente", variant: "primary", onClick: next },
        step === 0 ? { label: "Cancelar", variant: "soft", onClick: onClose } : { label: "Atrás", variant: "soft", onClick: back },
      ]}
    >
      <div className={styles.wizard}>
        <ol className={styles.steps} aria-label="Pasos">
          {STEPS.map((label, i) => (
            <li key={label} data-state={i < step ? "done" : i === step ? "current" : "todo"} aria-current={i === step ? "step" : undefined}>
              <span>{i < step ? <MaterialIcon decorative name="check" /> : i + 1}</span>
              {label}
            </li>
          ))}
        </ol>

        {step === 0 && (
          <div className={styles.body}>
            <label className={styles.field}>
              <span>Nombre</span>
              <input data-autofocus value={info.name} maxLength={80} placeholder="Ej: Teatro Municipal de Viña" onChange={(e) => setInfo({ ...info, name: e.target.value })} />
            </label>
            <div className={styles.row}>
              <label className={styles.field}>
                <span>Ciudad</span>
                <input value={info.city} maxLength={60} placeholder="Ej: Viña del Mar" onChange={(e) => setInfo({ ...info, city: e.target.value })} />
              </label>
              <label className={styles.field}>
                <span>Dirección (opcional)</span>
                <input value={info.address} maxLength={120} placeholder="Ej: Av. Libertad 250" onChange={(e) => setInfo({ ...info, address: e.target.value })} />
              </label>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className={styles.body}>
            <p className={styles.lead}>Elige el tipo más parecido: después ajustas las zonas y en el plano mueves todo a su lugar.</p>
            <div className={styles.templates} role="radiogroup" aria-label="Tipo de recinto">
              {VENUE_TEMPLATES.map((t) => {
                const cap = templateCapacity(t.zones);
                return (
                  <button key={t.id} type="button" role="radio" aria-checked={t.id === templateId} className={styles.template} onClick={() => pickTemplate(t.id)}>
                    <MaterialIcon decorative name={t.icon} />
                    <b>{t.name}</b>
                    <small>{t.description}</small>
                    <em>
                      {t.zones.length ? `${t.zones.length} zonas · ${cap.toLocaleString("es-CL")} lugares` : "Empiezas desde cero"}
                    </em>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className={styles.body}>
            <p className={styles.lead}>
              {zones.length ? "Ajusta los nombres y los números de cada zona. La distribución fila por fila, la numeración y los pasillos se cambian después en el plano." : "Este recinto empieza sin zonas. Puedes agregarlas aquí o después en el plano."}
            </p>
            <ul className={styles.zones}>
              {zones.map((z, i) => (
                <li key={i} className={styles.zone}>
                  <label className={`${styles.field} ${styles.zoneName}`}>
                    <span>Nombre</span>
                    <input value={z.name} maxLength={60} onChange={(e) => setZone(i, { name: e.target.value })} />
                  </label>
                  <label className={styles.field}>
                    <span>Tipo</span>
                    <Select
                      size="sm"
                      value={z.kind}
                      aria-label={`Tipo de ${z.name}`}
                      onChange={(v) => setZone(i, { kind: v as TemplateZone["kind"] })}
                      options={[
                        { value: "SEATED", label: "Asientos numerados" },
                        { value: "GENERAL_ADMISSION", label: "Entrada general" },
                      ]}
                    />
                  </label>
                  {z.kind === "SEATED" ? (
                    <>
                      <label className={styles.field}>
                        <span>Filas</span>
                        <input type="number" min={1} max={GENERATOR_LIMITS.rows} inputMode="numeric" value={z.rows || ""} onChange={(e) => setZone(i, { rows: Math.min(GENERATOR_LIMITS.rows, num(e.target.value)), seatsPerRowList: null })} />
                      </label>
                      <label className={styles.field}>
                        <span>Asientos por fila</span>
                        <input
                          type="number"
                          min={1}
                          max={GENERATOR_LIMITS.seatsPerRow}
                          inputMode="numeric"
                          value={z.seatsPerRow || ""}
                          onChange={(e) => setZone(i, { seatsPerRow: Math.min(GENERATOR_LIMITS.seatsPerRow, num(e.target.value)), seatsPerRowList: null })}
                        />
                      </label>
                    </>
                  ) : (
                    <label className={`${styles.field} ${styles.span2}`}>
                      <span>Personas</span>
                      <input type="number" min={1} inputMode="numeric" value={z.capacity || ""} onChange={(e) => setZone(i, { capacity: num(e.target.value) })} />
                    </label>
                  )}
                  <span className={styles.zoneTotal}>
                    <b>{zoneSeats(z).toLocaleString("es-CL")}</b>
                    {z.kind === "SEATED" ? "asientos" : "personas"}
                  </span>
                  <button type="button" className={styles.remove} onClick={() => setZones((list) => list.filter((_, k) => k !== i))} aria-label={`Quitar ${z.name}`}>
                    <MaterialIcon decorative name="close" />
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" className={styles.add} onClick={addZone}>
              <MaterialIcon decorative name="add" />
              Agregar zona
            </button>
            <p className={styles.total}>
              Capacidad total <b>{total.toLocaleString("es-CL")}</b>
            </p>
          </div>
        )}

        {step === 3 && (
          <div className={styles.body}>
            <dl className={styles.summary}>
              <div>
                <dt>Recinto</dt>
                <dd>
                  {info.name.trim()} · {info.city.trim()}
                  {info.address.trim() ? ` · ${info.address.trim()}` : ""}
                </dd>
              </div>
              <div>
                <dt>Tipo</dt>
                <dd>{template.name}</dd>
              </div>
              <div>
                <dt>Zonas</dt>
                <dd>
                  {zones.length
                    ? zones.map((z) => `${z.name} (${zoneSeats(z).toLocaleString("es-CL")} ${z.kind === "SEATED" ? `asientos, ${z.rows} filas` : "personas"})`).join(" · ")
                    : "Ninguna por ahora"}
                </dd>
              </div>
              <div>
                <dt>Capacidad</dt>
                <dd>
                  <b>{total.toLocaleString("es-CL")}</b> lugares
                </dd>
              </div>
            </dl>
            <p className={styles.lead}>
              Se abrirá el plano como borrador{template.stage ? ", con el escenario y las zonas ya ubicadas" : ""}. Ahí puedes subir la imagen real del lugar, mover y girar las zonas, y
              publicar cuando esté listo.
            </p>
          </div>
        )}

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </div>
    </ConfirmDialog>
  );
}
