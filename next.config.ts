import type { NextConfig } from "next";

const isDevelopment = process.env.NODE_ENV === "development";

const baseSecurityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" },
];

function buildCsp(frameAncestors: string) {
  return [
    "default-src 'self'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob: data:",
    "font-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    `script-src 'self' 'unsafe-inline'${isDevelopment ? " 'unsafe-eval'" : ""}`,
    "connect-src 'self'",
    `frame-ancestors ${frameAncestors}`,
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

const appSecurityHeaders = [
  ...baseSecurityHeaders,
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: buildCsp("'none'") },
];

const embedSecurityHeaders = [
  ...baseSecurityHeaders,
  { key: "Content-Security-Policy", value: buildCsp("*") },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // ffmpeg-static resolves to a real binary on disk; bundling breaks the path
  serverExternalPackages: ["ffmpeg-static"],
  turbopack: { root: process.cwd() },
  async headers() {
    return [
      { source: "/embed", headers: embedSecurityHeaders },
      { source: "/embed/:path*", headers: embedSecurityHeaders },
      { source: "/((?!embed(?:/|$)).*)", headers: appSecurityHeaders },
    ];
  },
};

export default nextConfig;
