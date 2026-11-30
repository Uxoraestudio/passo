"use client";

import { useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import VenueMap from "@/components/VenueMap";
import PlanMap from "@/components/PlanMap";
import type { EventPlan } from "@/lib/seat-plan-types";
import type { EventCardData } from "@/lib/events";
import type { EventDetail } from "@/lib/eventDetails";
import type { SaleTier } from "@/lib/event-sale";
import { reserveTickets } from "@/lib/checkout-client";
import styles from "@/app/eventos/[slug]/entradas/page.module.css";

const currency = (value: number) => `$${value.toLocaleString("es-CL")}`;

export default function EntradasClient({
  event,
  eventId,
  detail,
  tiers,
  slug,
  onSale,
  closedReason,
  phaseNotice = null,
  maxPerOrder,
  initialTier,
  initialQty,
  plan = null,
}: {
  event: EventCardData;
  eventId: string;
  detail: EventDetail;
  tiers: SaleTier[];
  slug: string;
  onSale: boolean;
  closedReason: string | null;
  phaseNotice?: string | null;
  maxPerOrder: number;
  initialTier: string | null;
  initialQty: number;
  plan?: EventPlan | null;
}) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");

  // Numbered sectors are bought on the seat screen (pick seats on the plan);
  // only general admission sectors are added here by quantity.
  const numberedTiers = tiers.filter((t) => t.numbered);
  const generalTiers = tiers.filter((t) => !t.numbered);
  const seatsHref = (id: string) => `/eventos/${slug}/asientos/?sector=${encodeURIComponent(id)}`;
  const canPickSeats = (tier: SaleTier) => onSale && tier.status !== "agotado" && tier.available > 0;

  const [selections, setSelections] = useState<Record<string, number>>(() => {
    const tier = generalTiers.find((t) => t.id === initialTier);
    if (onSale && tier && initialQty > 0) {
      return { [tier.id]: Math.min(initialQty, maxPerOrder, tier.available) };
    }
    return {};
  });

  const totalQty = useMemo(() => Object.values(selections).reduce((a, b) => a + b, 0), [selections]);

  const canAdd = (tier: SaleTier) => onSale && tier.available > (selections[tier.id] ?? 0) && totalQty < maxPerOrder;

  const updateQty = (tierId: string, delta: number) => {
    const tier = generalTiers.find((t) => t.id === tierId);
    if (!tier) return;
    if (delta > 0 && !canAdd(tier)) return;
    setCheckoutError("");
    setSelections((prev) => {
      const next = (prev[tierId] ?? 0) + delta;
      if (next < 0) return prev;
      const updated = { ...prev, [tierId]: next };
      if (next === 0) delete updated[tierId];
      return updated;
    });
  };

  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [flashId, setFlashId] = useState<string | null>(null);

  // A numbered sector opens its seats; a general one is added and its row brought into view.
  const selectFromMap = (id: string) => {
    const tier = tiers.find((t) => t.id === id);
    if (!tier) return;
    if (tier.numbered) {
      if (canPickSeats(tier)) router.push(seatsHref(id));
      return;
    }
    if ((selections[id] ?? 0) === 0) updateQty(id, 1);
    window.setTimeout(() => {
      const row = rowRefs.current[id];
      if (!row) return;
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      row.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
      row.querySelector<HTMLButtonElement>("button[data-role='add']")?.focus({ preventScroll: true });
      setFlashId(id);
      window.setTimeout(() => setFlashId((current) => (current === id ? null : current)), 1400);
    }, 0);
  };

  const activeIds = Object.keys(selections).filter((id) => selections[id] > 0);
  const lines = tiers
    .filter((tier) => (selections[tier.id] ?? 0) > 0)
    .map((tier) => ({ tier, qty: selections[tier.id] }));

  const subtotal = lines.reduce((sum, line) => sum + line.tier.price * line.qty, 0);
  const fee = Math.round(subtotal * 0.1);
  const total = subtotal + fee;
  // Sectors with price zones: the final price depends on the seats chosen next.
  const from = lines.some((line) => line.tier.priceMax) ? "Desde " : "";

  const handleContinue = async () => {
    if (lines.length === 0 || submitting) return;
    setSubmitting(true);
    setCheckoutError("");
    const result = await reserveTickets(
      eventId,
      lines.map((line) => ({ sectorId: line.tier.id, quantity: line.qty }))
    );
    if (!result.ok) {
      setCheckoutError(result.error);
      setSubmitting(false);
      router.refresh();
      return;
    }
    router.push(`/compra/${result.orderId}/datos/`);
  };

  const continueLabel = "Continuar";

  return (
    <main className={styles.main}>
      <Link href={`/eventos/${slug}`} className={styles.backLink}>
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M15 18 9 12l6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Volver al evento
      </Link>

      <section className={styles.banner}>
        <div className={styles.bannerText}>
          <span className={styles.bannerEyebrow}>{detail.primaryBadge}</span>
          <h1 className={styles.bannerTitle}>
            Elige tus <span className={styles.bannerAccent}>[ entradas ]</span>
          </h1>
          <p className={styles.bannerSub}>Selección oficial certificada para {event.venue}.</p>
        </div>
        <div className={styles.bannerCard}>
          <div className={styles.bannerThumb}>
            <Image src={event.image} alt={event.alt} fill sizes="56px" className={styles.bannerImage} />
          </div>
          <div>
            <p className={styles.bannerEventName}>
              {event.title} · {event.subtitle}
            </p>
            <p className={styles.bannerMeta}>
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {detail.dateLabel} · {detail.doorsOpen}
            </p>
            <p className={styles.bannerMeta}>
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {event.venue}, {event.city}
            </p>
          </div>
        </div>
      </section>

      <div className={styles.layout}>
        <div className={styles.content}>
          <section className={styles.mapCard} aria-labelledby="map-title">
            <div className={styles.mapHeader}>
              <div>
                <h2 id="map-title">Selecciona tu ubicación en el mapa</h2>
                <p>
                  {numberedTiers.length > 0
                    ? "Toca un sector numerado para elegir tus asientos exactos."
                    : "Toca un sector del plano para agregarlo a tu compra."}
                </p>
              </div>
            </div>
            {phaseNotice && !closedReason && (
              <p className={styles.phaseNotice} role="status">
                {phaseNotice}
              </p>
            )}
            {closedReason && (
              <p className={styles.closedNotice} role="status">
                {closedReason}
              </p>
            )}
            <div className={styles.mapGrid}>
              <div className={styles.mapWrap}>
                {plan ? (
                  <PlanMap
                    plan={plan}
                    activeIds={activeIds}
                    soldOutIds={tiers.filter((t) => t.status === "agotado").map((t) => t.id)}
                    onSelect={onSale ? selectFromMap : undefined}
                    label="Plano del recinto: elige un sector"
                  />
                ) : (
                  <VenueMap tiers={detail.tiers} activeIds={activeIds} onSelect={onSale ? selectFromMap : undefined} interactive={onSale} />
                )}
              </div>
              <ul className={styles.priceLegend} aria-label="Sectores y precios">
                {tiers.map((tier) => {
                  const soldOut = tier.status === "agotado";
                  return (
                    <li key={tier.id}>
                      <button
                        type="button"
                        className={styles.priceLegendItem}
                        data-soldout={soldOut}
                        data-active={activeIds.includes(tier.id)}
                        disabled={!onSale || soldOut}
                        onClick={() => selectFromMap(tier.id)}
                      >
                        <span className={styles.legendDot} style={{ background: tier.color }} aria-hidden="true" />
                        <span className={styles.priceLegendName}>
                          {tier.name}
                          <small>{soldOut ? "Agotado" : tier.numbered ? "Numerado" : "No numerado"}</small>
                        </span>
                        <span className={styles.priceLegendPrice}>
                          {tier.priceMax && <small>Desde</small>}
                          {currency(tier.price)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
            <p className={styles.feeNote}>Precios por entrada. Se suma un cargo por servicio del 10%.</p>
          </section>

          {numberedTiers.length > 0 && (
            <section className={styles.sectorCard} aria-labelledby="numbered-title">
              <div className={styles.sectorHeader}>
                <h2 id="numbered-title">Entradas numeradas</h2>
                <span>Eliges tu fila y asiento en el plano del sector. Máximo {maxPerOrder} por compra.</span>
              </div>
              <div className={styles.sectorList}>
                {numberedTiers.map((tier) => (
                  <div key={tier.id} className={styles.sectorRow}>
                    <div className={styles.sectorInfo}>
                      <span className={styles.sectorDot} style={{ background: tier.color }} />
                      <div>
                        <div className={styles.sectorNameRow}>
                          <span className={styles.sectorName}>{tier.name}</span>
                          {tier.badge && <span className={styles.sectorBadge} data-presale={Boolean(tier.normalPrice)}>{tier.badge}</span>}
                        </div>
                        <span className={tier.status !== "disponible" ? styles.statusLow : styles.statusOk}>
                          {tier.status === "agotado" ? "Agotado" : tier.status === "pocas" ? "Pocos asientos" : "Asientos disponibles"}
                        </span>
                      </div>
                    </div>
                    <div className={styles.sectorPrice}>
                      {tier.normalPrice && (
                        <s className={styles.normalPrice} aria-label={`Precio normal ${currency(tier.normalPrice)}`}>
                          {currency(tier.normalPrice)}
                        </s>
                      )}
                      <span>
                        {tier.priceMax && <small>Desde</small>}
                        {currency(tier.price)}
                      </span>
                      <small>+ cargo por servicio</small>
                    </div>
                    {canPickSeats(tier) ? (
                      <Link href={seatsHref(tier.id)} className={styles.seatsButton}>
                        Elegir asientos
                        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                          <path d="M11.6667 4.16667L17.5 10M17.5 10L11.6667 15.8333M17.5 10H2.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </Link>
                    ) : (
                      <span className={styles.seatsButton} aria-disabled="true">
                        {tier.status === "agotado" ? "Agotado" : "No disponible"}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {generalTiers.length > 0 && (
            <section className={styles.sectorCard} aria-labelledby="general-title">
              <div className={styles.sectorHeader}>
                <h2 id="general-title">{numberedTiers.length > 0 ? "Entradas no numeradas" : "Selecciona tu sector"}</h2>
                <span>
                  {numberedTiers.length > 0 ? "Para comprar entradas no numeradas, elige la cantidad aquí. " : ""}
                  Máximo {maxPerOrder} entradas por transacción para este evento.
                </span>
              </div>
              <div className={styles.sectorList}>
                {generalTiers.map((tier) => {
                  const qty = selections[tier.id] ?? 0;
                  return (
                    <div
                      key={tier.id}
                      ref={(el) => {
                        rowRefs.current[tier.id] = el;
                      }}
                      className={styles.sectorRow}
                      data-active={qty > 0}
                      data-flash={flashId === tier.id}
                    >
                      <div className={styles.sectorInfo}>
                        <span className={styles.sectorDot} style={{ background: tier.color }} />
                        <div>
                          <div className={styles.sectorNameRow}>
                            <span className={styles.sectorName}>{tier.name}</span>
                            {tier.badge && <span className={styles.sectorBadge} data-presale={Boolean(tier.normalPrice)}>{tier.badge}</span>}
                          </div>
                          <span className={tier.status !== "disponible" ? styles.statusLow : styles.statusOk}>
                            {tier.status === "agotado" ? "Agotado" : tier.status === "pocas" ? "Pocas unidades" : "Disponible"}
                          </span>
                        </div>
                      </div>
                      <div className={styles.sectorPrice}>
                        {tier.normalPrice && (
                          <s className={styles.normalPrice} aria-label={`Precio normal ${currency(tier.normalPrice)}`}>
                            {currency(tier.normalPrice)}
                          </s>
                        )}
                        <span>{currency(tier.price)}</span>
                        <small>+ cargo por servicio</small>
                      </div>
                      <div className={styles.stepper}>
                        <button type="button" onClick={() => updateQty(tier.id, -1)} disabled={qty === 0} aria-label={`Restar ${tier.name}`}>
                          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                            <path d="M3.5 8h9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                          </svg>
                        </button>
                        <span>{qty}</span>
                        <button
                          type="button"
                          data-role="add"
                          onClick={() => updateQty(tier.id, 1)}
                          disabled={!canAdd(tier)}
                          aria-label={`Sumar ${tier.name}`}
                        >
                          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                            <path d="M3.5 8h9M8 3.5v9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        <aside className={styles.summary}>
          <div className={styles.summaryHeader}>
            <h2>Resumen de tu orden</h2>
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M4 7a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 100 4v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2a2 2 0 100-4V7z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
            </svg>
          </div>

          <div className={styles.summaryEvent}>
            <div className={styles.summaryThumb}>
              <Image src={event.image} alt={event.alt} fill sizes="48px" className={styles.bannerImage} />
            </div>
            <div>
              <p>
                {event.title} · {event.subtitle}
              </p>
              <span>
                {event.venue} · {detail.dateLabel.split(" ").slice(0, 2).join(" ")}
              </span>
            </div>
          </div>

          {lines.length === 0 ? (
            <p className={styles.emptySummary}>
              {numberedTiers.length > 0
                ? "Elige un sector en el mapa. En los numerados seleccionas tus asientos en el siguiente paso."
                : "Selecciona un sector para ver el resumen de tu compra."}
            </p>
          ) : (
            <div className={styles.summaryLines}>
              {lines.map(({ tier, qty }) => (
                <div key={tier.id} className={styles.summaryLine}>
                  <span>
                    {qty}x {tier.name}
                    <small>{tier.priceMax ? `Desde ${currency(tier.price)} a ${currency(tier.priceMax)}` : `${currency(tier.price)} c/u`}</small>
                  </span>
                  <span>{tier.priceMax ? "Desde " : ""}{currency(tier.price * qty)}</span>
                </div>
              ))}
              <div className={styles.summaryLine}>
                <span>Cargo por servicio (10%)</span>
                <span>{currency(fee)}</span>
              </div>
              <div className={styles.summaryLine}>
                <span>Costo emisión E-Ticket</span>
                <span className={styles.free}>GRATIS</span>
              </div>
            </div>
          )}

          <div className={styles.summaryTotal}>
            <div>
              <span>Monto Total a pagar</span>
              <small>Impuestos y tasas incluidos</small>
            </div>
            <strong>
              {from}
              {currency(total)}
            </strong>
          </div>

          {checkoutError && (
            <p className={styles.checkoutError} role="alert">
              {checkoutError}
            </p>
          )}

          <button
            type="button"
            className={styles.continueButton}
            disabled={lines.length === 0 || submitting}
            aria-busy={submitting}
            onClick={handleContinue}
          >
            {submitting ? "Reservando tus entradas…" : continueLabel}
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="M11.6667 4.16667L17.5 10M17.5 10L11.6667 15.8333M17.5 10H2.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>

          <Link href={`/eventos/${slug}`} className={styles.backToEvent}>
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M15 18 9 12l6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Volver al evento
          </Link>

          <div className={styles.guarantee}>
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M12 3l7 3v6c0 5-3.5 7.5-7 9-3.5-1.5-7-4-7-9V6l7-3z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
            </svg>
            <div>
              <p>Garantía oficial Aforiq</p>
              <span>Tickets 100% auténticos con código QR dinámico antifraude, intransferible hasta el día del evento.</span>
            </div>
          </div>
        </aside>
      </div>

      {lines.length > 0 && (
        <div className={styles.mobileBar}>
          <div>
            <span>
              {totalQty} entrada{totalQty > 1 ? "s" : ""}
            </span>
            <strong>
              {from}
              {currency(total)}
            </strong>
          </div>
          <button type="button" onClick={handleContinue} disabled={submitting}>
            {submitting ? "Reservando…" : continueLabel}
          </button>
        </div>
      )}
    </main>
  );
}
