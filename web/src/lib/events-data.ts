import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { CACHE_SECONDS, createPublicClient } from "@/lib/supabase/public";
import type { Slide } from "@/components/Hero";
import { type EventCardData, type EventRow, toEventCardData, toHeroSlide } from "@/lib/events";

type LivePrice = { event_id: string; min_price: number | null; normal_min_price: number | null; phase_name: string | null };

/** Cards show today's price: during a presale price_base is replaced by the presale price. */
async function withLivePrices(rows: EventRow[]): Promise<EventRow[]> {
  if (rows.length === 0) return rows;
  const { data, error } = await createPublicClient().rpc("get_event_prices", { p_event_ids: rows.map((r) => r.id) });
  if (error || !data) return rows;
  const live = new Map((data as LivePrice[]).map((p) => [p.event_id, p]));
  return rows.map((row) => {
    const p = live.get(row.id);
    if (!p) return row;
    return { ...row, price_base: p.min_price ?? row.price_base, sale_phase_name: p.phase_name };
  });
}

// Published events are the same for every visitor: cached and shared (see CACHE_SECONDS).
const publishedRows = unstable_cache(
  async (): Promise<EventRow[]> => {
    const { data } = await createPublicClient().from("events").select("*").neq("status", "borrador").order("event_date", { ascending: true });
    return withLivePrices((data ?? []) as EventRow[]);
  },
  ["published-events"],
  { revalidate: CACHE_SECONDS.events, tags: ["events"] }
);

/** Most slides the hero shows (events and banners together). */
const HERO_MAX_SLIDES = 8;

const heroRows = unstable_cache(
  async (): Promise<EventRow[]> => {
    const { data } = await createPublicClient()
      .from("events")
      .select("*")
      .eq("show_in_hero", true)
      .neq("status", "borrador")
      .order("event_date", { ascending: true })
      .limit(HERO_MAX_SLIDES);
    return withLivePrices((data ?? []) as EventRow[]);
  },
  ["hero-events"],
  { revalidate: CACHE_SECONDS.events, tags: ["events"] }
);

type HeroBannerRow = {
  id: string;
  eyebrow: string | null;
  title: string | null;
  subtitle: string | null;
  cta_label: string | null;
  link_url: string | null;
  image_url: string;
  mobile_image_url: string | null;
  alt: string;
  hero_order: number;
};

// Banners made in Apariencia → Hero. RLS only returns the ones live right now.
// Missing table (migration not applied) = no banners.
const heroBannerRows = unstable_cache(
  async (): Promise<HeroBannerRow[]> => {
    const { data, error } = await createPublicClient().from("hero_banners").select("*").order("hero_order", { ascending: true });
    if (error) return [];
    return (data ?? []) as HeroBannerRow[];
  },
  ["hero-banners"],
  { revalidate: CACHE_SECONDS.events, tags: ["events"] }
);

function bannerSlide(b: HeroBannerRow): Slide {
  return {
    id: `banner-${b.id}`,
    kind: "banner",
    image: b.image_url,
    mobileImage: b.mobile_image_url,
    alt: b.alt,
    eyebrow: b.eyebrow ?? "",
    title: b.title ?? "",
    subtitle: b.subtitle ?? "",
    date: "",
    venue: "",
    price: "",
    href: b.link_url,
    ctaLabel: b.cta_label,
  };
}

const publishedRowBySlug = unstable_cache(
  async (slug: string): Promise<EventRow | null> => {
    const { data } = await createPublicClient().from("events").select("*").eq("slug", slug).neq("status", "borrador").maybeSingle();
    return (data as EventRow) ?? null;
  },
  ["event-by-slug"],
  { revalidate: CACHE_SECONDS.events, tags: ["events"] }
);

export const getPublishedEventRows = cache(async (): Promise<EventRow[]> => publishedRows());

export const getAllEvents = cache(async (): Promise<EventCardData[]> => {
  return (await getPublishedEventRows()).map(toEventCardData);
});

/**
 * Hero slides: events marked «Mostrar en hero» and live banners in the order
 * set in Apariencia → Hero. Ordered slides first, the rest (events never
 * ordered) by date.
 */
export const getHeroEvents = cache(async (): Promise<Slide[]> => {
  const [events, banners] = await Promise.all([heroRows(), heroBannerRows()]);
  const items = [
    ...events.map((row) => ({ order: row.hero_order ?? null, date: row.event_date, slide: toHeroSlide(row) })),
    ...banners.map((b) => ({ order: b.hero_order, date: "", slide: bannerSlide(b) })),
  ];
  items.sort((a, b) => {
    if (a.order != null && b.order != null && a.order !== b.order) return a.order - b.order;
    if (a.order != null && b.order == null) return -1;
    if (a.order == null && b.order != null) return 1;
    return a.date.localeCompare(b.date);
  });
  return items.slice(0, HERO_MAX_SLIDES).map((i) => i.slide);
});

export const getEventRowBySlug = cache(async (slug: string): Promise<EventRow | undefined> => {
  const published = await publishedRowBySlug(slug);
  if (published) return published;
  // Drafts aren't public: staff previewing one read it with their own session (not cached).
  const supabase = await createClient();
  const { data } = await supabase.from("events").select("*").eq("slug", slug).maybeSingle();
  return (data as EventRow) ?? undefined;
});
