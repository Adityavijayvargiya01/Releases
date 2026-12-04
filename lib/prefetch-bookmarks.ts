"use client"

import { formatRepoName, repoCompareKey } from "@/lib/github-url"
import {
  CLIENT_REPO_TTL_MS,
  diskAgeMs,
  fetchRepoPage,
  recallRepo,
} from "@/lib/client-repo-cache"
import type { SavedRepo } from "@/lib/types"

// Bookmarks are stored most-recent-first, so the slice naturally covers the
// repos the user touches most. Bounded concurrency keeps prefetching from
// contending with critical initial assets or an active ?repo= navigation.
const PREFETCH_LIMIT = 24
const PREFETCH_PER_PAGE = 20
const PREFETCH_CONCURRENCY = 3

const attempted = new Set<string>()

function scheduleWhenIdle(fn: () => void) {
  if (typeof window === "undefined") return
  window.requestIdleCallback(fn, { timeout: 400 })
}

/**
 * Warm the session cache for bookmarked repos in the background with bounded
 * concurrency. Uses the shared deduplicated fetcher so SavedRepos and
 * ReleasesView automatically join in-flight requests instead of duplicating them.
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
    if (age !== null && age < CLIENT_REPO_TTL_MS) return false
    return true
  })
  if (targets.length === 0) return

  scheduleWhenIdle(() => {
    let cursor = 0
    const workerCount = Math.min(PREFETCH_CONCURRENCY, targets.length)
    const workers = Array.from({ length: workerCount }, async () => {
      while (cursor < targets.length) {
        const saved = targets[cursor++]
        const key = repoCompareKey(saved)
        if (recallRepo(key)) continue
        await fetchRepoPage(formatRepoName(saved), key, PREFETCH_PER_PAGE)
      }
    })
    void Promise.allSettled(workers)
  })
}
