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
  // Apple's docs: if no matching link tag, Safari probes these root filenames.
  // https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/ConfiguringWebApplications/ConfiguringWebApplications.html
  async rewrites() {
    return appleTouchIconPaths
      .filter((source) => source !== "/apple-touch-icon.png")
      .map((source) => ({ source, destination: "/apple-touch-icon.png" }))
  },
  async headers() {
    return [
      {
        source: "/apple-touch-icon:path*",
        headers: [
          { key: "Content-Type", value: "image/png" },
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ]
  },
}

export default nextConfig
