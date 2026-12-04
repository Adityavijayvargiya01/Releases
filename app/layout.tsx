import type { Metadata, Viewport } from "next"
import localFont from "next/font/local"
import { Geist_Mono, Inter, Plus_Jakarta_Sans } from "next/font/google"
import "./globals.css"
import { BootSplash } from "@/components/boot-splash"
import { Toaster } from "@/components/ui/sonner"
import { cn } from "@/lib/utils"

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
})

// Identifiers like owner/repo — softer than mono, still technical.
const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
})

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
})

// Display face for the hero heading (205TF Exposure, variable EXPO axis).
const exposure = localFont({
  src: "./fonts/205TF-Exposure-ExposureVAR.ttf",
  variable: "--font-display",
  display: "swap",
})

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#C8DFDB",
}

export const metadata: Metadata = {
  metadataBase: new URL("https://releases.adityavijayvargiya.me"),
  title: {
    default: "Releases",
    template: "%s · Releases",
  },
  description:
    "Read the changelog of any GitHub repository as a clean timeline. Many open source projects skip a changelog page and publish release notes on GitHub instead — this makes them readable.",
  openGraph: {
    title: "Releases",
    description:
      "Paste any GitHub repository and read its release notes in a clean, readable changelog timeline.",
    type: "website",
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "48x48" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: [
      {
        url: "/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
  manifest: "/site.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Releases",
    statusBarStyle: "default",
  },
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={cn(
        "h-full antialiased font-sans",
        inter.variable,
        jakarta.variable,
        exposure.variable,
        geistMono.variable,
      )}
    >
      <body className="flex min-h-full flex-col">
        <BootSplash />
        {children}
        <Toaster position="bottom-right" />
      </body>
    </html>
  )
}
