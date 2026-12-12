/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  /* Which build is live, in the app itself, so nobody has to ask. Vercel gives the
     commit at build time; a local build says so plainly. */
  env: {
    NEXT_PUBLIC_BUILD_SHA: (process.env.VERCEL_GIT_COMMIT_SHA || "local").slice(0, 7),
    NEXT_PUBLIC_BUILD_AT: new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC",
  },
  // The pre-synthesised talk-flow lines never change for a given hash, so they can
  // be cached hard. Anything not in the pool still goes through /api/speak.
  async headers() {
    return [{ source: "/audio/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] }];
  },
};
export default nextConfig;
