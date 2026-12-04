const relativeFormatter = new Intl.RelativeTimeFormat("en", { numeric: "auto" })

const DIVISIONS: { amount: number; unit: Intl.RelativeTimeFormatUnit }[] = [
  { amount: 60, unit: "second" },
  { amount: 60, unit: "minute" },
  { amount: 24, unit: "hour" },
  { amount: 7, unit: "day" },
  { amount: 4.34524, unit: "week" },
  { amount: 12, unit: "month" },
  { amount: Number.POSITIVE_INFINITY, unit: "year" },
]

export function formatRelativeTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  let duration = (date.getTime() - Date.now()) / 1000
  for (const division of DIVISIONS) {
    if (Math.abs(duration) < division.amount) {
      return relativeFormatter.format(
        Math.round(duration),
        division.unit,
      )
    }
    duration /= division.amount
  }
  return ""
}

/** Compact relative time for narrow rows ("2h", "3d") — avoids layout squeeze. */
export function formatCompactRelativeTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  const seconds = Math.round((date.getTime() - Date.now()) / 1000)
  const abs = Math.abs(seconds)
  const past = seconds <= 0
  const sign = past ? "" : "+"
  if (abs < 60) return past ? "now" : "soon"
  if (abs < 3600) return `${sign}${Math.round(abs / 60)}m`
  if (abs < 86400) return `${sign}${Math.round(abs / 3600)}h`
  if (abs < 86400 * 30) return `${sign}${Math.round(abs / 86400)}d`
  if (abs < 86400 * 365) return `${sign}${Math.round(abs / (86400 * 30))}mo`
  return `${sign}${Math.round(abs / (86400 * 365))}y`
}

const dateFormatter = new Intl.DateTimeFormat("en", {
  year: "numeric",
  month: "short",
  day: "numeric",
})

const compactNumberFormatter = new Intl.NumberFormat("en", {
  notation: "compact",
})

export function formatDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  return dateFormatter.format(date)
}

export function formatCompactNumber(value: number): string {
  return compactNumberFormatter.format(value)
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ["KB", "MB", "GB"]
  let value = bytes
  let unitIndex = -1
  do {
    value /= 1024
    unitIndex += 1
  } while (value >= 1024 && unitIndex < units.length - 1)
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unitIndex]}`
}
