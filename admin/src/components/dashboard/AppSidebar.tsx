"use client";

import { BrandLogo } from "@/components/BrandProvider";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarsIcon,
  CalendarIcon,
  GearIcon,
  HomeIcon,
  PaletteIcon,
  ScanIcon,
  ShieldPersonIcon,
  TeamIcon,
  UsersIcon,
  VenueIcon,
} from "@/components/icons";
import { allows, managesProductoras, useAccess, type ModuleKey } from "@/lib/access";
import { closeMobileMenu, useMobileMenu } from "@/lib/mobile-menu";
import { countNewProducerRequests } from "@/lib/producer-requests-data";
import styles from "./AppSidebar.module.css";

type NavItem = { key: string; href: string; label: string; icon: typeof HomeIcon };

/** Sections that come straight from a role permission, in menu order. */
const moduleItems: { key: ModuleKey; href: string; label: string; icon: typeof HomeIcon }[] = [
  { key: "resumen", href: "/inicio/", label: "Resumen", icon: HomeIcon },
  { key: "eventos", href: "/eventos/", label: "Eventos", icon: CalendarIcon },
  { key: "ventas", href: "/ventas/", label: "Ventas y reportes", icon: BarsIcon },
  { key: "validacion", href: "/validar-ticket/", label: "Validación", icon: ScanIcon },
  { key: "clientes", href: "/clientes/", label: "Clientes", icon: UsersIcon },
  { key: "roles", href: "/roles/", label: "Roles", icon: ShieldPersonIcon },
];

export default function AppSidebar() {
  const pathname = usePathname();
  const access = useAccess();
  // Menu: Resumen · Eventos · Recintos · Ventas y reportes · Validación ·
  // Clientes · Roles · Productoras · Sitio web · Mi cuenta. Recintos goes
  // with the "eventos" permission; Productoras (with its Solicitudes) is for
  // platform admins; Sitio web opens with Apariencia or SEO; Mi cuenta is everyone's.
  const platform = managesProductoras(access);
  const navItems: NavItem[] = moduleItems
    .filter((m) => allows(access, m.key))
    .flatMap((m): NavItem[] => (m.key === "eventos" ? [m, { key: "recintos", href: "/recintos/", label: "Recintos", icon: VenueIcon }] : [m]));
  if (platform) navItems.push({ key: "productoras", href: "/productoras/", label: "Productoras", icon: TeamIcon });
  if (allows(access, "apariencia") || allows(access, "seo")) navItems.push({ key: "sitio", href: "/sitio-web/", label: "Sitio web", icon: PaletteIcon });
  navItems.push({ key: "cuenta", href: "/mi-cuenta/", label: "Mi cuenta", icon: GearIcon });

  // Producer requests waiting for an answer, as a badge on «Productoras».
  const [newRequests, setNewRequests] = useState(0);
  useEffect(() => {
    if (!platform) return;
    let active = true;
    countNewProducerRequests().then((n) => active && setNewRequests(n));
    return () => {
      active = false;
    };
  }, [platform, pathname]);

  // Small screens: the sidebar slides in over the page when the top bar's menu button opens it.
  const open = useMobileMenu();
  const asideRef = useRef<HTMLElement>(null);

  // A new page closes the menu.
  useEffect(() => {
    closeMobileMenu();
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    asideRef.current?.querySelector<HTMLElement>("a")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeMobileMenu();
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [open]);

  return (
    <>
    {open && <div className={styles.backdrop} onClick={closeMobileMenu} aria-hidden="true" />}
    <aside ref={asideRef} id="admin-sidebar" className={styles.sidebar} data-open={open} aria-label="Menú principal">
      <button type="button" className={styles.closeButton} onClick={closeMobileMenu} aria-label="Cerrar menú">
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
      <div className={styles.branding}>
        <BrandLogo className={styles.logo} imageClassName={styles.logoImage} />
        <p className={styles.tagline}>
          TU LUGAR EN LO
          <br />
          EXTRAORDINARIO.
        </p>
      </div>

      <nav className={styles.nav}>
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href || pathname.startsWith(item.href);
          return (
            <Link
              key={item.key}
              href={item.href}
              className={styles.navLink}
              data-active={active}
              onClick={closeMobileMenu}
            >
              <Icon className={styles.navIcon} />
              <span>{item.label}</span>
              {item.key === "productoras" && newRequests > 0 && (
                <span className={styles.navBadge} aria-label={`${newRequests} ${newRequests === 1 ? "solicitud nueva" : "solicitudes nuevas"}`}>
                  {newRequests}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className={styles.bottomArt}>
        <div className={styles.bottomGlow} aria-hidden="true">
          <img src="/images/sidebar-crowd-lights.svg" alt="" className={styles.bottomDots} />
        </div>
        <div className={styles.bottomGradient} aria-hidden="true" />
        <div className={styles.bottomContent}>
          <p className={styles.handwritten}>
            La vida
            <br />
            se vive aquí.
          </p>
          <div className={styles.bottomDivider}>
            <p className={styles.bottomLabels}>
              EVENTOS
              <br />
              PERSONAS
              <br />
              CULTURA
              <br />
              COMUNIDAD
            </p>
          </div>
        </div>
      </div>
    </aside>
    </>
  );
}
