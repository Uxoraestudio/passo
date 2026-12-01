"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { MaterialIcon } from "@/components/icons";
import { SkeletonList } from "@/components/Skeleton";
import { useCanEdit } from "@/lib/access";
import {
  HERO_MAX_SLIDES,
  HeroUnavailable,
  bannerState,
  deleteBanner,
  emptyBanner,
  fetchHero,
  removeEventFromHero,
  saveBanner,
  saveHeroOrder,
  setBannerActive,
  uploadHeroImage,
  type BannerDraft,
  type HeroBanner,
  type HeroItem,
} from "@/lib/hero-data";
import ConfirmDialog from "./ConfirmDialog";
import EventImageField from "./EventImageField";
import formStyles from "./EventFormPage.module.css";
import styles from "./HeroContent.module.css";

const stateLabel = { live: "Visible", scheduled: "Programado", ended: "Terminó", paused: "Pausado" } as const;

const dateFmt = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const dayFmt = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short", year: "numeric" });

/** ISO → value for <input type="datetime-local"> (local time). */
function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);

const itemKey = (i: HeroItem) => `${i.kind}:${i.kind === "event" ? i.event.id : i.banner.id}`;

/** Shown on the web right now (published event, or banner live today). */
function isShown(i: HeroItem) {
  return i.kind === "event" ? i.event.status !== "borrador" : bannerState(i.banner) === "live";
}

type Errors = Partial<Record<"image_url" | "alt" | "cta" | "link_url" | "dates", string>>;

function validate(d: BannerDraft): Errors {
  const e: Errors = {};
  if (!d.image_url) e.image_url = "Sube la imagen para escritorio.";
  if (!d.alt.trim() && !d.title?.trim()) e.alt = "Describe la imagen (o ponle un título).";
  const label = d.cta_label?.trim() ?? "";
  const link = d.link_url?.trim() ?? "";
  if (label && !link) e.link_url = "Escribe a dónde lleva el botón.";
  if (link && !label) e.cta = "Escribe el texto del botón.";
  if (link && !/^(\/|https:\/\/)/.test(link)) e.link_url = "Usa una ruta del sitio (/eventos/) o un enlace https://";
  if (d.starts_at && d.ends_at && new Date(d.ends_at) <= new Date(d.starts_at)) e.dates = "El fin debe ser después del inicio.";
  return e;
}

/**
 * Apariencia → Hero: the slides of the home hero. Events come from «Mostrar en
 * hero» in each event; banners are made here. One order for both.
 */
