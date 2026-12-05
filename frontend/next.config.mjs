/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  compress: true,
  compiler: { removeConsole: process.env.NODE_ENV === "production" ? { exclude: ["error", "warn"] } : false },
  experimental: { optimizePackageImports: ["framer-motion"] },
  async rewrites() {
    const apiBase = (process.env.ORACY_API_BASE_URL || "http://127.0.0.1:8000/api/v1").replace(/\/$/, "");
    return [{ source: "/api/v1/interviews/live", destination: `${apiBase}/interviews/live` }];
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "imgcdn.stablediffusionweb.com",
        pathname: "/2025/1/16/**",
      },
      {
        protocol: "https",
        hostname: "www.lightxeditor.com",
        pathname: "/blog/wp-content/uploads/2026/06/**",
      },
    ],
  },
  // Photos in /public change rarely: let browsers and the CDN keep them for a week.
  async headers() {
    return [
      { source: "/:dir(testimonials|landing)/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }] },
    ];
  },
  // Keep the older prototype URLs working.
  async redirects() {
    return [
      { source: "/sign-in", destination: "/login", permanent: true },
      { source: "/sign-up", destination: "/signup", permanent: true },
    ];
  },
};

export default nextConfig;
