import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { chileSiteUrl, isCountryPickerHost } from "@/lib/country-hosts";

export async function proxy(request: NextRequest) {
  // aforiq.com: the home asks for the country; any other page belongs to aforiq.cl.
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (isCountryPickerHost(host)) {
    const { pathname, search } = request.nextUrl;
    if (pathname === "/") return NextResponse.rewrite(new URL("/pais/", request.url));
    // The picker lives at "/": /pais/ typed by hand goes back there (the site adds a trailing slash).
    if (pathname === "/pais" || pathname === "/pais/") return NextResponse.redirect(new URL("/", request.url), 307);
    // Temporary (307), not permanent: browsers would remember a 308 even if aforiq.com later gets pages of its own.
    return NextResponse.redirect(new URL(pathname + search, chileSiteUrl(host)), 307);
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    }
  );

  // Refreshes an expired session and verifies it locally (ES256 keys), without
  // a round trip to Supabase Auth on every request.
  await supabase.auth.getClaims();

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|images/).*)"],
};