export default function HeroContent() {
  const canEdit = useCanEdit("apariencia");
  const [items, setItems] = useState<HeroItem[] | null>(null);
  const [state, setState] = useState<"ready" | "unavailable" | "error">("ready");
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);

  const [draft, setDraft] = useState<BannerDraft | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const [toDelete, setToDelete] = useState<HeroBanner | null>(null);
  const [toRemove, setToRemove] = useState<{ id: string; title: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await fetchHero());
      setState("ready");
    } catch (e) {
      setState(e instanceof HeroUnavailable ? "unavailable" : "error");
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(load, 0);
    return () => window.clearTimeout(id);
  }, [load]);

  const flash = (tone: "ok" | "error", text: string) => {
    setNotice({ tone, text });
    window.setTimeout(() => setNotice(null), 4500);
  };

  // Position each slide takes on the web (only the shown ones count).
  const webPosition = useMemo(() => {
    const map = new Map<string, number>();
    let n = 0;
    for (const i of items ?? []) if (isShown(i)) map.set(itemKey(i), ++n);
    return map;
  }, [items]);

  const move = async (index: number, delta: -1 | 1) => {
    if (!items) return;
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    const previous = items;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    setItems(next);
    setSavingOrder(true);
    try {
      await saveHeroOrder(next);
    } catch (e) {
      setItems(previous);
      flash("error", e instanceof Error ? e.message : "No pudimos guardar el orden.");
    } finally {
      setSavingOrder(false);
    }
  };

  const openNew = () => {
    setDraft({ ...emptyBanner });
    setErrors({});
    setFormError("");
  };

  const openEdit = (b: HeroBanner) => {
    setDraft({
      id: b.id,
      eyebrow: b.eyebrow ?? "",
      title: b.title ?? "",
      subtitle: b.subtitle ?? "",
      cta_label: b.cta_label ?? "",
      link_url: b.link_url ?? "",
      image_url: b.image_url,
      mobile_image_url: b.mobile_image_url ?? "",
      alt: b.alt,
      is_active: b.is_active,
      starts_at: b.starts_at,
      ends_at: b.ends_at,
    });
    setErrors({});
    setFormError("");
  };

  const set = <K extends keyof BannerDraft>(key: K, value: BannerDraft[K]) => {
    setDraft((d) => (d ? { ...d, [key]: value } : d));
    setErrors((e) => ({ ...e, [key === "cta_label" ? "cta" : key === "starts_at" || key === "ends_at" ? "dates" : key]: undefined }));
  };

  const submit = async () => {
    if (!draft) return;
    const e = validate(draft);
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    setFormError("");
    try {
      // New banners go to the end of the hero.
      const nextOrder = (items?.length ?? 0) + 1;
      await saveBanner({ ...draft, alt: draft.alt.trim() || draft.title?.trim() || "" }, nextOrder);
      flash("ok", draft.id ? "Banner actualizado." : "Banner creado. Lo verás en el sitio en menos de un minuto.");
      setDraft(null);
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "No pudimos guardar el banner.");
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (b: HeroBanner) => {
    try {
      await setBannerActive(b.id, !b.is_active);
      flash("ok", b.is_active ? "Banner pausado: ya no se muestra." : "Banner activado.");
      await load();
    } catch (err) {
      flash("error", err instanceof Error ? err.message : "No pudimos actualizar el banner.");
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    setBusy(true);
    try {
      await deleteBanner(toDelete.id);
      flash("ok", "Banner eliminado.");
      setToDelete(null);
      await load();
    } catch (err) {
      flash("error", err instanceof Error ? err.message : "No pudimos eliminar el banner.");
    } finally {
      setBusy(false);
    }
  };

  const confirmRemove = async () => {
    if (!toRemove) return;
    setBusy(true);
    try {
      await removeEventFromHero(toRemove.id);
      flash("ok", `«${toRemove.title}» ya no aparece en el hero.`);
      setToRemove(null);
      await load();
    } catch (err) {
      flash("error", err instanceof Error ? err.message : "No pudimos quitar el evento.");
    } finally {
      setBusy(false);
    }
  };

  const shownCount = webPosition.size;

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h2 className={styles.title}>Hero de la portada</h2>
          <p className={styles.subtitle}>
            Las diapositivas grandes del inicio de aforiq.cl: eventos marcados con «Mostrar en hero» y banners propios, en el orden que elijas.
          </p>
        </div>
        {canEdit && state === "ready" && (
          <button type="button" className={styles.primary} onClick={openNew}>
            <MaterialIcon decorative name="add_photo_alternate" />
            Nuevo banner
          </button>
        )}
      </div>

      <div className={styles.notice} role="status" aria-live="polite" data-tone={notice?.tone}>
        {notice?.text}
      </div>

      {state === "unavailable" ? (
        <p className={styles.empty}>Los banners se activan cuando se aplique la actualización de base de datos del hero.</p>
      ) : state === "error" ? (
        <div className={styles.empty} role="alert">
          No pudimos cargar el hero.{" "}
          <button type="button" className={styles.linkBtn} onClick={load}>
            Reintentar
          </button>
        </div>
      ) : items === null ? (
        <SkeletonList rows={4} label="Cargando el hero…" />
      ) : items.length === 0 ? (
        <div className={styles.empty}>
          <MaterialIcon decorative name="view_carousel" />
          <p>
            El hero está vacío. Crea un banner o marca «Mostrar en hero» en un evento.
          </p>
        </div>
      ) : (
        <>
          <p className={styles.summary}>
            {shownCount} {shownCount === 1 ? "diapositiva visible" : "diapositivas visibles"} hoy
            {shownCount > HERO_MAX_SLIDES && ` · el sitio muestra solo las primeras ${HERO_MAX_SLIDES}`}.
          </p>
          <ol className={styles.list} aria-busy={savingOrder}>
            {items.map((item, index) => {
              const key = itemKey(item);
              const pos = webPosition.get(key);
              const overLimit = pos != null && pos > HERO_MAX_SLIDES;
              const isEvent = item.kind === "event";
              const title = isEvent ? item.event.title : item.banner.title || item.banner.alt;
              const image = isEvent ? item.event.image : item.banner.image_url;
              const bState = isEvent ? null : bannerState(item.banner);
              return (
                <li key={key} className={styles.item} data-hidden={pos == null || overLimit ? "" : undefined}>
                  <span className={styles.position} aria-label={pos && !overLimit ? `Posición ${pos} en el sitio` : "No se muestra"}>
                    {pos && !overLimit ? pos : "—"}
                  </span>
                  <div className={styles.thumb}>
                    {image ? (
                      <Image src={image} alt="" fill sizes="128px" className={styles.thumbImg} unoptimized />
                    ) : (
                      <MaterialIcon decorative name="image" />
                    )}
                  </div>
                  <div className={styles.info}>
                    <div className={styles.tags}>
                      <span className={styles.kind} data-kind={item.kind}>
                        {isEvent ? "Evento" : "Banner"}
                      </span>
                      {isEvent ? (
                        item.event.status === "borrador" && <span className={styles.state} data-state="paused">Borrador · no se muestra</span>
                      ) : (
                        <span className={styles.state} data-state={bState}>
                          {stateLabel[bState!]}
                        </span>
                      )}
                      {overLimit && <span className={styles.state} data-state="paused">Fuera del máximo de {HERO_MAX_SLIDES}</span>}
                    </div>
                    <b className={styles.itemTitle}>{title}</b>
                    <small className={styles.meta}>
                      {isEvent
                        ? dayFmt.format(new Date(item.event.event_date))
                        : [
                            item.banner.starts_at ? `Desde ${dateFmt.format(new Date(item.banner.starts_at))}` : null,
                            item.banner.ends_at ? `hasta ${dateFmt.format(new Date(item.banner.ends_at))}` : null,
                            item.banner.cta_label ? `Botón «${item.banner.cta_label}» → ${item.banner.link_url}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ") || "Sin fechas: se muestra mientras esté activo"}
                    </small>
                  </div>
                  {canEdit && (
                    <div className={styles.actions}>
                      <div className={styles.moveBtns}>
                        <button type="button" onClick={() => move(index, -1)} disabled={index === 0 || savingOrder} aria-label={`Subir ${title}`}>
                          <MaterialIcon decorative name="arrow_upward" />
                        </button>
                        <button
                          type="button"
                          onClick={() => move(index, 1)}
                          disabled={index === items.length - 1 || savingOrder}
                          aria-label={`Bajar ${title}`}
                        >
                          <MaterialIcon decorative name="arrow_downward" />
                        </button>
                      </div>
                      {item.kind === "event" ? (
                        <>
                          <Link href={`/eventos/${item.event.id}/editar/`} className={styles.linkBtn}>
                            Editar evento
                          </Link>
                          <button type="button" className={styles.dangerBtn} onClick={() => setToRemove({ id: item.event.id, title: item.event.title })}>
                            Quitar
                          </button>
                        </>
                      ) : (
                        <>
                          <button type="button" className={styles.linkBtn} onClick={() => openEdit(item.banner)}>
                            Editar
                          </button>
                          <button type="button" className={styles.linkBtn} onClick={() => toggleActive(item.banner)}>
                            {item.banner.is_active ? "Pausar" : "Activar"}
                          </button>
                          <button type="button" className={styles.dangerBtn} onClick={() => setToDelete(item.banner)}>
                            Eliminar
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      )}

      <ConfirmDialog
        open={draft !== null}
        kind="form"
        wide
        icon="add_photo_alternate"
        title={draft?.id ? "Editar banner" : "Nuevo banner"}
        busy={saving}
        onClose={() => setDraft(null)}
        actions={[
          { label: "Cancelar", variant: "soft", onClick: () => setDraft(null) },
          { label: draft?.id ? "Guardar cambios" : "Crear banner", variant: "primary", onClick: submit, busyLabel: "Guardando…" },
        ]}
      >
        {draft && (
          <div className={styles.form}>
            <div className={styles.twoCols}>
              <div>
                <EventImageField
                  label="Imagen para escritorio — 1600 × 900 px · 16:9"
                  hint="Se usa en computadores y tablets."
                  value={draft.image_url}
                  onChange={(url) => set("image_url", url)}
                  upload={uploadHeroImage}
                />
                {errors.image_url && <p className={formStyles.fieldError}>{errors.image_url}</p>}
              </div>
              <EventImageField
                label="Imagen para teléfonos — 1080 × 1620 px · 2:3 vertical"
                hint="Opcional: si falta, se recorta la horizontal. Deja el motivo arriba y al centro: abajo va el texto."
                value={draft.mobile_image_url ?? ""}
                onChange={(url) => set("mobile_image_url", url)}
                upload={uploadHeroImage}
              />
            </div>
            <RatioWarning url={draft.image_url} expected={16 / 9} label="16:9" where="en computadores" />
            <RatioWarning url={draft.mobile_image_url ?? ""} expected={2 / 3} label="2:3 vertical" where="en teléfonos" />

            <p className={styles.formHint}>El texto es opcional: sin título, el banner muestra solo la imagen.</p>
            <label className={formStyles.field}>
              <span className={formStyles.label}>Antetítulo (opcional)</span>
              <input value={draft.eyebrow ?? ""} maxLength={40} placeholder="Ej: Nuevo" onChange={(e) => set("eyebrow", e.target.value)} />
            </label>
            <label className={formStyles.field}>
              <span className={formStyles.label}>Título (opcional)</span>
              <input data-autofocus value={draft.title ?? ""} maxLength={90} placeholder="Ej: Vende tus eventos con Aforiq" onChange={(e) => set("title", e.target.value)} />
            </label>
            <label className={formStyles.field}>
              <span className={formStyles.label}>Subtítulo (opcional)</span>
              <input value={draft.subtitle ?? ""} maxLength={180} onChange={(e) => set("subtitle", e.target.value)} />
            </label>

            <div className={styles.twoCols}>
              <label className={formStyles.field}>
                <span className={formStyles.label}>Texto del botón (opcional)</span>
                <input
                  value={draft.cta_label ?? ""}
                  maxLength={30}
                  placeholder="Ej: Conoce más"
                  aria-invalid={errors.cta ? true : undefined}
                  onChange={(e) => set("cta_label", e.target.value)}
                />
                {errors.cta && <p className={formStyles.fieldError}>{errors.cta}</p>}
              </label>
              <label className={formStyles.field}>
                <span className={formStyles.label}>Enlace del botón</span>
                <input
                  value={draft.link_url ?? ""}
                  placeholder="/organizadores/ o https://…"
                  aria-invalid={errors.link_url ? true : undefined}
                  onChange={(e) => set("link_url", e.target.value)}
                />
                {errors.link_url && <p className={formStyles.fieldError}>{errors.link_url}</p>}
              </label>
            </div>

            <label className={formStyles.field}>
              <span className={formStyles.label}>Descripción de la imagen</span>
              <input
                value={draft.alt}
                maxLength={160}
                placeholder={draft.title?.trim() ? `Si la dejas vacía se usa el título` : "Qué muestra la imagen, para lectores de pantalla"}
                aria-invalid={errors.alt ? true : undefined}
                onChange={(e) => set("alt", e.target.value)}
              />
              {errors.alt && <p className={formStyles.fieldError}>{errors.alt}</p>}
            </label>

            <div className={styles.twoCols}>
              <label className={formStyles.field}>
                <span className={formStyles.label}>Mostrar desde (opcional)</span>
                <input type="datetime-local" value={toLocalInput(draft.starts_at)} onChange={(e) => set("starts_at", fromLocalInput(e.target.value))} />
              </label>
              <label className={formStyles.field}>
                <span className={formStyles.label}>Mostrar hasta (opcional)</span>
                <input type="datetime-local" value={toLocalInput(draft.ends_at)} onChange={(e) => set("ends_at", fromLocalInput(e.target.value))} />
              </label>
            </div>
            {errors.dates && <p className={formStyles.fieldError}>{errors.dates}</p>}

            <label className={styles.check}>
              <input type="checkbox" checked={draft.is_active} onChange={(e) => set("is_active", e.target.checked)} />
              Activo
            </label>

            {formError && (
              <p className={formStyles.fieldError} role="alert">
                {formError}
              </p>
            )}
          </div>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={toDelete !== null}
        icon="delete"
        title="¿Eliminar este banner?"
        busy={busy}
        onClose={() => setToDelete(null)}
        actions={[
          { label: "Cancelar", variant: "soft", onClick: () => setToDelete(null), autoFocus: true },
          { label: "Eliminar banner", variant: "danger", onClick: confirmDelete, busyLabel: "Eliminando…" },
        ]}
      >
        <p>
          «{toDelete?.title || toDelete?.alt}» deja de mostrarse y no se puede recuperar. Si solo quieres ocultarlo por un tiempo, usa Pausar.
        </p>
      </ConfirmDialog>

      <ConfirmDialog
        open={toRemove !== null}
        icon="hide_image"
        title="¿Quitar el evento del hero?"
        busy={busy}
        onClose={() => setToRemove(null)}
        actions={[
          { label: "Cancelar", variant: "soft", onClick: () => setToRemove(null), autoFocus: true },
          { label: "Quitar del hero", variant: "danger", onClick: confirmRemove, busyLabel: "Quitando…" },
        ]}
      >
        <p>
          «{toRemove?.title}» sigue publicado y a la venta; solo deja de aparecer en el hero. Puedes volver a marcar «Mostrar en hero» en el evento.
        </p>
      </ConfirmDialog>
    </div>
  );
}

/**
 * The hero fills its frame (cover): an image far from the expected shape
 * loses its edges, so text drawn on the image can be cut. Says so after upload.
 */
function RatioWarning({ url, expected, label, where }: { url: string; expected: number; label: string; where: string }) {
  const [ratio, setRatio] = useState<{ url: string; value: number } | null>(null);
  useEffect(() => {
    if (!url) return;
    const img = new window.Image();
    img.onload = () => setRatio({ url, value: img.naturalWidth / img.naturalHeight });
    img.src = url;
  }, [url]);
  if (!url || !ratio || ratio.url !== url) return null;
  const off = Math.abs(ratio.value - expected) / expected;
  if (off < 0.15) return null;
  const crop = ratio.value > expected ? "los costados" : "arriba y abajo";
  return (
    <p className={styles.warn} role="status">
      <MaterialIcon decorative name="crop" />
      Esta imagen no es {label}: {where} se recortarán {crop}. Si tiene texto o un logo en los bordes, puede quedar cortado.
    </p>
  );
}
