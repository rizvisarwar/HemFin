import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  async redirects() {
    // There is no separate sign-up (HEM-031): Google creates the account on first sign-in. Old links
    // (including the invitation's `?next=/invite`) land on /sign-in; the query string is passed on and
    // `next` is sanitised there before it is used.
    return [{ source: "/sign-up", destination: "/sign-in", permanent: false }];
  },
  async headers() {
    return [
      {
        // The invitation page handles a secret token (in the URL fragment, then in sessionStorage).
        // Nothing on it may leak the page URL to another site, so no Referer is ever sent from it.
        source: "/invite",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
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
