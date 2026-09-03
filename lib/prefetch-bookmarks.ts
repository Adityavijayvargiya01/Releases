"use client"

import { formatRepoName, repoCompareKey } from "@/lib/github-url"
import {
  DISK_FRESH_MS,
  diskAgeMs,
  recallRepo,
  rememberRepo,
} from "@/lib/client-repo-cache"
import type { ReleasesPage, SavedRepo } from "@/lib/types"

// Bookmarks are stored most-recent-first, so the slice naturally covers the
// repos the user touches most. The cap bounds quota use: each repo costs two
// upstream calls (repo + releases), and failures are silently ignored — a
// missed prefetch just means a normal fetch on open.
const PREFETCH_LIMIT = 10
const PREFETCH_PER_PAGE = 20

const attempted = new Set<string>()

/**
 * Warm the session cache for bookmarked repos in parallel. Fire-and-forget:
 * call it during the boot splash so data is usually ready before the user
 * opens anything. Never throws.
 */
export function prefetchBookmarkedRepos(repos: SavedRepo[]) {
  const targets = repos.slice(0, PREFETCH_LIMIT).filter((saved) => {
    const key = repoCompareKey(saved)
    if (attempted.has(key)) return false
    attempted.add(key)
    // Already warm (opened this session) — no need to refetch.
    if (recallRepo(key)) return false
    // Persisted minutes ago — the open path serves it instantly and
    // revalidates on its own; skip the full-page prefetch.
    const age = diskAgeMs(key)
    if (age !== null && age < DISK_FRESH_MS) return false
    return true
  })
  if (targets.length === 0) return

  void Promise.allSettled(
    targets.map(async (saved) => {
      try {
        const response = await fetch(
          `/api/releases?repo=${encodeURIComponent(formatRepoName(saved))}&per_page=${PREFETCH_PER_PAGE}`,
        )
        if (!response.ok) return
        const page = (await response.json()) as ReleasesPage
        rememberRepo(repoCompareKey(saved), page)
      } catch {
        // Opportunistic — opening the repo later fetches normally.
      }
    }),
  )
}
