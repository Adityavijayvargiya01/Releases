"use client"

import type { ReleasesPage } from "@/lib/types"

export const CLIENT_REPO_TTL_MS = 5 * 60 * 1000

const MAX_ENTRIES = 12

// ── localStorage persistence ─────────────────────────────────────────────
// Memory alone goes cold on every reload. Persisted pages (merged first
// pages, including any "load more" results) let repeat visits paint
// instantly; freshness is handled stale-while-revalidate style by callers.
// Everything here is best-effort: quota errors and corrupt payloads are
// swallowed so caching can never break the app.
const DISK_KEY = "github-releases:repo-cache"
const DISK_MAX_ENTRIES = 6
const DISK_MAX_AGE_MS = 24 * 60 * 60 * 1000
const DISK_MAX_BYTES = 500_000

interface Entry {
  data: ReleasesPage
  storedAt: number
}

// Session-scoped cache: flipping between bookmarked repos never re-hits the
// API, and re-clicking the already-open repo is free. The server keeps its
// own quota-aware cache; this just removes the round-trip entirely.
const memoryCache = new Map<string, Entry>()
let diskCache: Map<string, Entry> | null = null

function isEntry(value: unknown): value is Entry {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as Entry).storedAt === "number" &&
    typeof (value as Entry).data === "object" &&
    (value as Entry).data !== null
  )
}

function readDisk(): Map<string, Entry> {
  if (diskCache) return diskCache
  diskCache = new Map()
  try {
    if (typeof window === "undefined") return diskCache
    const raw = window.localStorage.getItem(DISK_KEY)
    if (!raw) return diskCache
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== "object" || parsed === null) return diskCache
    const now = Date.now()
    for (const [key, entry] of Object.entries(
      parsed as Record<string, unknown>,
    )) {
      if (isEntry(entry) && now - entry.storedAt < DISK_MAX_AGE_MS) {
        diskCache.set(key, entry)
      }
    }
  } catch {
    diskCache = new Map()
  }
  return diskCache
}

function writeDisk() {
  if (!diskCache) return
  try {
    if (typeof window === "undefined") return
    window.localStorage.setItem(
      DISK_KEY,
      JSON.stringify(Object.fromEntries(diskCache)),
    )
  } catch {
    // Quota exceeded: drop the oldest entry and retry once.
    try {
      const oldest = [...diskCache.entries()].sort(
        (a, b) => a[1].storedAt - b[1].storedAt,
      )[0]
      if (!oldest) return
      diskCache.delete(oldest[0])
      window.localStorage.setItem(
        DISK_KEY,
        JSON.stringify(Object.fromEntries(diskCache)),
      )
    } catch {
      // Persistence is best-effort; memory cache still works.
    }
  }
}

function persistDisk(key: string, data: ReleasesPage) {
  try {
    // Release bodies are markdown and unbounded — don't let one huge repo
    // crowd out everything else on disk.
    if (JSON.stringify(data).length > DISK_MAX_BYTES) return
  } catch {
    return
  }
  const store = readDisk()
  store.set(key, { data, storedAt: Date.now() })
  while (store.size > DISK_MAX_ENTRIES) {
    const oldest = [...store.entries()].sort(
      (a, b) => a[1].storedAt - b[1].storedAt,
    )[0]
    if (!oldest) break
    store.delete(oldest[0])
  }
  writeDisk()
}

/** Disk entries fresher than this make a prefetch redundant. */
export const DISK_FRESH_MS = 15 * 60 * 1000

/** Age of the persisted entry, or null when absent. */
export function diskAgeMs(key: string): number | null {
  const entry = readDisk().get(key)
  return entry ? Date.now() - entry.storedAt : null
}

/** Fresh memory entry (within TTL), or null. */
export function recallRepo(key: string): ReleasesPage | null {
  const cached = memoryCache.get(key)
  if (!cached) return null
  if (Date.now() - cached.storedAt >= CLIENT_REPO_TTL_MS) {
    memoryCache.delete(key)
    return null
  }
  return cached.data
}

/**
 * Fresh memory entry, else expired memory or persisted disk entry (up to
 * 24h old). For stale-while-revalidate: paint instantly, refresh silently.
 */
export function recallStaleRepo(key: string): ReleasesPage | null {
  const fresh = recallRepo(key)
  if (fresh) return fresh
  const expired = memoryCache.get(key)
  if (expired) return expired.data
  return readDisk().get(key)?.data ?? null
}

export function rememberRepo(key: string, data: ReleasesPage) {
  memoryCache.set(key, { data, storedAt: Date.now() })
  if (memoryCache.size > MAX_ENTRIES) {
    const oldest = [...memoryCache.entries()].sort(
      (a, b) => a[1].storedAt - b[1].storedAt,
    )[0]
    if (oldest) memoryCache.delete(oldest[0])
  }
  persistDisk(key, data)
}
