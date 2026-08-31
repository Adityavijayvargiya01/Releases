import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  // iOS Safari probes these well-known paths when adding a Favorite / Home Screen
  // icon and ignores Next's generated /apple-icon?hash URL if they 404.
  async rewrites() {
    return [
      { source: "/apple-touch-icon.png", destination: "/apple-icon" },
      { source: "/apple-touch-icon-precomposed.png", destination: "/apple-icon" },
      { source: "/apple-touch-icon-120x120.png", destination: "/apple-icon" },
      { source: "/apple-touch-icon-120x120-precomposed.png", destination: "/apple-icon" },
      { source: "/apple-touch-icon-152x152.png", destination: "/apple-icon" },
      { source: "/apple-touch-icon-167x167.png", destination: "/apple-icon" },
      { source: "/apple-touch-icon-180x180.png", destination: "/apple-icon" },
      { source: "/apple-touch-icon-180x180-precomposed.png", destination: "/apple-icon" },
    ]
  },
}

export default nextConfig
