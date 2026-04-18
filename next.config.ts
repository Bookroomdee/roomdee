import createNextIntlPlugin from "next-intl/plugin";
import type { NextConfig } from "next";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

// Use the real filesystem path to avoid Windows casing mismatches
// that break Turbopack's pnpm symlink resolution.
const dirname = fs.realpathSync.native(path.dirname(fileURLToPath(import.meta.url)));

const withNextIntl = createNextIntlPlugin("./src/shared/lib/i18n/request.ts");

const nextConfig: NextConfig = {
  turbopack: {
    root: dirname,
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
      {
        protocol: "https",
        hostname: "*.supabase.in",
        pathname: "/storage/v1/object/public/**",
      },
      // Google OAuth profile photos
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
    ],
  },
  async headers() {
    const isProduction = process.env.NODE_ENV === "production";
    const scriptSrc = isProduction
      ? "'self' https://challenges.cloudflare.com"
      : "'self' 'unsafe-eval' 'unsafe-inline' https://challenges.cloudflare.com";

    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              // In production: tight CSP (no unsafe-eval/unsafe-inline)
              // In dev: loose CSP for Next.js dev server and RSC inline scripts
              `script-src ${scriptSrc}`,
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob: https://*.supabase.co https://*.supabase.in https://lh3.googleusercontent.com https://*.tile.openstreetmap.org",
              "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.supabase.in https://*.upstash.io https://*.tile.openstreetmap.org",
              "font-src 'self'",
              // Cloudflare Turnstile renders in an iframe
              "frame-src 'self' https://challenges.cloudflare.com",
              "object-src 'none'",
            ].join("; "),
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
