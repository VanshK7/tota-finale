/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Clip names are content hashes, so they cache forever. manifest.json is not hashed.
  async headers() {
    return [{ source: "/audio/:clip([0-9a-f]{16}\\.mp3)", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] }];
  },
};
export default nextConfig;
