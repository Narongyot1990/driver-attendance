import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // This app reads live attendance data (DB-backed), so the fine-grained
  // "use cache" model isn't a fit yet — plain dynamic rendering is simpler.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
