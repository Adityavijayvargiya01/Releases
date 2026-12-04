"use client"

import type { ApiErrorPayload, ReleasesPage } from "@/lib/types"

export const CLIENT_REPO_TTL_MS = 5 * 60 * 1000

const MAX_ENTRIES = 12

// ── Per-repo localStorage persistence with a tiny metadata index ─────────
// Storing a single monolithic JSON blob forces parsing up to ~3 MB of
// markdown on startup just to check entry ages and re-serializing all
// entries on every save. Splitting into a tiny index (<300 B) plus per-repo
// item keys keeps startup checks O(1) and only parses/writes the repo being
// touched. Everything here is best-effort so storage errors never break UI.
const LEGACY_DISK_KEY = "github-releases:repo-cache"
const INDEX_KEY = "github-releases:repo-cache:v2:index"
const ITEM_PREFIX = "github-releases:repo-cache:v2:item:"
const DISK_MAX_ENTRIES = 6
const DISK_MAX_AGE_MS = 24 * 60 * 60 * 1000
const DISK_MAX_BYTES = 500_000

interface Entry {
  data: ReleasesPage
  storedAt: number
}

type CacheListener = (key: string, data: ReleasesPage) => void

// Session-scoped cache: flipping between bookmarked repos never re-hits the
// API, and re-clicking the already-open repo is free.
const memoryCache = new Map<string, Entry>()
const diskParsedCache = new Map<string, Entry>()
const inflightFull = new Map<
  string,
  Promise<{ page: ReleasesPage | null; error: ApiErrorPayload | null }>
>()
const cacheListeners = new Set<CacheListener>()

let diskIndex: Map<string, number> | null = null

function itemStorageKey(key: string): string {
  return `${ITEM_PREFIX}${key}`
}

function isEntry(value: unknown): value is Entry {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as Entry).storedAt === "number" &&
    typeof (value as Entry).data === "object" &&
    (value as Entry).data !== null
  )
}

function writeIndex(index: Map<string, number>) {
  try {
    if (typeof window === "undefined") return
    window.localStorage.setItem(
      INDEX_KEY,
      JSON.stringify(Object.fromEntries(index)),
    )
  } catch {
    // Best-effort persistence.
  }
}

function readIndex(): Map<string, number> {
  if (diskIndex) return diskIndex
  diskIndex = new Map()
  if (typeof window === "undefined") return diskIndex

  const now = Date.now()
  try {
    const raw = window.localStorage.getItem(INDEX_KEY)
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (typeof parsed === "object" && parsed !== null) {
        let pruned = false
        for (const [key, storedAt] of Object.entries(
          parsed as Record<string, unknown>,
        )) {
          if (typeof storedAt === "number" && now - storedAt < DISK_MAX_AGE_MS) {
            diskIndex.set(key, storedAt)
          } else {
            pruned = true
            try {
              window.localStorage.removeItem(itemStorageKey(key))
            } catch {
              // noop
            }
          }
        }
        if (pruned) writeIndex(diskIndex)
      }
    } else {
      // One-time cleanup of the legacy monolithic blob if present.
      const legacy = window.localStorage.getItem(LEGACY_DISK_KEY)
      if (legacy) {
        try {
          const parsed: unknown = JSON.parse(legacy)
          window.localStorage.removeItem(LEGACY_DISK_KEY)
          if (typeof parsed === "object" && parsed !== null) {
            const entries = Object.entries(parsed as Record<string, unknown>)
              .filter(
                (pair): pair is [string, Entry] =>
                  isEntry(pair[1]) && now - pair[1].storedAt < DISK_MAX_AGE_MS,
              )
              .sort((a, b) => b[1].storedAt - a[1].storedAt)
              .slice(0, DISK_MAX_ENTRIES)
            for (const [key, entry] of entries) {
              const serialized = JSON.stringify(entry)
              if (serialized.length <= DISK_MAX_BYTES) {
                window.localStorage.setItem(itemStorageKey(key), serialized)
                diskIndex.set(key, entry.storedAt)
                diskParsedCache.set(key, entry)
              }
            }
            if (diskIndex.size > 0) writeIndex(diskIndex)
          }
        } catch {
          try {
            window.localStorage.removeItem(LEGACY_DISK_KEY)
          } catch {
            // Corrupt legacy blob stays until the next successful write.
          }
        }
      }
    }
  } catch {
    diskIndex = new Map()
  }
  return diskIndex
}

