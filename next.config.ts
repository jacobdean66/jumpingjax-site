import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@ffmpeg-installer/ffmpeg"],
  outputFileTracingIncludes: {
    "/api/social-posts/*/*-status": ["./public/marketing/jumping-jax-facility-empty-v2.png", "./public/logo.png", "./public/marketing/venue-footer.svg"],
    "/api/social-posts/*/media-status": ["./node_modules/.pnpm/@ffmpeg-installer+linux-x64*/node_modules/@ffmpeg-installer/linux-x64/**", "./node_modules/@ffmpeg-installer/linux-x64/**"],
    "/api/admin/agents/supervisor-chat": ["./.generated/agent-repository-index.json"],
    "/api/facility/invitations/themes/*": ["./public/invitation-library/**/*.png"],
  },
  allowedDevOrigins: ["192.168.7.161"],
  images: {
    qualities: [70, 72, 74, 75, 78, 82],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "agoqprldqphqrlotopau.supabase.co",
        pathname: "/storage/v1/object/public/rental-inventory-images/**",
      },
      {
        protocol: "https",
        hostname: "api.qrserver.com",
        pathname: "/v1/create-qr-code/**",
      },
    ],
  },
  turbopack: {
    root: process.cwd(),
  },
  async headers() {
    return [
      {
        source: "/admin/invoices/inbox/:path*",
        headers: [
          { key: "Cache-Control", value: "private, no-store, max-age=0" },
          // Native form POSTs need their own origin; external sites still receive no referrer.
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Content-Security-Policy", value: "frame-src 'self'; object-src 'none'; base-uri 'self'" },
        ],
      },
      ...["/rental-agreement/:path*", "/api/rental-agreement/:path*"].map(source => ({
        source,
        headers: [
          { key: "Cache-Control", value: "private, no-store, max-age=0" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      })),
      {
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          {
            key: "Service-Worker-Allowed",
            value: "/",
          },
        ],
      },
    ];
  },
  async redirects() {
    return [
      ...["abbeville", "ware-shoals"].map((city) => ({
        source: `/pages/water-slide-rentals-in-${city}-sc`,
        destination: "/rentals/water-slides",
        permanent: true,
      })),
      {
        source: "/pages/water-slide-rentals-in-greenwood-sc",
        destination: "/rentals/water-slides",
        statusCode: 301,
      },
      {
        source: "/category/waterslides",
        destination: "/rentals/water-slides",
        statusCode: 301,
      },
      ...["bounce-houses", "combos", "inflatable-games", "obstacle-courses", "slides", "water-slides", "foam-parties", "yard-games", "accessories"].map((category) => ({
        source: `/category/${category}/:path*`,
        destination: `/rentals/${category}`,
        permanent: true,
      })),
      {
        source: "/pages/obstacle-course-rentals-in-ware-shoals-sc",
        destination: "/rentals/obstacle-courses",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
