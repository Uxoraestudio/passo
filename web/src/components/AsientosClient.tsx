"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { EventCardData } from "@/lib/events";
import type { EventDetail } from "@/lib/eventDetails";
import type { SaleTier } from "@/lib/event-sale";
import { buildSeatRows, describeSeat } from "@/lib/seatMap";
import type { EventPlan, PlanSeat, PlanSector } from "@/lib/seat-plan-types";
import PlanSeatPicker, { SeatGlyph } from "./PlanSeatPicker";
import PlanMap from "./PlanMap";
import VenueMap from "./VenueMap";
import { reserveTickets } from "@/lib/checkout-client";
import styles from "@/app/eventos/[slug]/asientos/page.module.css";

const currency = (value: number) => `$${value.toLocaleString("es-CL")}`;
const HOLD_MINUTES = 15;
const ZOOM_MIN = 0.7;
const ZOOM_MAX = 1.4;
// The plan view starts framed on the sector and can zoom further in.
const PLAN_ZOOM_MAX = 3;

const steps = ["Entradas", "Tus datos", "Confirmación", "Pago"];

const stroke = { stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** A seat picked in any sector of the event, kept while the buyer moves between sectors. */
type CartSeat = { sectorId: string; sectorName: string; label: string; where: string; price: number };
const cartKey = (eventId: string) => `aforiq:asientos:${eventId}`;

function readCart(eventId: string): CartSeat[] {
  try {
    const raw = window.sessionStorage.getItem(cartKey(eventId));
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function writeCart(eventId: string, cart: CartSeat[]) {
  try {
    if (cart.length) window.sessionStorage.setItem(cartKey(eventId), JSON.stringify(cart));
    else window.sessionStorage.removeItem(cartKey(eventId));
  } catch {
    // Storage blocked: the selection simply won't survive a sector change.
  }
}

function ArrowIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M11.6667 4.16667L17.5 10M17.5 10L11.6667 15.8333M17.5 10H2.5" {...stroke} />
    </svg>
  );
}

export default function AsientosClient({
  event,
  eventId,
  detail,
  slug,
  tier,
  maxSeats,
  maxPerOrder,
  tiers,
  takenSeats,
  plan = null,
}: {
  event: EventCardData;
  eventId: string;
  detail: EventDetail;
  slug: string;
  tier: SaleTier;
  /** Most seats the buyer can take in this sector (order limit and seats left). */
  maxSeats: number;
  /** Most seats in the whole order, across sectors. */
  maxPerOrder: number;
  /** Every sector of the event, for the "Cambia el sector" minimap. */
  tiers: SaleTier[];
  takenSeats: string[];
  /** When the event uses a venue plan, seats come from it instead of the grid. */
  plan?: { map: EventPlan; sector: PlanSector } | null;
}) {
  const zoomMax = plan ? PLAN_ZOOM_MAX : ZOOM_MAX;
  const zoomMin = plan ? 1 : ZOOM_MIN;
  const planSeats = useMemo(() => new Map((plan?.sector.seats ?? []).map((seat) => [seat.label, seat])), [plan]);
  const seatName = (label: string) => {
    const seat = planSeats.get(label);
    return describeSeat(label, seat?.rowLabel, seat?.number);
  };
  const router = useRouter();
  const rows = useMemo(
    () => buildSeatRows(tier.capacity, tier.seatsPerRow, new Set(takenSeats)),
    [tier.capacity, tier.seatsPerRow, takenSeats]
  );
  // Seats from every sector of this event; this sector's are the ones drawn on the chart.
  const [cart, setCart] = useState<CartSeat[]>([]);
  const [cartReady, setCartReady] = useState(false);
  const selected = useMemo(() => cart.filter((c) => c.sectorId === tier.id).map((c) => c.label), [cart, tier.id]);
  const otherCount = cart.length - selected.length;
  const sectorLimit = Math.max(0, Math.min(maxSeats, maxPerOrder - otherCount));
  const [zoom, setZoom] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const mapScrollRef = useRef<HTMLDivElement>(null);

  // Restore what the buyer picked in other sectors, dropping seats of this one that are no longer free.
  useEffect(() => {
    const taken = new Set(takenSeats);
    const stored = readCart(eventId).filter((c) => {
      if (c.sectorId !== tier.id) return true;
      const seat = planSeats.get(c.label);
      return plan ? seat?.state === "AVAILABLE" : !taken.has(c.label);
    });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage is only readable after mount
    setCart(stored);
    setCartReady(true);
  }, [eventId, tier.id, plan, planSeats, takenSeats]);

  useEffect(() => {
    if (cartReady) writeCart(eventId, cart);
  }, [cart, cartReady, eventId]);

  // Wide sectors overflow on phones; keep the stage and centre seats in view.
  useEffect(() => {
    const el = mapScrollRef.current;
    if (el) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
  }, [zoom]);

  const handleCheckout = async () => {
    if (cart.length === 0 || submitting) return;
    setSubmitting(true);
    setCheckoutError("");
    const bySector = new Map<string, string[]>();
    for (const c of cart) bySector.set(c.sectorId, [...(bySector.get(c.sectorId) ?? []), c.label]);
    const items = [...bySector].map(([sectorId, seats]) => ({ sectorId, quantity: seats.length, seats }));
    const result = await reserveTickets(eventId, items);
    if (!result.ok) {
      setCheckoutError(result.error);
      setSubmitting(false);
      if (result.code === "SEAT_TAKEN") {
        setCart([]);
        router.refresh();
      }
      return;
    }
    writeCart(eventId, []);
    router.push(`/compra/${result.orderId}/datos/`);
  };

  const toggleSeat = (seatId: string, status: string) => {
    if (status === "occupied" || submitting) return;
    const isPicked = selected.includes(seatId);
    // With room for one seat only, a new pick replaces the current one in this sector.
    const swap = !isPicked && sectorLimit === 1 && selected.length === 1;
    const full = !isPicked && !swap && selected.length >= sectorLimit;
    setCheckoutError(
      full
        ? cart.length >= maxPerOrder
          ? `Puedes elegir hasta ${maxPerOrder} asientos por compra.`
          : `No quedan más asientos disponibles en ${tier.name}.`
        : ""
    );
    if (full) return;
    setCart((prev) => {
      const rest = prev.filter((c) => !(c.sectorId === tier.id && (c.label === seatId || swap)));
      if (isPicked) return rest;
      return [...rest, { sectorId: tier.id, sectorName: tier.name, label: seatId, where: seatName(seatId), price: priceOf(seatId) }];
    });
  };

  const removeFromCart = (item: CartSeat) => {
    if (submitting) return;
    setCheckoutError("");
    setCart((prev) => prev.filter((c) => !(c.sectorId === item.sectorId && c.label === item.label)));
  };

  // Plan seats may have their own price (price zones); grid seats cost the sector's.
  const priceOf = (label: string) => planSeats.get(label)?.price ?? tier.price;
  const subtotal = cart.reduce((sum, c) => sum + c.price, 0);
  const sectorZones = plan
    ? plan.map.zones.filter((z) => plan.sector.seats.some((seat) => seat.zoneId === z.id && seat.state === "AVAILABLE"))
    : [];
  const unzonedFree = plan ? plan.sector.seats.some((seat) => !seat.zoneId && seat.state === "AVAILABLE") : false;
  const fee = Math.round(subtotal * 0.1);
  const total = subtotal + fee;
  const canContinue = cart.length > 0;
  const seatWord = (n: number) => `asiento${n === 1 ? "" : "s"}`;
  const continueLabel = submitting
    ? "Reservando tus asientos…"
    : canContinue
      ? `Reservar ${cart.length} ${seatWord(cart.length)}`
      : "Elige tus asientos";
  const mapHref = `/eventos/${slug}/entradas/`;

  // Another sector from the minimap: numbered ones open their seats, general ones go back to the map with it added.
  const switchSector = (id: string) => {
    if (id === tier.id || submitting) return;
    const next = tiers.find((t) => t.id === id);
    if (!next || next.status === "agotado") return;
    router.push(
      next.numbered
        ? `/eventos/${slug}/asientos/?sector=${encodeURIComponent(id)}`
        : `${mapHref}?tier=${encodeURIComponent(id)}&qty=1`
    );
  };
  const soldOutIds = tiers.filter((t) => t.status === "agotado").map((t) => t.id);

  return (
    <main className={styles.main}>
      <div className={styles.topBar}>
        <ol className={styles.steps} aria-label="Pasos de la compra">
          {steps.map((step, index) => (
            <li key={step} className={styles.step} data-active={index === 0} aria-current={index === 0 ? "step" : undefined}>
              <span className={styles.stepNumber}>{index + 1}</span>
              <span className={styles.stepLabel}>
                {index + 1}. {step}
              </span>
            </li>
          ))}
        </ol>
        <p className={styles.holdPill}>
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="12" cy="12" r="9" {...stroke} />
            <path d="M12 7v5l3 2" {...stroke} />
          </svg>
          Al continuar guardamos tus asientos por <strong>{HOLD_MINUTES} min</strong>
        </p>
      </div>

      <header className={styles.pageHeader}>
        <div className={styles.titleRow}>
          <h1 className={styles.pageTitle}>Selecciona asientos</h1>
          <span className={styles.stepChip}>Paso 1.1</span>
        </div>
        <p className={styles.pageSubtitle}>Toca los asientos disponibles en el plano. Puedes elegir hasta {maxPerOrder} por compra, en uno o varios sectores.</p>
      </header>

      <section className={styles.eventCard} aria-label="Evento">
        <div className={styles.eventThumb}>
          <Image src={event.image} alt={event.alt} fill sizes="72px" className={styles.eventImage} />
        </div>
        <div className={styles.eventInfo}>
          <p className={styles.eventName}>
            {event.title}
            {event.subtitle && <span> · {event.subtitle}</span>}
          </p>
          <div className={styles.eventMeta}>
            <span>
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="3.5" y="5" width="17" height="15" rx="2.5" {...stroke} />
                <path d="M3.5 10h17M8 3v4M16 3v4" {...stroke} />
              </svg>
              {detail.dateSub} {detail.dateLabel} · {detail.doorsOpen}
            </span>
            <span>
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11Z" {...stroke} />
                <circle cx="12" cy="10" r="2.5" {...stroke} />
              </svg>
              {event.venue}, {event.city}
            </span>
          </div>
        </div>
        <Link href={mapHref} className={styles.changeSectorButton}>
          <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path d="M8.3 4.2 2.5 10m0 0 5.8 5.8M2.5 10h15" {...stroke} />
          </svg>
          Volver al mapa
        </Link>
      </section>

      <div className={styles.layout}>
        <section className={styles.mapCard} aria-labelledby="sector-title">
          <div className={styles.sectorHeader}>
            <div className={styles.sectorTitleBlock}>
              <h2 id="sector-title" className={styles.sectorTitle}>
                <span className={styles.sectorDot} style={{ background: tier.color }} aria-hidden="true" />
                {tier.name}
              </h2>
              <p className={styles.sectorSubtitle}>
                {tier.priceMax ? "Desde " : ""}
                {currency(tier.price)} por entrada · Hasta {maxPerOrder} {seatWord(maxPerOrder)} por compra
              </p>
            </div>
            <span className={styles.numberedChip}>Asignación numerada</span>
          </div>

          {plan ? (
            <PlanSeatPicker
              plan={plan.map}
              sector={plan.sector}
              selected={selected}
              zoom={zoom}
              onToggle={(seat: PlanSeat) => toggleSeat(seat.label, seat.state === "AVAILABLE" ? "available" : "occupied")}
            />
          ) : (
          <div className={styles.mapScroll} ref={mapScrollRef}>
            <div className={styles.mapCanvas} style={{ zoom }}>
              <div className={styles.stage} aria-hidden="true">
                <div className={styles.stageShape}>
                  <svg viewBox="0 0 24 24" fill="none">
                    <path d="M12 15a4 4 0 0 0 4-4V7a4 4 0 1 0-8 0v4a4 4 0 0 0 4 4Z" {...stroke} />
                    <path d="M6 11a6 6 0 0 0 12 0M12 19v2" {...stroke} />
                  </svg>
                  Escenario
                </div>
                <span className={styles.stageGlow} />
                <span className={styles.stageCaption}>Frente al escenario</span>
              </div>

              <div className={styles.grid} role="group" aria-label={`Asientos de ${tier.name}`}>
                {rows.map((row) => (
                  <div key={row[0].row} className={styles.row}>
                    <span className={styles.rowLabel} aria-hidden="true">
                      {row[0].row}
                    </span>
                    {row.map((seat) => {
                      const isSelected = selected.includes(seat.id);
                      const state = isSelected ? "selected" : seat.status;
                      return (
                        <button
                          key={seat.id}
                          type="button"
                          className={styles.seat}
                          data-status={state}
                          disabled={seat.status === "occupied"}
                          onClick={() => toggleSeat(seat.id, seat.status)}
                          aria-label={`Fila ${seat.row}, asiento ${seat.number}, ${
                            isSelected ? "seleccionado" : seat.status === "occupied" ? "ocupado" : "disponible"
                          }`}
                          aria-pressed={isSelected}
                        >
                          {isSelected ? (
                            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                              <path d="M16.667 5 7.5 14.167 3.333 10" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          ) : (
                            seat.number
                          )}
                        </button>
                      );
                    })}
                    <span className={styles.rowLabel} aria-hidden="true">
                      {row[0].row}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          )}

          {sectorZones.length > 0 && (
            <ul className={styles.zoneLegend} aria-label="Precios por zona">
              {sectorZones.map((z) => (
                <li key={z.id}>
                  <SeatGlyph status="available" color={z.color} />
                  {z.name} <b>{currency(z.price)}</b>
                </li>
              ))}
              {unzonedFree && (
                <li>
                  <SeatGlyph status="available" color={tier.color} />
                  Resto del sector <b>{currency(plan?.sector.seats.find((seat) => !seat.zoneId)?.price ?? tier.price)}</b>
                </li>
              )}
            </ul>
          )}

          <div className={styles.mapFooter}>
            <div className={styles.zoomControls}>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(zoomMin, +(z - (plan ? 0.25 : 0.1)).toFixed(2)))}
                disabled={zoom <= zoomMin}
                aria-label="Alejar"
              >
                <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M3.5 8h9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>
              <span aria-live="polite">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(zoomMax, +(z + (plan ? 0.25 : 0.1)).toFixed(2)))}
                disabled={zoom >= zoomMax}
                aria-label="Acercar"
              >
                <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M3.5 8h9M8 3.5v9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>
              <span className={styles.zoomDivider} aria-hidden="true" />
              <button type="button" className={styles.centerButton} onClick={() => setZoom(1)}>
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M4 9V5a1 1 0 0 1 1-1h4M20 9V5a1 1 0 0 0-1-1h-4M4 15v4a1 1 0 0 0 1 1h4m11-5v4a1 1 0 0 1-1 1h-4" {...stroke} />
                </svg>
                Centrar
              </button>
            </div>
            <ul className={styles.legend} aria-label="Leyenda">
              <li>
                {plan ? <SeatGlyph status="available" color={tier.color} /> : <i data-status="available" aria-hidden="true" />}
                Disponible
              </li>
              <li>
                {plan ? <SeatGlyph status="selected" /> : <i data-status="selected" aria-hidden="true" />}
                Seleccionado ({selected.length})
              </li>
              <li>
                {plan ? <SeatGlyph status="taken" /> : <i data-status="occupied" aria-hidden="true" />}
                Ocupado
              </li>
            </ul>
          </div>
        </section>

        <aside className={styles.sidebar}>
          <section className={styles.switcher} aria-labelledby="switch-title">
            <div className={styles.switcherHeader}>
              <h2 id="switch-title" className={styles.switcherTitle}>
                Cambia el sector
              </h2>
              <p className={styles.switcherHint}>
                {cart.length > 0
                  ? "Tus asientos elegidos se mantienen si cambias de sector."
                  : "Toca otro sector del plano para ver sus asientos."}
              </p>
            </div>
            <div className={styles.minimap}>
              {plan ? (
                <PlanMap plan={plan.map} activeIds={[tier.id]} soldOutIds={soldOutIds} onSelect={switchSector} label="Plano del recinto: cambia de sector" />
              ) : (
                <VenueMap tiers={detail.tiers} activeIds={[tier.id]} onSelect={switchSector} />
              )}
            </div>
            <Link href={mapHref} className={styles.backToMap}>
              <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M8.3 4.2 2.5 10m0 0 5.8 5.8M2.5 10h15" {...stroke} />
              </svg>
              Volver al mapa
            </Link>
          </section>

          <section className={styles.summary} aria-labelledby="summary-title">
            <div className={styles.summaryHeader}>
              <div>
                <h2 id="summary-title" className={styles.summaryTitle}>
                  Tu selección
                </h2>
                <p className={styles.summaryHint}>Revisa tus asientos antes de continuar</p>
              </div>
              <span className={styles.summaryCount}>
                {cart.length}/{maxPerOrder}
              </span>
            </div>

            {cart.length === 0 ? (
              <p className={styles.emptySummary}>
                Toca un asiento disponible en el plano para agregarlo aquí. Puedes elegir hasta {maxPerOrder}.
              </p>
            ) : (
              <ol className={styles.selectionList}>
                {cart.map((item, index) => {
                  const where = item.where;
                  return (
                    <li key={`${item.sectorId}:${item.label}`} className={styles.selectionItem}>
                      <span className={styles.selectionIndex}>{index + 1}</span>
                      <div className={styles.selectionInfo}>
                        <p className={styles.selectionName}>
                          Entrada {index + 1}
                          <span className={styles.selectionTier}>{item.sectorName}</span>
                        </p>
                        <p className={styles.selectionSeat}>{where}</p>
                      </div>
                      <div className={styles.selectionAside}>
                        <span className={styles.selectionPrice}>{currency(item.price)}</span>
                        <button
                          type="button"
                          className={styles.removeButton}
                          onClick={() => removeFromCart(item)}
                          aria-label={`Quitar ${where.toLowerCase()}`}
                        >
                          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                            <path d="m4.5 4.5 7 7m0-7-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                          </svg>
                          Quitar
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}

            <div className={styles.breakdown}>
              <div>
                <span>
                  Subtotal ({cart.length} {cart.length === 1 ? "entrada" : "entradas"})
                </span>
                <span>{currency(subtotal)}</span>
              </div>
              <div>
                <span>Cargo por servicio (10%)</span>
                <span>{currency(fee)}</span>
              </div>
              <div className={styles.total}>
                <span>Total</span>
                <strong>{currency(total)} CLP</strong>
              </div>
              <small>Impuestos incluidos</small>
            </div>

            {checkoutError && (
              <p className={styles.checkoutError} role="alert">
                {checkoutError}
              </p>
            )}

            <button
              type="button"
              className={styles.continueButton}
              disabled={!canContinue || submitting}
              aria-busy={submitting}
              onClick={handleCheckout}
            >
              {continueLabel}
              {canContinue && !submitting && <ArrowIcon />}
            </button>


            <div className={styles.reservedNote}>
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="5" y="11" width="14" height="9" rx="2" {...stroke} />
                <path d="M8 11V8a4 4 0 1 1 8 0v3" {...stroke} />
              </svg>
              <div>
                <p>Tus asientos se reservan al continuar.</p>
                <span>
                  Quedan bloqueados para ti por {HOLD_MINUTES} minutos mientras completas tus datos y el pago seguro en Flow.
                </span>
              </div>
            </div>
          </section>

          <div className={styles.guarantee}>
            <span className={styles.guaranteeIcon} aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none">
                <path d="M12 3 5 6v5c0 4.4 3 8.3 7 9.5 4-1.2 7-5.1 7-9.5V6l-7-3Z" {...stroke} />
                <path d="m9 12 2 2 4-4" {...stroke} />
              </svg>
            </span>
            <div>
              <p>Compra oficial y segura</p>
              <span>Tus entradas se emiten directamente en tu cuenta Aforiq.</span>
            </div>
          </div>
        </aside>
      </div>

      <div className={styles.mobileBar}>
        <div>
          <span className={styles.mobileBarLabel}>
            {cart.length} {seatWord(cart.length)}
          </span>
          <strong className={styles.mobileBarTotal}>{currency(total)}</strong>
        </div>
        <button
          type="button"
          className={styles.continueButton}
          disabled={!canContinue || submitting}
          aria-busy={submitting}
          onClick={handleCheckout}
        >
          {continueLabel}
          {canContinue && !submitting && <ArrowIcon />}
        </button>
      </div>
    </main>
  );
}
