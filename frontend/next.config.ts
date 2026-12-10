import type { NextConfig } from "next";

// The browser only ever talks to this Next.js origin; /api/* is forwarded to the FastAPI backend.
// That keeps the session cookie first-party (httpOnly, SameSite=Lax) and avoids CORS entirely.
const API_ORIGIN = process.env.API_ORIGIN ?? "http://127.0.0.1:8000";

const nextConfig: NextConfig = {
  // The Docker image uses the self-contained server build.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  cacheComponents: true,
  // Don't generate AGENTS.md in the project.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    // Uploads (up to 50 MB, enforced by the API) pass through the /api rewrite; the default buffer is 10 MB.
    proxyClientMaxBodySize: "55mb",
    // AI interior design answers in up to a couple of minutes; don't cut the proxied request off at 30 s.
    proxyTimeout: 240_000,
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async redirects() {
    return [
      { source: "/dashboard", destination: "/projects", permanent: true },
      { source: "/register", destination: "/signup", permanent: true },
      { source: "/projects/:id/edit", destination: "/projects/:id/correct", permanent: true },
    ];
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_ORIGIN}/api/:path*` }];
  },
};

export default nextConfig;
