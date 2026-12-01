import { createClient } from "@/lib/supabase/client";
import { missingFunction } from "@/lib/validation-data";

// Home hero: the events marked «Mostrar en hero» plus banners that aren't
// events, in one manual order (20261130120000_hero_banners.sql).

export type HeroBanner = {
  id: string;
  eyebrow: string | null;
  title: string | null;
  subtitle: string | null;
  cta_label: string | null;
  link_url: string | null;
  image_url: string;
  mobile_image_url: string | null;
  alt: string;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  hero_order: number;
};

export type HeroEvent = {
  id: string;
  title: string;
  event_date: string;
  status: string;
  image: string | null;
  hero_order: number | null;
};

export type HeroItem = { kind: "event"; event: HeroEvent } | { kind: "banner"; banner: HeroBanner };

/** What the web shows at most; the rest wait their turn. */
export const HERO_MAX_SLIDES = 8;

/** The hero migration isn't applied yet. */
export class HeroUnavailable extends Error {}

export type BannerDraft = Omit<HeroBanner, "id" | "hero_order"> & { id?: string };

export const emptyBanner: BannerDraft = {
  eyebrow: "",
  title: "",
  subtitle: "",
  cta_label: "",
  link_url: "",
  image_url: "",
  mobile_image_url: "",
  alt: "",
  is_active: true,
  starts_at: null,
  ends_at: null,
};

const orderKey = (item: HeroItem) => (item.kind === "event" ? item.event.hero_order : item.banner.hero_order);
const dateKey = (item: HeroItem) => (item.kind === "event" ? item.event.event_date : "");

/** Same order as the web: ordered slides first, the rest by date. */
export function sortHero(items: HeroItem[]): HeroItem[] {
  return [...items].sort((a, b) => {
    const oa = orderKey(a);
    const ob = orderKey(b);
    if (oa != null && ob != null && oa !== ob) return oa - ob;
    if (oa != null && ob == null) return -1;
    if (oa == null && ob != null) return 1;
    return dateKey(a).localeCompare(dateKey(b));
  });
}

export async function fetchHero(): Promise<HeroItem[]> {
  const supabase = createClient();
  const [events, banners] = await Promise.all([
    supabase
      .from("events")
      .select("id, title, event_date, status, hero_image_url, image_url, hero_order")
      .eq("show_in_hero", true)
      .order("event_date", { ascending: true }),
    supabase.from("hero_banners").select("*").order("hero_order", { ascending: true }),
  ]);
  if (events.error?.code === "42703" || banners.error?.code === "42P01" || banners.error?.code === "PGRST205") throw new HeroUnavailable();
  if (events.error) throw events.error;
  if (banners.error) throw banners.error;
  const items: HeroItem[] = [
    ...(events.data ?? []).map(
      (e): HeroItem => ({
        kind: "event",
        event: {
          id: e.id,
          title: e.title,
          event_date: e.event_date,
          status: e.status,
          image: e.hero_image_url || e.image_url || null,
          hero_order: e.hero_order,
        },
      })
    ),
    ...((banners.data ?? []) as HeroBanner[]).map((b): HeroItem => ({ kind: "banner", banner: b })),
  ];
  return sortHero(items);
}

function friendly(error: { message?: string; code?: string }, fallback: string): Error {
  if (error.message?.includes("FORBIDDEN") || error.code === "42501") return new Error("Tu rol no permite editar el hero.");
  if (error.code === "23514") return new Error("Revisa los datos: el enlace debe empezar con / o https://, y el botón necesita texto y enlace.");
  return new Error(fallback);
}

export async function saveHeroOrder(items: HeroItem[]): Promise<void> {
  const payload = items.map((i) => ({ kind: i.kind, id: i.kind === "event" ? i.event.id : i.banner.id }));
  const { error } = await createClient().rpc("admin_set_hero_order", { p_items: payload });
  if (error) {
    if (missingFunction(error, "admin_set_hero_order")) throw new HeroUnavailable();
    throw friendly(error, "No pudimos guardar el orden. Inténtalo de nuevo.");
  }
}

const blank = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);

/** Creates (at the end of the hero) or updates a banner. */
export async function saveBanner(draft: BannerDraft, nextOrder: number): Promise<void> {
  const supabase = createClient();
  const row = {
    eyebrow: blank(draft.eyebrow),
    title: blank(draft.title),
    subtitle: blank(draft.subtitle),
    cta_label: blank(draft.cta_label),
    link_url: blank(draft.link_url),
    image_url: draft.image_url,
    mobile_image_url: blank(draft.mobile_image_url),
    alt: draft.alt.trim(),
    is_active: draft.is_active,
    starts_at: draft.starts_at || null,
    ends_at: draft.ends_at || null,
    updated_at: new Date().toISOString(),
  };
  const { error } = draft.id
    ? await supabase.from("hero_banners").update(row).eq("id", draft.id)
    : await supabase.from("hero_banners").insert({ ...row, hero_order: nextOrder });
  if (error) throw friendly(error, "No pudimos guardar el banner. Inténtalo de nuevo.");
}

export async function setBannerActive(id: string, active: boolean): Promise<void> {
  const { error } = await createClient().from("hero_banners").update({ is_active: active, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) throw friendly(error, "No pudimos actualizar el banner.");
}

export async function deleteBanner(id: string): Promise<void> {
  const { error } = await createClient().from("hero_banners").delete().eq("id", id);
  if (error) throw friendly(error, "No pudimos eliminar el banner.");
}

export async function removeEventFromHero(eventId: string): Promise<void> {
  const { error } = await createClient().rpc("admin_remove_event_from_hero", { p_event_id: eventId });
  if (error) throw friendly(error, "No pudimos quitar el evento del hero.");
}

export async function uploadHeroImage(file: File): Promise<string> {
  const supabase = createClient();
  const ext = file.name.split(".").pop() || "jpg";
  const path = `hero/banner-${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from("branding").upload(path, file, { upsert: true });
  if (error) throw error;
  return supabase.storage.from("branding").getPublicUrl(path).data.publicUrl;
}

/** Live, scheduled, ended or paused, as of now. */
export function bannerState(b: Pick<HeroBanner, "is_active" | "starts_at" | "ends_at">, now = new Date()): "live" | "scheduled" | "ended" | "paused" {
  if (!b.is_active) return "paused";
  if (b.ends_at && new Date(b.ends_at) <= now) return "ended";
  if (b.starts_at && new Date(b.starts_at) > now) return "scheduled";
  return "live";
}
