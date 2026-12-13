import type { NextConfig } from "next";

const config: NextConfig = {
  allowedDevOrigins: [
    "127.0.0.1",
    "localhost",
    "**.run.app",
    "*.run.app",
    "rahul-victus.tail931157.ts.net",
  ],
  poweredByHeader: false,
  experimental: {
    agentUpgrade: "security",
    staleTimes: {
      dynamic: 20,
    },
  },

  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

export default config;