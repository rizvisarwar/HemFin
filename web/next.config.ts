import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  async redirects() {
    // There is no separate sign-up (HEM-031): Google creates the account on first sign-in. Old links
    // (including the invitation's `?next=/invite`) land on /sign-in; the query string is passed on and
    // `next` is sanitised there before it is used.
    return [
      { source: "/sign-up", destination: "/sign-in", permanent: false },
      // Expenses and income merged into Transactions (docs/design/minimal-ui.md 10.2). 308, so the
      // method is kept and browsers remember it. Any other query (`?new=1`) is passed on as is.
      {
        source: "/expenses",
        has: [{ type: "query", key: "contract_id", value: "(?<contract>.+)" }],
        destination: "/transactions?type=spending&contract=:contract",
        permanent: true,
      },
      { source: "/expenses", destination: "/transactions?type=spending", permanent: true },
      { source: "/income", destination: "/transactions?type=earnings", permanent: true },
      // Recurring earnings sources moved to Settings (10.6).
      { source: "/income/sources", destination: "/settings/earnings-sources", permanent: true },
      // The household tabs merged into one page (10.4). The household page never redirects, so there is no loop.
      // `/invitations` opens the "Pending invitations" disclosure through the `#pending` anchor.
      { source: "/household/:spaceId/members", destination: "/household/:spaceId", permanent: true },
      { source: "/household/:spaceId/invitations", destination: "/household/:spaceId#pending", permanent: true },
    ];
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
