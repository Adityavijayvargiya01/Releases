import { ImageResponse } from "next/og"

export const size = {
  width: 180,
  height: 180,
}
export const contentType = "image/png"

// Git-pull-request path (Phosphor regular weight) — same as app/icon.svg
const GIT_PULL_REQUEST_PATH =
  "M104,64A32,32,0,1,0,64,95v66a32,32,0,1,0,16,0V95A32.06,32.06,0,0,0,104,64ZM56,64A16,16,0,1,1,72,80,16,16,0,0,1,56,64ZM88,192a16,16,0,1,1-16-16A16,16,0,0,1,88,192Zm120-31V110.63a23.85,23.85,0,0,0-7-17L163.31,56H192a8,8,0,0,0,0-16H144a8,8,0,0,0-8,8V96a8,8,0,0,0,16,0V67.31L189.66,105a8,8,0,0,1,2.34,5.66V161a32,32,0,1,0,16,0Zm-8,47a16,16,0,1,1,16-16A16,16,0,0,1,200,208Z"

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          // Full-bleed square. iOS applies its own home-screen mask,
          // so rounding here would leave transparent corners.
          backgroundColor: "#466a9c",
        }}
      >
        <svg
          width={120}
          height={120}
          viewBox="0 0 256 256"
          fill="white"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path d={GIT_PULL_REQUEST_PATH} />
        </svg>
      </div>
    ),
    {
      ...size,
    },
  )
}
