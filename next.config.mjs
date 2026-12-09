/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Local dev only: the app calls /api/ on non-Vercel hosts; forward to the live Modal backend.
  async rewrites() {
    return [{ source: "/api/:path*", destination: "https://vanshkharidia7--tota-finale-web.us-east.modal.run/api/:path*" }];
  },
};
export default nextConfig;
