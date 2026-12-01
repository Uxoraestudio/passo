-- Hero banners: slides of the home hero that aren't events (a campaign, a
-- partner, an announcement). Managed in Apariencia → Hero by platform staff.
--
-- The hero mixes them with the events marked «Mostrar en hero» in one manual
-- order: hero_banners.hero_order and events.hero_order share the same scale.
-- Events without an order go after the ordered slides, by date.

create table if not exists public.hero_banners (
  id uuid primary key default gen_random_uuid(),
  eyebrow text check (char_length(eyebrow) <= 40),
  title text check (char_length(title) <= 90),
  subtitle text check (char_length(subtitle) <= 180),
  cta_label text check (char_length(cta_label) <= 30),
  -- Internal path ("/eventos/") or an https link.
  link_url text check (link_url is null or link_url ~ '^(/[^/]|/$|https://)'),
  image_url text not null,
  mobile_image_url text,
  alt text not null check (char_length(btrim(alt)) between 1 and 160),
  is_active boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  hero_order integer not null default 0,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint hero_banners_dates_check check (starts_at is null or ends_at is null or ends_at > starts_at),
  -- A button needs both its text and where it goes.
  constraint hero_banners_cta_check check ((cta_label is null) = (link_url is null))
);

create index if not exists hero_banners_order_idx on public.hero_banners (hero_order);

alter table public.hero_banners enable row level security;

-- Visitors: only what's live right now.
drop policy if exists "Public reads live hero banners" on public.hero_banners;
create policy "Public reads live hero banners" on public.hero_banners
  for select to anon, authenticated
  using (is_active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()));

-- Platform staff who edit Apariencia: everything.
drop policy if exists "Appearance editors manage hero banners" on public.hero_banners;
create policy "Appearance editors manage hero banners" on public.hero_banners
  for all to authenticated
  using (public.is_platform_staff() and public.staff_permission('apariencia') = 'edit')
  with check (public.is_platform_staff() and public.staff_permission('apariencia') = 'edit');

grant select on public.hero_banners to anon, authenticated;
grant insert, update, delete on public.hero_banners to authenticated;

-- Events share the order.
alter table public.events add column if not exists hero_order integer;

-- Saves the hero order: [{"kind":"event"|"banner","id":"…"}, …] top to bottom.
create or replace function public.admin_set_hero_order(p_items jsonb)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_item jsonb;
  v_pos integer := 0;
begin
  if not (public.is_platform_staff() and public.staff_permission('apariencia') = 'edit') then
    raise exception 'FORBIDDEN';
  end if;
  if jsonb_typeof(p_items) <> 'array' then
    raise exception 'INVALID_ITEMS';
  end if;
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_pos := v_pos + 1;
    if v_item ->> 'kind' = 'event' then
      update public.events set hero_order = v_pos where id = (v_item ->> 'id')::uuid;
    elsif v_item ->> 'kind' = 'banner' then
      update public.hero_banners set hero_order = v_pos, updated_at = now() where id = (v_item ->> 'id')::uuid;
    end if;
  end loop;
end;
$$;

revoke all on function public.admin_set_hero_order(jsonb) from public, anon;
grant execute on function public.admin_set_hero_order(jsonb) to authenticated, service_role;

-- Takes an event out of the hero from Apariencia (same as unticking «Mostrar en hero»).
create or replace function public.admin_remove_event_from_hero(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if not (public.is_platform_staff() and public.staff_permission('apariencia') = 'edit') then
    raise exception 'FORBIDDEN';
  end if;
  update public.events set show_in_hero = false, hero_order = null where id = p_event_id;
end;
$$;

revoke all on function public.admin_remove_event_from_hero(uuid) from public, anon;
grant execute on function public.admin_remove_event_from_hero(uuid) to authenticated, service_role;
