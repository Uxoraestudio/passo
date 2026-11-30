import type { Metadata } from "next";
import { headers } from "next/headers";
import CountryPicker from "@/components/CountryPicker";
import { chileSiteUrl } from "@/lib/country-hosts";
import { getSiteSettings } from "@/lib/site-settings";

export const metadata: Metadata = {
  title: "Aforiq — Elige tu país",
  description: "Entradas digitales, seguras y al instante. Elige tu país: Chile o Venezuela.",
};

// aforiq.com shows this page at "/" (see proxy.ts).
export default async function PaisPage() {
  const [settings, requestHeaders] = await Promise.all([getSiteSettings(), headers()]);
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  return <CountryPicker logoUrl={settings.logoDarkUrl ?? settings.logoPrimaryUrl ?? null} chileUrl={chileSiteUrl(host)} />;
}
