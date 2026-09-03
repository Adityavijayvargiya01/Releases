"use client"

import { useSyncExternalStore } from "react"

const STORAGE_KEY = "github-releases:last-visit"

const emptySubscribe = () => () => {}

let cached: number | null = null
let initialized = false

function ensureInit(): void {
  if (initialized || typeof window === "undefined") return
  initialized = true
  let previous: number | null = null
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    const value = raw ? Number(raw) : Number.NaN
    previous = Number.isFinite(value) && value > 0 ? value : null
  } catch {
    previous = null
  }
  cached = previous
  // Record this visit for next time. Best-effort; ignore quota errors.
  try {
    window.localStorage.setItem(STORAGE_KEY, String(Date.now()))
  } catch {
    // noop
  }
}

function getSnapshot(): number | null {
  ensureInit()
  return cached
}

function getServerSnapshot(): number | null {
  return null
}

/**
 * Returns the previous visit timestamp (ms since epoch), or null on first
 * visit. The current visit is persisted for the next load on first read, so
 * the "since last visit" comparison stays stable for this session.
 */
export function useLastVisit(): number | null {
  return useSyncExternalStore(emptySubscribe, getSnapshot, getServerSnapshot)
}
