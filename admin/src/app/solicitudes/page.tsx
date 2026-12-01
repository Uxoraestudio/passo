import { redirect } from "next/navigation";

// Solicitudes now lives in Productoras → Solicitudes.
export default function SolicitudesPage() {
  redirect("/productoras/?tab=solicitudes");
}
