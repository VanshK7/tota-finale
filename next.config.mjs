/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The pre-synthesised talk-flow lines never change for a given hash, so they can
  // be cached hard. Anything not in the pool still goes through /api/speak.
  async headers() {
    return [{ source: "/audio/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] }];
  },
};
export default nextConfig;
