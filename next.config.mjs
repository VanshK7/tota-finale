/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The pre-synthesised clips are named by a hash of their line, so a given file
  // never changes and can be cached hard. manifest.json is not hashed and changes
  // whenever clips are added, so it must be revalidated. Anything not in the pool
  // still goes through /api/speak.
  async headers() {
    return [{ source: "/audio/:clip([0-9a-f]{16}\\.mp3)", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] }];
  },
};
export default nextConfig;
