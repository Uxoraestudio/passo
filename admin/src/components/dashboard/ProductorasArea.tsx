"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { countNewProducerRequests } from "@/lib/producer-requests-data";
import ProductorasContent from "./ProductorasContent";
import SolicitudesContent from "./SolicitudesContent";
import styles from "./AppearanceContent.module.css";

type Tab = "productoras" | "solicitudes";

/**
 * Productoras → «Productoras» | «Solicitudes»: the requests from
 * /organizadores and the productoras they become, side by side (?tab=solicitudes).
 */
export default function ProductorasArea() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const tab: Tab = params.get("tab") === "solicitudes" ? "solicitudes" : "productoras";
  const [fresh, setFresh] = useState(0);

  // New requests, as a count on the tab (refreshed when switching).
  useEffect(() => {
    let active = true;
    countNewProducerRequests()
      .then((n) => active && setFresh(n))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [tab]);

  const choose = (next: Tab) => router.replace(next === "solicitudes" ? `${pathname}?tab=solicitudes` : pathname, { scroll: false });

  const tabs = (
    <div className={styles.tabs} role="tablist" aria-label="Productoras y solicitudes">
      <button type="button" role="tab" aria-selected={tab === "productoras"} className={styles.tab} onClick={() => choose("productoras")}>
        Productoras
      </button>
      <button type="button" role="tab" aria-selected={tab === "solicitudes"} className={styles.tab} onClick={() => choose("solicitudes")}>
        Solicitudes
        {fresh > 0 && (
          <span className={styles.tabCount} aria-label={`${fresh} ${fresh === 1 ? "nueva" : "nuevas"}`}>
            {fresh}
          </span>
        )}
      </button>
    </div>
  );

  return tab === "solicitudes" ? <SolicitudesContent tabs={tabs} /> : <ProductorasContent tabs={tabs} />;
}
