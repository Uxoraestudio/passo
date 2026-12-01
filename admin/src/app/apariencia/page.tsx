import { redirect } from "next/navigation";

// Apariencia now lives in «Sitio web».
export default async function AparienciaPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  redirect(tab === "hero" ? "/sitio-web/?tab=hero" : "/sitio-web/");
}
