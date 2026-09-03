"use client"

import { useEffect, useState } from "react"
import Image from "next/image"

import { formatRepoName, repoCompareKey } from "@/lib/github-url"
import { recallRepo, recallStaleRepo } from "@/lib/client-repo-cache"
import { formatRelativeTime } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { ReleasesPage, SavedRepo } from "@/lib/types"

interface UpdateItem {
  key: string
  saved: SavedRepo
  publishedAt: string | null
  isNew: boolean
}

const FETCH_TTL_MS = 5 * 60 * 1000
const MAX_VISIBLE = 3
const latestCache = new Map<string, { data: ReleasesPage; storedAt: number }>()

export function RecentUpdates({
  repos,
  lastVisit,
  activeKey,
  onOpen,
  className,
}: {
  repos: SavedRepo[]
  lastVisit: number | null
  activeKey: string | null
  onOpen: (saved: SavedRepo) => void
  className?: string
}) {
  const [items, setItems] = useState<UpdateItem[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (repos.length === 0) {
      // Deferred so the effect body stays render-clean (repo convention).
      queueMicrotask(() => setItems([]))
      return
    }
    let cancelled = false
    const controller = new AbortController()

    function toItem(saved: SavedRepo, page: ReleasesPage): UpdateItem | null {
      const latest = page.releases[0]
      if (!latest) return null
      const publishedAt = latest.publishedAt ?? latest.createdAt
      const publishedMs = publishedAt
        ? new Date(publishedAt).getTime()
        : Number.NaN
      return {
        key: repoCompareKey(saved),
        saved,
        publishedAt,
        isNew:
          lastVisit !== null &&
          Number.isFinite(publishedMs) &&
          publishedMs > lastVisit,
      }
    }

    function sortItems(items: UpdateItem[]): UpdateItem[] {
      return [...items].sort((a, b) => {
        const ta = a.publishedAt ? new Date(a.publishedAt).getTime() : 0
        const tb = b.publishedAt ? new Date(b.publishedAt).getTime() : 0
        return tb - ta
      })
    }

    async function run() {
      setLoading(true)
      try {
        const settled = await Promise.allSettled(
          repos.map(async (saved) => {
            const key = repoCompareKey(saved)
            const cached = latestCache.get(key)
            if (cached && Date.now() - cached.storedAt < FETCH_TTL_MS) {
              return { saved, page: cached.data, revalidate: false }
            }
            // Boot prefetch may have already warmed the full first page —
            // reuse its latest release instead of fetching again.
            const warmed = recallRepo(key)
            if (warmed && warmed.releases.length > 0) {
              return { saved, page: warmed, revalidate: false }
            }
            // Persisted disk entry: paint instantly, refresh below.
            const stale = recallStaleRepo(key)
            if (stale && stale.releases.length > 0) {
              return { saved, page: stale, revalidate: true }
            }
            const response = await fetch(
              `/api/releases?repo=${encodeURIComponent(formatRepoName(saved))}&per_page=1`,
              { signal: controller.signal },
            )
            if (!response.ok) throw new Error(`Failed: ${key}`)
            const page = (await response.json()) as ReleasesPage
            latestCache.set(key, { data: page, storedAt: Date.now() })
            return { saved, page, revalidate: false }
          }),
        )
        if (cancelled) return
        const next: UpdateItem[] = []
        const refresh: SavedRepo[] = []
        for (const result of settled) {
          if (result.status !== "fulfilled") continue
          const { saved, page, revalidate } = result.value
          const item = toItem(saved, page)
          if (!item) continue
          next.push(item)
          if (revalidate) refresh.push(saved)
        }
        setItems(sortItems(next))
        // Silently refresh stale-painted rows so new-release dots stay
        // accurate; failures keep the stale row in place.
        if (refresh.length > 0) {
          void Promise.allSettled(
            refresh.map(async (saved) => {
              try {
                const response = await fetch(
                  `/api/releases?repo=${encodeURIComponent(formatRepoName(saved))}&per_page=1`,
                  { signal: controller.signal },
                )
                if (!response.ok || cancelled) return
                const page = (await response.json()) as ReleasesPage
                latestCache.set(repoCompareKey(saved), {
                  data: page,
                  storedAt: Date.now(),
                })
                const item = toItem(saved, page)
                if (!item || cancelled) return
                setItems((prev) =>
                  sortItems(prev.map((row) => (row.key === item.key ? item : row))),
                )
              } catch {
                // Stale row stays; next mount retries.
              }
            }),
          )
        }
      } catch {
        if (!cancelled) setItems([])
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void run()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [repos, lastVisit])

  if (repos.length === 0) return null

  const newCount = items.filter((item) => item.isNew).length
  const visible = items.slice(0, MAX_VISIBLE)
  const hiddenCount = items.length - visible.length

  return (
    <section
      aria-label="Feed"
      className={cn(
        "mt-3 shrink-0 rounded-2xl border border-border bg-primary/15 p-1",
        className,
      )}
    >
      <div className="rounded-xl border border-border bg-background px-2 py-2">
      {newCount > 0 ? (
        <div className="flex justify-end px-1.5 pb-1">
          <span className="shrink-0 rounded-full bg-primary px-1.5 py-px text-[10px] font-bold text-primary-foreground">
            {newCount} new
          </span>
        </div>
      ) : null}

      <div className="mt-1.5 flex flex-col overflow-hidden">
        {loading && items.length === 0
          ? [0, 1, 2].map((index) => (
              <div
                key={index}
                className="flex h-8 items-center gap-1.5 px-1.5"
                aria-hidden
              >
                <div className="size-4 shrink-0 animate-pulse rounded-full bg-muted" />
                <div className="h-2.5 flex-1 animate-pulse rounded bg-muted" />
              </div>
            ))
          : null}

        {!loading && items.length === 0 ? (
          <p className="py-1 text-[11px] text-muted-foreground">
            No releases yet.
          </p>
        ) : null}

        {visible.map((item) => {
          const name = formatRepoName(item.saved)
          const isActive = activeKey === item.key
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onOpen(item.saved)}
              title={name}
              className={cn(
                "flex h-8 min-w-0 items-center gap-1.5 rounded-lg px-1.5 text-left transition-colors",
                isActive ? "bg-primary/10" : "hover:bg-accent",
              )}
            >
              <Image
                src={`https://github.com/${item.saved.owner}.png`}
                alt=""
                width={16}
                height={16}
                className="size-4 shrink-0 rounded-full"
                unoptimized
              />
              <span className="min-w-0 flex-1 truncate text-sm leading-5 font-medium">
                {item.saved.repo}
              </span>
              <span className="w-[82px] shrink-0 truncate text-right text-[10px] text-muted-foreground tabular-nums">
                {item.publishedAt
                  ? formatRelativeTime(item.publishedAt)
                  : ""}
              </span>
              <span
                aria-hidden={!item.isNew}
                aria-label={item.isNew ? "New since last visit" : undefined}
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  item.isNew ? "bg-primary" : "bg-transparent",
                )}
              />
            </button>
          )
        })}
      </div>

      {hiddenCount > 0 ? (
        <p className="mt-1 truncate px-1.5 text-[10px] text-muted-foreground">
          +{hiddenCount} more bookmark{hiddenCount === 1 ? "" : "s"}
        </p>
      ) : null}
      </div>
    </section>
  )
}
