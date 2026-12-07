import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

/**
 * Security headers on every response (audit F-04). The CSP keeps 'unsafe-inline' for scripts because the App Router
 * inlines its hydration data and the theme script runs before paint; everything else is same-origin. Pages can never
 * be framed (clickjacking an approval), and the one-tap approval page sends no Referer so its token never leaks.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://avatars.githubusercontent.com",
  "font-src 'self' data:",
  `connect-src 'self'${isProd ? "" : " ws: wss:"}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self' https://github.com",
  "object-src 'none'",
  ...(isProd ? ["upgrade-insecure-requests"] : [])
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(isProd ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : [])
];

const nextConfig: NextConfig = {
  typedRoutes: false,
  reactStrictMode: true,
  poweredByHeader: false,
  // Do not write AGENTS.md into the repo on `next dev`.
  agentRules: false,
  // The dev badge would sit on the floating sidebar (bottom left) or the Cofounder button (bottom right).
  devIndicators: false,
  // Database drivers load at runtime from node_modules instead of being bundled.
  serverExternalPackages: ["pg", "pg-boss", "@prisma/adapter-pg"],
  turbopack: {
    root: __dirname
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Signed one-tap links carry their token in the path: never send it to anyone else.
      { source: "/approve/:token*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }, { key: "Cache-Control", value: "no-store" }] },
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] }
    ];
  }
};

export default nextConfig;
