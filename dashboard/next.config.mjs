/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // PGlite (the in-process Postgres used for local runs and tests) loads wasm from disk and cannot be bundled.
  experimental: { serverComponentsExternalPackages: ["@electric-sql/pglite", "pg"] },
  // The dashboard holds prospect personal data: never let it be framed or indexed.
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
};
export default nextConfig;
