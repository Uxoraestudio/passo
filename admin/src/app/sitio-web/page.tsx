import type { Metadata } from "next";
import AuthGuard from "@/components/AuthGuard";
import AppSidebar from "@/components/dashboard/AppSidebar";
import DashboardTopbar from "@/components/dashboard/DashboardTopbar";
import AppearanceContent from "@/components/dashboard/AppearanceContent";
import styles from "../inicio/page.module.css";

export const metadata: Metadata = {
  title: "Sitio web | Aforiq Admin",
  description: "Logos, colores, hero de la portada y cómo aparece el sitio en Google y redes.",
};

// Opens with Apariencia or with SEO: each role sees the tabs it has.
export default function SitioWebPage() {
  return (
    <AuthGuard module={["apariencia", "seo"]}>
      <div className={styles.shell}>
        <AppSidebar />
        <div className={styles.content}>
          <DashboardTopbar />
          <AppearanceContent />
        </div>
      </div>
    </AuthGuard>
  );
}
