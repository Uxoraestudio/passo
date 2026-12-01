import { redirect } from "next/navigation";

// Configuración is now «Mi cuenta».
export default function ConfiguracionPage() {
  redirect("/mi-cuenta/");
}
