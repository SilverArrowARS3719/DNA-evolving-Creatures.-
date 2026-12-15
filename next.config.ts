import type { NextConfig } from "next";

// Fully client-side app (3D + IndexedDB), so no Cache Components / prerender of the canvases.
const nextConfig: NextConfig = {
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
