import type { Metadata } from "next"
import localFont from "next/font/local"
import { Geist_Mono, Inter, Plus_Jakarta_Sans } from "next/font/google"
import "./globals.css"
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

export const metadata: Metadata = {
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
        {children}
        <Toaster position="bottom-right" />
      </body>
    </html>
  )
}
