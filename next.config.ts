import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // כל דומיין שממנו מגיעות תמונות/מדיה במערכת
    remotePatterns: [
      // Pollinations — תמונות
      { protocol: "https", hostname: "image.pollinations.ai" },
      { protocol: "https", hostname: "gen.pollinations.ai" },
      // fal.ai — תמונות ווידאו (CDN הראשי)
      { protocol: "https", hostname: "fal.media" },
      { protocol: "https", hostname: "**.fal.media" },   // subdomains
      { protocol: "https", hostname: "fal.run" },
      { protocol: "https", hostname: "**.fal.run" },
      // storage.googleapis.com — fal.ai מאחסן שם לפעמים
      { protocol: "https", hostname: "storage.googleapis.com" },
    ],
  },

  // מאפשר לשרת Next.js להגיש קבצי וידאו בלי timeout קצר
  experimental: {
    serverActions: {
      bodySizeLimit: "50mb",
    },
  },
};

export default nextConfig;
