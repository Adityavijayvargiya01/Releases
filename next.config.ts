import type { NextConfig } from "next"

const appleTouchIconPaths = [
  "/apple-touch-icon.png",
  "/apple-touch-icon-precomposed.png",
  "/apple-touch-icon-120x120.png",
  "/apple-touch-icon-120x120-precomposed.png",
  "/apple-touch-icon-152x152.png",
  "/apple-touch-icon-167x167.png",
  "/apple-touch-icon-180x180.png",
  "/apple-touch-icon-180x180-precomposed.png",
]

const nextConfig: NextConfig = {
  experimental: {
    optimizePackageImports: ["@phosphor-icons/react"],
  },
  // Apple searches the site root for apple-touch-icon*.png when adding Favorites / Home Screen.
  // https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/ConfiguringWebApplications/ConfiguringWebApplications.html
  async rewrites() {
    return appleTouchIconPaths.map((source) => ({
      source,
      destination: "/apple-icon",
    }))
  },
}

export default nextConfig
