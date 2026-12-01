import Link from "next/link";
import EventCard from "./EventCard";
import { getAllEvents } from "@/lib/events-data";
import styles from "./EventsGrid.module.css";

export default async function FeaturedEvents() {
  const events = (await getAllEvents()).slice(0, 4);

  return (
    <section id="eventos-destacados" className={styles.section}>
      <div className={styles.container}>
        <div className={styles.headerRow}>
          <div>
            <h2 className={styles.title}>Eventos destacados</h2>
            <p className={styles.subtitle}>Grandes experiencias te están esperando.</p>
          </div>
          {events.length > 0 && (
          <Link href="/eventos" className={styles.link}>
            <span>Ver todos los eventos</span>
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M9.33333 3.33333L14 8M14 8L9.33333 12.6667M14 8H2"
                stroke="#6534F5"
                strokeWidth="1.66667"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </Link>
          )}
        </div>
        {events.length > 0 ? (
          <div className={styles.grid}>
            {events.map((event) => (
              <EventCard key={event.id} event={event} />
            ))}
          </div>
        ) : (
          // Same notice as «Cerca de ti» when a city has nothing yet.
          <p className={styles.emptyState} role="status">
            Todavía no hay eventos destacados. Pronto anunciaremos nuevos eventos: vuelve a visitarnos.
          </p>
        )}
      </div>
    </section>
  );
}
