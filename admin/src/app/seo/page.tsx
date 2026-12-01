import { redirect } from "next/navigation";

// SEO now lives in «Sitio web» → Google y redes.
export default function SeoPage() {
  redirect("/sitio-web/?tab=seo");
}