function readDiskEntry(key: string): Entry | null {
  const index = readIndex()
  const storedAt = index.get(key)
  if (storedAt === undefined) return null
  if (Date.now() - storedAt >= DISK_MAX_AGE_MS) {
    index.delete(key)
    diskParsedCache.delete(key)
    try {
      window.localStorage.removeItem(itemStorageKey(key))
    } catch {
      // noop
    }
    writeIndex(index)
    return null
  }

  const cached = diskParsedCache.get(key)
  if (cached) return cached

  try {
    if (typeof window === "undefined") return null
    const raw = window.localStorage.getItem(itemStorageKey(key))
    if (!raw) {
      index.delete(key)
      writeIndex(index)
      return null
    }
    const parsed: unknown = JSON.parse(raw)
    if (!isEntry(parsed)) {
      index.delete(key)
      window.localStorage.removeItem(itemStorageKey(key))
      writeIndex(index)
      return null
    }
    diskParsedCache.set(key, parsed)
    return parsed
  } catch {
    return null
  }
}

function evictOldestDiskEntry(index: Map<string, number>, excludeKey?: string): boolean {
  let oldestKey: string | null = null
  let oldestTime = Number.POSITIVE_INFINITY
  for (const [k, ts] of index) {
    if (k === excludeKey) continue
    if (ts < oldestTime) {
      oldestTime = ts
      oldestKey = k
    }
  }
  if (!oldestKey) return false
  index.delete(oldestKey)
  diskParsedCache.delete(oldestKey)
  try {
    window.localStorage.removeItem(itemStorageKey(oldestKey))
  } catch {
    // noop
  }
  return true
}

function persistDisk(key: string, entry: Entry) {
  if (typeof window === "undefined") return
  let serialized: string
  try {
    // Release bodies are markdown and unbounded — don't let one huge repo
    // crowd out everything else on disk.
    serialized = JSON.stringify(entry)
    if (serialized.length > DISK_MAX_BYTES) return
  } catch {
    return
  }

  const index = readIndex()
  while (index.size >= DISK_MAX_ENTRIES && !index.has(key)) {
    if (!evictOldestDiskEntry(index, key)) break
  }

  try {
    window.localStorage.setItem(itemStorageKey(key), serialized)
    index.set(key, entry.storedAt)
    diskParsedCache.set(key, entry)
    writeIndex(index)
  } catch {
    // Quota exceeded: evict the oldest entry and retry once.
    try {
      if (!evictOldestDiskEntry(index, key)) return
      window.localStorage.setItem(itemStorageKey(key), serialized)
      index.set(key, entry.storedAt)
      diskParsedCache.set(key, entry)
      writeIndex(index)
    } catch {
      // Persistence is best-effort; memory cache still works.
    }
  }
}

/** Age of the persisted entry, or null when absent. Reads only the tiny index. */
export function diskAgeMs(key: string): number | null {
  const storedAt = readIndex().get(key)
  if (storedAt === undefined) return null
  const age = Date.now() - storedAt
  return age < DISK_MAX_AGE_MS ? age : null
}

/** Fresh memory entry (within TTL), or null. */
export function recallRepo(key: string): ReleasesPage | null {
  const cached = memoryCache.get(key)
  if (!cached) return null
  if (Date.now() - cached.storedAt >= CLIENT_REPO_TTL_MS) {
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
  return readDiskEntry(key)?.data ?? null
}

export function rememberRepo(key: string, data: ReleasesPage) {
  const entry: Entry = { data, storedAt: Date.now() }
  memoryCache.delete(key)
  memoryCache.set(key, entry)
  if (memoryCache.size > MAX_ENTRIES) {
    const oldest = memoryCache.keys().next().value
    if (oldest) memoryCache.delete(oldest)
  }
  persistDisk(key, entry)
  cacheListeners.forEach((listener) => listener(key, data))
}

/** Subscribe to fresh repo cache updates (from prefetches or repo opens). */
export function subscribeRepoCache(listener: CacheListener): () => void {
  cacheListeners.add(listener)
  return () => {
    cacheListeners.delete(listener)
  }
}

/**
 * Deduplicated page-1 `/api/releases` fetch shared across `ReleasesView`,
 * `prefetchBookmarkedRepos`, and `SavedRepos` so identical concurrent
 * requests never hit the network twice.
 */
export function fetchRepoPage(
  repoName: string,
  key: string,
  perPage = 20,
): Promise<{ page: ReleasesPage | null; error: ApiErrorPayload | null }> {
  const existing = inflightFull.get(key)
  if (existing) return existing

  const task = (async (): Promise<{
    page: ReleasesPage | null
    error: ApiErrorPayload | null
  }> => {
    try {
      const response = await fetch(
        `/api/releases?repo=${encodeURIComponent(repoName)}&per_page=${perPage}`,
      )
      const payload: unknown = await response.json()
      if (!response.ok) {
        return { page: null, error: payload as ApiErrorPayload }
      }
      const page = payload as ReleasesPage
      rememberRepo(key, page)
      return { page, error: null }
    } catch (cause) {
      return {
        page: null,
        error: {
          error:
            cause instanceof Error
              ? cause.message
              : "Something went wrong while fetching releases.",
          code: "network",
        },
      }
    } finally {
      inflightFull.delete(key)
    }
  })()

  inflightFull.set(key, task)
  return task
}
