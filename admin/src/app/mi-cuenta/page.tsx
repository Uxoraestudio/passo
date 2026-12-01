import type { Metadata } from "next";
import AuthGuard from "@/components/AuthGuard";
import AppSidebar from "@/components/dashboard/AppSidebar";
import DashboardTopbar from "@/components/dashboard/DashboardTopbar";
import ConfigContent from "@/components/dashboard/ConfigContent";
import styles from "../inicio/page.module.css";

export const metadata: Metadata = {
  title: "Mi cuenta | Aforiq Admin",
  description: "Tu nombre, tu contraseña y la guía del panel.",
};

// Everyone's own account: no role permission needed.
export default function MiCuentaPage() {
  return (
    <AuthGuard>
      <div className={styles.shell}>
        <AppSidebar />
        <div className={styles.content}>
          <DashboardTopbar />
          <ConfigContent />
        </div>
      </div>
    </AuthGuard>
  );
}
