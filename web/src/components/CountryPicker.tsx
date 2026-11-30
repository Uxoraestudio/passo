"use client";

import { useState } from "react";
import styles from "./CountryPicker.module.css";
import WorldMap, { type MapCountry } from "./WorldMap";

/**
 * aforiq.com: where are you visiting from? Chile goes to aforiq.cl;
 * Venezuela is coming soon.
 */
function ChileFlag() {
  return (
    <svg viewBox="0 0 30 20" aria-hidden="true" className={styles.flag}>
      <rect width="30" height="10" fill="#fff" />
      <rect y="10" width="30" height="10" fill="#d52b1e" />
      <rect width="10" height="10" fill="#0039a6" />
      <polygon
        fill="#fff"
        points="5,2.4 5.588,4.191 7.473,4.197 5.951,5.309 6.528,7.103 5,6 3.472,7.103 4.049,5.309 2.527,4.197 4.412,4.191"
      />
    </svg>
  );
}

function VenezuelaFlag({ large = false }: { large?: boolean }) {
  const stars = [
    [11.01, 12.7],
    [11.72, 11.38],
    [12.85, 10.4],
    [14.25, 9.87],
    [15.75, 9.87],
    [17.15, 10.4],
    [18.28, 11.38],
    [18.99, 12.7],
  ];
  return (
    <svg viewBox="0 0 30 20" aria-hidden="true" className={`${styles.flag} ${large ? styles.flagLarge : ""}`}>
      <rect width="30" height="6.67" fill="#ffcc00" />
      <rect y="6.67" width="30" height="6.67" fill="#00247d" />
      <rect y="13.33" width="30" height="6.67" fill="#cf142b" />
      {stars.map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="0.55" fill="#fff" />
      ))}
    </svg>
  );
}

export default function CountryPicker({ logoUrl, chileUrl }: { logoUrl: string | null; chileUrl: string }) {
  const [view, setView] = useState<"choose" | "venezuela">("choose");
  const [pointing, setPointing] = useState<MapCountry | null>(null);
  const point = (country: MapCountry | null) => ({
    onMouseEnter: () => setPointing(country),
    onMouseLeave: () => setPointing(null),
    onFocus: () => setPointing(country),
    onBlur: () => setPointing(null),
  });

  return (
    <main className={styles.page}>
      <div className={styles.backdrop} aria-hidden="true" />
      <div className={styles.content}>
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoUrl} alt="Aforiq" className={styles.logo} />
        ) : (
          <span className={styles.logoText}>aforiq</span>
        )}

        {view === "choose" ? (
          <>
            <h1 className={styles.title}>¿Desde dónde nos visitas?</h1>
            <p className={styles.subtitle}>Elige tu país para ver los eventos y comprar tus entradas.</p>

            <WorldMap active={pointing} />

            <div className={styles.options}>
              <a href={chileUrl} className={styles.option} {...point("chile")}>
                <ChileFlag />
                <span className={styles.optionText}>
                  <b>Chile</b>
                  <small>Eventos y entradas en pesos chilenos</small>
                </span>
                <span className={styles.arrow} aria-hidden="true">
                  →
                </span>
              </a>
              <button type="button" className={styles.option} data-soon onClick={() => setView("venezuela")} {...point("venezuela")}>
                <VenezuelaFlag />
                <span className={styles.optionText}>
                  <b>Venezuela</b>
                  <small>Muy pronto</small>
                </span>
                <span className={styles.soonTag}>Pronto</span>
              </button>
            </div>
          </>
        ) : (
          <>
            <VenezuelaFlag large />
            <h1 className={styles.title}>Muy pronto en Venezuela</h1>
            <p className={styles.subtitle}>Estamos preparando Aforiq para Venezuela. Mientras tanto, puedes ver los eventos que tenemos en Chile.</p>
            <div className={styles.actions}>
              <a href={chileUrl} className={styles.primary}>
                Ver eventos en Chile
              </a>
              <button type="button" className={styles.secondary} onClick={() => setView("choose")}>
                Volver
              </button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
