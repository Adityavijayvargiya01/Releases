"use client"

import { useEffect, useState } from "react"
import Image from "next/image"
import { X } from "@phosphor-icons/react"

import { formatRepoName, repoCompareKey } from "@/lib/github-url"
import { recallRepo, recallStaleRepo } from "@/lib/client-repo-cache"
import { formatRelativeTime } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { ReleasesPage, SavedRepo } from "@/lib/types"

type LatestMeta = {
  publishedAt: string | null
  isNew: boolean
}

const FETCH_TTL_MS = 5 * 60 * 1000
const latestCache = new Map<string, { data: ReleasesPage; storedAt: number }>()

export function SavedRepos({
  repos,
  hydrated,
  activeKey,
  lastVisit = null,
  onOpen,
  onRemove,
  onReorder,
  variant = "strip",
}: {
  repos: SavedRepo[]
  hydrated: boolean
  activeKey: string | null
  lastVisit?: number | null
  onOpen: (saved: SavedRepo) => void
  onRemove: (saved: SavedRepo) => void
  onReorder?: (fromIndex: number, toIndex: number) => void
  variant?: "sidebar" | "strip"
}) {
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null)
  const [overIndex, setOverIndex] = useState<number | null>(null)
  const [dropPosition, setDropPosition] = useState<"before" | "after" | null>(null)
  const [latestByKey, setLatestByKey] = useState<Record<string, LatestMeta>>({})

  useEffect(() => {
    if (!hydrated || repos.length === 0 || variant !== "sidebar") {
      queueMicrotask(() => setLatestByKey({}))
      return
    }
    let cancelled = false
    const controller = new AbortController()

    function toMeta(page: ReleasesPage): LatestMeta | null {
      const latest = page.releases[0]
      if (!latest) return null
      const publishedAt = latest.publishedAt ?? latest.createdAt
      const publishedMs = publishedAt
        ? new Date(publishedAt).getTime()
        : Number.NaN
      return {
        publishedAt,
        isNew:
          lastVisit !== null &&
          Number.isFinite(publishedMs) &&
          publishedMs > lastVisit,
      }
    }

    async function run() {
      try {
        const settled = await Promise.allSettled(
          repos.map(async (saved) => {
            const key = repoCompareKey(saved)
            const cached = latestCache.get(key)
            if (cached && Date.now() - cached.storedAt < FETCH_TTL_MS) {
              return { key, page: cached.data, revalidate: false }
            }
            const warmed = recallRepo(key)
            if (warmed && warmed.releases.length > 0) {
              return { key, page: warmed, revalidate: false }
            }
            const stale = recallStaleRepo(key)
            if (stale && stale.releases.length > 0) {
              return { key, page: stale, revalidate: true }
            }
            const response = await fetch(
              `/api/releases?repo=${encodeURIComponent(formatRepoName(saved))}&per_page=1`,
              { signal: controller.signal },
            )
            if (!response.ok) throw new Error(`Failed: ${key}`)
            const page = (await response.json()) as ReleasesPage
            latestCache.set(key, { data: page, storedAt: Date.now() })
            return { key, page, revalidate: false }
          }),
        )
        if (cancelled) return
        const next: Record<string, LatestMeta> = {}
        const refresh: SavedRepo[] = []
        for (const [index, result] of settled.entries()) {
          if (result.status !== "fulfilled") continue
          const { key, page, revalidate } = result.value
          const meta = toMeta(page)
          if (!meta) continue
          next[key] = meta
          if (revalidate) refresh.push(repos[index])
        }
        setLatestByKey(next)
        if (refresh.length > 0) {
          void Promise.allSettled(
            refresh.map(async (saved) => {
              try {
                const key = repoCompareKey(saved)
                const response = await fetch(
                  `/api/releases?repo=${encodeURIComponent(formatRepoName(saved))}&per_page=1`,
                  { signal: controller.signal },
                )
                if (!response.ok || cancelled) return
                const page = (await response.json()) as ReleasesPage
                latestCache.set(key, { data: page, storedAt: Date.now() })
                const meta = toMeta(page)
                if (!meta || cancelled) return
                setLatestByKey((prev) => ({ ...prev, [key]: meta }))
              } catch {
                // Keep stale meta; next mount retries.
              }
            }),
          )
        }
      } catch {
        if (!cancelled) setLatestByKey({})
      }
    }

    void run()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [repos, lastVisit, hydrated, variant])

  if (!hydrated || repos.length === 0) return null

  function handleDragStart(index: number, event: React.DragEvent) {
    setDraggedIndex(index)
    setOverIndex(null)
    setDropPosition(null)
    event.dataTransfer.effectAllowed = "move"
    event.dataTransfer.setData("text/plain", String(index))
  }

  function handleDragOver(index: number, event: React.DragEvent) {
    event.preventDefault()
    event.dataTransfer.dropEffect = "move"
    const bounds = event.currentTarget.getBoundingClientRect()
    const position =
      event.clientY < bounds.top + bounds.height / 2 ? "before" : "after"
    if (overIndex !== index) setOverIndex(index)
    if (dropPosition !== position) setDropPosition(position)
  }

  function handleDrop(targetIndex: number, event: React.DragEvent) {
    event.preventDefault()
    const raw = event.dataTransfer.getData("text/plain")
    const from =
      draggedIndex !== null ? draggedIndex : raw !== "" ? Number(raw) : null
    if (from !== null && !Number.isNaN(from) && from !== targetIndex) {
      const requestedIndex = targetIndex + (dropPosition === "after" ? 1 : 0)
      const insertionIndex = requestedIndex - (from < targetIndex ? 1 : 0)
      const run = () => onReorder?.(from, insertionIndex)
      const doc = document as unknown as {
        startViewTransition?: (cb: () => void) => void
      }
      if (typeof doc.startViewTransition === "function") {
        doc.startViewTransition(run)
      } else {
        run()
      }
    }
    setDraggedIndex(null)
    setOverIndex(null)
    setDropPosition(null)
  }

  function clearDrag() {
    setDraggedIndex(null)
    setOverIndex(null)
    setDropPosition(null)
  }

  if (variant === "sidebar") {
    return (
      <nav
        aria-label="Bookmarks"
        className="flex shrink-0 flex-col gap-1 rounded-2xl border border-border bg-card p-2.5"
        onDragEnd={clearDrag}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) clearDrag()
        }}
      >
        {repos.map((saved, index) => {
          const name = `${saved.owner}/${saved.repo}`
          const key = name.toLowerCase()
          const isActive = activeKey === key
          const isDragged = draggedIndex === index
          const isOver =
            overIndex === index && draggedIndex !== null && draggedIndex !== index
          const meta = latestByKey[key]
          return (
            <div
              key={key}
              draggable
              onDragStart={(e) => handleDragStart(index, e)}
              onDragEnd={clearDrag}
              onDragEnter={(e) => handleDragOver(index, e)}
              onDragOver={(e) => handleDragOver(index, e)}
              onDrop={(e) => handleDrop(index, e)}
              style={
                {
                  viewTransitionName: `bookmark-${key.replace(/[^a-z0-9]+/g, "-")}`,
                } as unknown as React.CSSProperties
              }
              className={cn(
                "group/row relative flex items-center rounded-xl transition-colors duration-150 cursor-grab active:cursor-grabbing",
                isDragged && "opacity-40",
                isActive
                  ? "bg-primary text-primary-foreground"
                  : "hover:bg-accent",
              )}
            >
              {isOver && dropPosition === "before" ? (
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-x-3 -top-[3px] z-10 h-0.5 rounded-full bg-primary"
                />
              ) : null}
              {isOver && dropPosition === "after" ? (
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-x-3 -bottom-[3px] z-10 h-0.5 rounded-full bg-primary"
                />
              ) : null}
              <button
                type="button"
                onClick={() => onOpen(saved)}
                aria-current={isActive ? "page" : undefined}
                className="flex min-w-0 flex-1 items-center gap-2 rounded-xl py-2 pr-1 pl-2.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              >
                <Image
                  src={`https://github.com/${saved.owner}.png`}
                  alt=""
                  width={20}
                  height={20}
                  className="size-5 shrink-0 rounded-full"
                  unoptimized
                />
                <span className="min-w-0 flex-1 truncate font-jakarta text-sm font-medium">
                  {name}
                </span>
                <span
                  aria-hidden={!meta?.isNew}
                  aria-label={meta?.isNew ? "New since last visit" : undefined}
                  className={cn(
                    "size-1.5 shrink-0 rounded-full",
                    meta?.isNew
                      ? isActive
                        ? "bg-primary-foreground"
                        : "bg-primary"
                      : "bg-transparent",
                  )}
                />
              </button>
              {/* Time and remove share one trailing slot to keep names readable. */}
              <span className="group/trail relative mr-1 grid h-7 min-w-7 shrink-0 justify-items-end">
                {meta?.publishedAt ? (
                  <span
                    className={cn(
                      "col-start-1 row-start-1 flex h-7 items-center px-0.5 text-[11px] leading-none tabular-nums whitespace-nowrap transition-opacity duration-150 group-hover/row:pointer-events-none group-hover/row:opacity-0 group-focus-within/trail:pointer-events-none group-focus-within/trail:opacity-0",
                      isActive
                        ? "text-primary-foreground/70"
                        : "text-muted-foreground",
                    )}
                  >
                    {formatRelativeTime(meta.publishedAt)}
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={() => onRemove(saved)}
                  aria-label={`Remove ${name} from bookmarks`}
                  className={cn(
                    "col-start-1 row-start-1 inline-flex size-7 items-center justify-center rounded-lg opacity-0 transition-opacity duration-150 group-hover/row:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                    isActive
                      ? "hover:bg-primary-foreground/15"
                      : "hover:bg-foreground/10",
                  )}
                >
                  <X weight="bold" className="size-3.5" aria-hidden />
                </button>
              </span>
            </div>
          )
        })}
      </nav>
    )
  }

  // Strip — compact single line, horizontally scrollable on small screens.
  return (
    <div
      aria-label="Bookmarks"
      className="flex snap-x snap-mandatory items-center gap-2 overflow-x-auto overscroll-x-contain pb-2 lg:hidden"
      onDragEnd={clearDrag}
    >
      {repos.map((saved, index) => {
        const name = `${saved.owner}/${saved.repo}`
        const isActive = activeKey === name.toLowerCase()
        const isDragged = draggedIndex === index
        const isOver =
          overIndex === index && draggedIndex !== null && draggedIndex !== index
        return (
          <div
            key={name.toLowerCase()}
            draggable
            onDragStart={(e) => handleDragStart(index, e)}
            onDragEnter={(e) => handleDragOver(index, e)}
            onDragOver={(e) => handleDragOver(index, e)}
            onDrop={(e) => handleDrop(index, e)}
            style={
              {
                viewTransitionName: `bookmark-strip-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
              } as unknown as React.CSSProperties
            }
            className={cn(
              "group/chip relative inline-flex h-8 shrink-0 snap-start items-center rounded-full border py-0 pr-1 pl-2.5 text-sm transition-all duration-200 cursor-grab active:cursor-grabbing",
              isDragged && "opacity-40",
              isActive
                ? "border-foreground/30 bg-card shadow-sm"
                : "border-border bg-card hover:border-foreground/25",
            )}
          >
            {isOver && dropPosition === "before" ? (
              <div
                aria-hidden
                className="pointer-events-none absolute top-1/2 -left-[5px] z-10 h-6 w-0.5 -translate-y-1/2 rounded-full bg-primary"
              />
            ) : null}
            {isOver && dropPosition === "after" ? (
              <div
                aria-hidden
                className="pointer-events-none absolute top-1/2 -right-[5px] z-10 h-6 w-0.5 -translate-y-1/2 rounded-full bg-primary"
              />
            ) : null}
            <button
              type="button"
              onClick={() => onOpen(saved)}
              aria-pressed={isActive}
              className="inline-flex h-full min-w-0 items-center gap-1.5 pr-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Image
                src={`https://github.com/${saved.owner}.png`}
                alt=""
                width={18}
                height={18}
                className="size-[18px] shrink-0 rounded-full"
                unoptimized
              />
              <span className="truncate font-jakarta text-xs leading-none">
                {name}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onRemove(saved)}
              aria-label={`Remove ${name} from bookmarks`}
              className="-mr-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              <X weight="bold" className="size-3.5" aria-hidden />
            </button>
          </div>
        )
      })}
    </div>
  )
}
