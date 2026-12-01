import { Suspense } from "react";
import type { Metadata } from "next";
import AuthGuard from "@/components/AuthGuard";
import AppSidebar from "@/components/dashboard/AppSidebar";
import DashboardTopbar from "@/components/dashboard/DashboardTopbar";
import ProductorasArea from "@/components/dashboard/ProductorasArea";
import { SkeletonCards } from "@/components/Skeleton";
import styles from "../inicio/page.module.css";

export const metadata: Metadata = {
  title: "Productoras | Aforiq Admin",
  description: "Productoras de la plataforma y las solicitudes de productores que quieren vender con Aforiq.",
};

export default function ProductorasPage() {
  return (
    <AuthGuard>
      <div className={styles.shell}>
        <AppSidebar />
        <div className={styles.content}>
          <DashboardTopbar />
          {/* The tab comes from ?tab=: read on the client. */}
          <Suspense fallback={<SkeletonCards count={3} label="Cargando productoras…" />}>
            <ProductorasArea />
          </Suspense>
        </div>
      </div>
    </AuthGuard>
  );
}
