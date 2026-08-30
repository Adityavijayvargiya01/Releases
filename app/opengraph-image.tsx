import { ImageResponse } from "next/og"

export const runtime = "edge"
export const alt = "Releases — GitHub changelogs, beautifully readable"
export const size = {
  width: 1200,
  height: 630,
}
export const contentType = "image/png"

// Git-pull-request path (Phosphor regular weight) — same as app/icon.svg
const GIT_PULL_REQUEST_PATH =
  "M104,64A32,32,0,1,0,64,95v66a32,32,0,1,0,16,0V95A32.06,32.06,0,0,0,104,64ZM56,64A16,16,0,1,1,72,80,16,16,0,0,1,56,64ZM88,192a16,16,0,1,1-16-16A16,16,0,0,1,88,192Zm120-31V110.63a23.85,23.85,0,0,0-7-17L163.31,56H192a8,8,0,0,0,0-16H144a8,8,0,0,0-8,8V96a8,8,0,0,0,16,0V67.31L189.66,105a8,8,0,0,1,2.34,5.66V161a32,32,0,1,0,16,0Zm-8,47a16,16,0,1,1,16-16A16,16,0,0,1,200,208Z"

async function loadJakartaBold(): Promise<ArrayBuffer | null> {
  try {
    // Fetch the CSS that points to the actual woff2 for weight 700
    const css = await fetch(
      "https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@700&display=swap",
      { headers: { "User-Agent": "Mozilla/5.0" } },
    ).then((r) => r.text())
    const urlMatch = /src:\s*url\(([^)]+)\)/.exec(css)
    if (!urlMatch) return null
    const fontUrl = urlMatch[1]
    const data = await fetch(fontUrl).then((r) => r.arrayBuffer())
    return data
  } catch {
    return null
  }
}

export default async function Image() {
  const jakartaData = await loadJakartaBold()

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#c9dfd8",
        }}
      >
        {/* Centered lockup — icon + wordmark */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 22,
          }}
        >
          <div
            style={{
              width: 78,
              height: 78,
              borderRadius: 16,
              backgroundColor: "#466a9c",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 4px 16px rgba(36,54,77,0.18)",
            }}
          >
            <svg
              width={52}
              height={52}
              viewBox="0 0 256 256"
              fill="white"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path d={GIT_PULL_REQUEST_PATH} />
            </svg>
          </div>
          <div
            style={{
              fontSize: 62,
              fontWeight: 700,
              letterSpacing: -1.4,
              color: "#1e3347",
              fontFamily: jakartaData
                ? '"Plus Jakarta Sans", sans-serif'
                : "Inter, ui-sans-serif, system-ui, sans-serif",
            }}
          >
            Releases
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      ...(jakartaData
        ? {
            fonts: [
              {
                name: "Plus Jakarta Sans",
                data: jakartaData,
                weight: 700 as const,
                style: "normal" as const,
              },
            ],
          }
        : {}),
    },
  )
}
