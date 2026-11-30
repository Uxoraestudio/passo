/**
 * aforiq.com is the international entry: it asks for the country. aforiq.cl
 * is the Chilean site and opens straight away.
 *
 * aforiq.localhost (any port) behaves like aforiq.com for local testing:
 * browsers send *.localhost to this computer.
 */
const COUNTRY_PICKER_HOSTS = new Set(["aforiq.com", "www.aforiq.com", "aforiq.localhost"]);

export function isCountryPickerHost(host: string | null | undefined) {
  return !!host && COUNTRY_PICKER_HOSTS.has(host.split(":")[0].toLowerCase());
}

/**
 * Where "Chile" goes: aforiq.cl, or the local site when testing on
 * aforiq.localhost. Locally that's cl.localhost (same server), not plain
 * localhost: Next makes a redirect to its own origin relative, which would
 * loop back to aforiq.localhost.
 */
export function chileSiteUrl(host: string | null | undefined) {
  const [name, port] = (host ?? "").toLowerCase().split(":");
  if (name.endsWith(".localhost")) return `http://cl.localhost${port ? `:${port}` : ""}`;
  return process.env.CHILE_SITE_URL || "https://aforiq.cl";
}
