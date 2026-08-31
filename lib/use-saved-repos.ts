"use client"

import { useCallback, useSyncExternalStore } from "react"
import { repoCompareKey } from "@/lib/github-url"
import type { SavedRepo } from "@/lib/types"

const STORAGE_KEY = "github-releases:saved-repos"
const MAX_SAVED = 24

const listeners = new Set<() => void>()
const EMPTY: SavedRepo[] = []
let items: SavedRepo[] = EMPTY
let initialized = false

function isSavedRepo(item: unknown): item is SavedRepo {
  if (typeof item !== "object" || item === null) return false
  const value = item as SavedRepo
  return (
    typeof value.owner === "string" &&
    typeof value.repo === "string" &&
    typeof value.savedAt === "number"
  )
}

function readStored(): SavedRepo[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isSavedRepo)
  } catch {
    return []
  }
}

function ensureInit() {
  if (initialized || typeof window === "undefined") return
  initialized = true
  items = readStored()
}

function emit() {
  listeners.forEach((listener) => listener())
}

function persist() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
  } catch {
    // Storage can be unavailable (private mode, quota); saving is best-effort.
  }
}

function write(next: SavedRepo[]) {
  items = next
  persist()
  emit()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getSnapshot(): SavedRepo[] {
  ensureInit()
  return items
}

function getServerSnapshot(): SavedRepo[] {
  return EMPTY
}

export function useSavedRepos() {
  const repos = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)

  const save = useCallback((owner: string, repo: string) => {
    ensureInit()
    const key = repoCompareKey({ owner, repo })
    if (items.some((item) => repoCompareKey(item) === key)) return
    write([{ owner, repo, savedAt: Date.now() }, ...items].slice(0, MAX_SAVED))
  }, [])

  const remove = useCallback((owner: string, repo: string) => {
    ensureInit()
    const key = repoCompareKey({ owner, repo })
    const next = items.filter((item) => repoCompareKey(item) !== key)
    if (next === items) return
    write(next)
  }, [])

  const has = useCallback(
    (owner: string, repo: string) =>
      repos.some(
        (item) => repoCompareKey(item) === repoCompareKey({ owner, repo }),
      ),
    [repos],
  )

  const get = useCallback(
    (owner: string, repo: string) =>
      repos.find(
        (item) => repoCompareKey(item) === repoCompareKey({ owner, repo }),
      ),
    [repos],
  )

  const reorder = useCallback((fromIndex: number, toIndex: number) => {
    ensureInit()
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= items.length ||
      toIndex >= items.length
    )
      return
    const next = [...items]
    const [moved] = next.splice(fromIndex, 1)
    next.splice(toIndex, 0, moved)
    write(next)
  }, [])

  const patch = useCallback(
    (owner: string, repo: string, update: Partial<SavedRepo>) => {
      ensureInit()
      const key = repoCompareKey({ owner, repo })
      const index = items.findIndex((item) => repoCompareKey(item) === key)
      if (index === -1) return
      const next = items.slice()
      next[index] = { ...items[index], ...update }
      write(next)
    },
    [],
  )

  const markSeen = useCallback((owner: string, repo: string, releaseId: number) => {
    ensureInit()
    const key = repoCompareKey({ owner, repo })
    const index = items.findIndex((item) => repoCompareKey(item) === key)
    if (index === -1) return
    const current = items[index]
    if (
      current.lastSeenReleaseId === releaseId &&
      current.lastNotifiedReleaseId === releaseId &&
      (current.unreadCount ?? 0) === 0
    ) {
      return
    }
    const next = items.slice()
    next[index] = {
      ...current,
      lastSeenReleaseId: releaseId,
      lastNotifiedReleaseId: releaseId,
      latestReleaseId: current.latestReleaseId ?? releaseId,
      unreadCount: 0,
    }
    write(next)
  }, [])

  const unreadTotal = repos.reduce(
    (sum, item) => sum + Math.max(0, item.unreadCount ?? 0),
    0,
  )

  return {
    repos,
    save,
    remove,
    has,
    get,
    reorder,
    patch,
    markSeen,
    unreadTotal,
  }
}
