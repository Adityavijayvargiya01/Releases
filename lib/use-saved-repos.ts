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

function readStored(): SavedRepo[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.flatMap((item) => {
      if (
        typeof item === "object" &&
        item !== null &&
        typeof (item as SavedRepo).owner === "string" &&
        typeof (item as SavedRepo).repo === "string" &&
        typeof (item as SavedRepo).savedAt === "number"
      ) {
        return [item as SavedRepo]
      }
      return []
    })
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
    items = [{ owner, repo, savedAt: Date.now() }, ...items].slice(0, MAX_SAVED)
    persist()
    emit()
  }, [])

  const remove = useCallback((owner: string, repo: string) => {
    ensureInit()
    const key = repoCompareKey({ owner, repo })
    const next = items.filter((item) => repoCompareKey(item) !== key)
    if (next === items) return
    items = next
    persist()
    emit()
  }, [])

  const has = useCallback(
    (owner: string, repo: string) =>
      repos.some(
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
    items = next
    persist()
    emit()
  }, [])

  return { repos, save, remove, has, reorder }
}
