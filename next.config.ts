import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cheap browser protections that cannot affect how the app works: no content
  // type guessing, no leaking page addresses to other sites, and no embedding
  // the app in another site's frame.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
    ];
  },
  experimental: {
    // TypeScript 7 does not ship the compiler API that Next.js uses for type
    // checking. This flag tells Next.js to invoke the TypeScript CLI directly
    // (tsc) instead, which works with TypeScript 7's native Go-based compiler.
    useTypeScriptCli: true,
  },
};

export default nextConfig;
