const FALLBACK_ORIGIN = "https://ai-flow-platform-v2-saas.onrender.com";

/**
 * Derive the public origin from PUBLIC_SITE_URL or incoming proxy/request headers.
 * Used by both the landing page and /install so widget snippets always match the
 * active deployment host and seamlessly adapt when a custom domain is connected.
 */
export function publicOriginFromHeaders(headers: Headers): string {
  const configured = process.env.PUBLIC_SITE_URL?.trim();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // fall through to request headers
    }
  }

  const forwardedHost = (headers.get("x-forwarded-host") ?? "").split(",")[0].trim();
  const host = forwardedHost || (headers.get("host") ?? "").trim();
  if (host) {
    const forwardedProto = (headers.get("x-forwarded-proto") ?? "").split(",")[0].trim();
    const proto =
      forwardedProto || (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
    return `${proto}://${host}`;
  }

  return FALLBACK_ORIGIN;
}

/**
 * Absolute URL on the site the visitor is actually on.
 *
 * Behind Railway's proxy request.url says localhost:8080, so every redirect
 * built from it sent people to a server that only exists inside the container.
 * That is exactly what a Google sign-in did: consent on aiflow.forum, then a
 * redirect to localhost:8080/calendar/confirm and a dead fox page.
 */
export function publicUrl(path: string, request: Request): URL {
  const configured = process.env.PUBLIC_SITE_URL;
  if (configured) return new URL(path, configured);

  const forwardedHost = (request.headers.get("x-forwarded-host") ?? "").split(",")[0].trim();
  if (forwardedHost) {
    const proto = (request.headers.get("x-forwarded-proto") ?? "https").split(",")[0].trim();
    return new URL(path, `${proto}://${forwardedHost}`);
  }
  return new URL(path, new URL(request.url).origin);
}
