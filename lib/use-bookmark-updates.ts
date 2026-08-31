"use client"

import { useEffect, useRef } from "react"
import { formatRepoName, repoCompareKey } from "@/lib/github-url"
import type { ReleasesPage, SavedRepo, UnseenRelease } from "@/lib/types"

const POLL_MS = 5 * 60 * 1000
const STAGGER_MS = 200
const CHECK_PER_PAGE = 8

function publishedReleases(page: ReleasesPage) {
  return page.releases.filter((release) => !release.isDraft)
}

function unseenFrom(
  releases: ReleasesPage["releases"],
  lastSeenReleaseId?: number,
): UnseenRelease[] {
  if (lastSeenReleaseId == null) return []
  const next: UnseenRelease[] = []
  for (const release of releases) {
    if (release.id === lastSeenReleaseId) break
    next.push({
      id: release.id,
      tagName: release.tagName,
      name: release.name,
      publishedAt: release.publishedAt ?? release.createdAt,
    })
  }
  return next
}

function showBrowserNotification(title: string, body: string, tag: string) {
  if (typeof window === "undefined" || !("Notification" in window)) return
  if (Notification.permission !== "granted") return
  try {
    const notification = new Notification(title, {
      body,
      tag,
      silent: false,
    })
    notification.onclick = () => {
      window.focus()
      notification.close()
    }
  } catch {
    // Some browsers throw if the document is not visible enough.
  }
}

export function useBookmarkUpdates({
  repos,
  notifyEnabled,
  patch,
}: {
  repos: SavedRepo[]
  notifyEnabled: boolean
  patch: (owner: string, repo: string, update: Partial<SavedRepo>) => void
}) {
  const reposRef = useRef(repos)
  reposRef.current = repos
  const patchRef = useRef(patch)
  patchRef.current = patch
  const notifyRef = useRef(notifyEnabled)
  notifyRef.current = notifyEnabled

  useEffect(() => {
    const unread = repos.reduce(
      (sum, item) => sum + Math.max(0, item.unreadCount ?? 0),
      0,
    )
    const base = "Releases"
    document.title = unread > 0 ? `(${unread}) ${base}` : base
    return () => {
      document.title = base
    }
  }, [repos])

  useEffect(() => {
    if (repos.length === 0) return

    let cancelled = false

    async function refreshOne(saved: SavedRepo) {
      try {
        const response = await fetch(
          `/api/releases?repo=${encodeURIComponent(formatRepoName(saved))}&per_page=${CHECK_PER_PAGE}`,
        )
        if (!response.ok) return
        const page = (await response.json()) as ReleasesPage
        const releases = publishedReleases(page)
        const latest = releases[0]
        if (!latest || cancelled) return

        const current = reposRef.current.find(
          (item) => repoCompareKey(item) === repoCompareKey(saved),
        )
        if (!current) return

        if (current.lastSeenReleaseId == null) {
          patchRef.current(saved.owner, saved.repo, {
            lastSeenReleaseId: latest.id,
            lastNotifiedReleaseId: latest.id,
            latestReleaseId: latest.id,
            latestTagName: latest.tagName,
            latestName: latest.name,
            unreadCount: 0,
            unseenReleases: [],
          })
          return
        }

        const unseenReleases = unseenFrom(releases, current.lastSeenReleaseId)
        const unreadCount = unseenReleases.length
        const alreadyNotified = current.lastNotifiedReleaseId === latest.id

        patchRef.current(saved.owner, saved.repo, {
          latestReleaseId: latest.id,
          latestTagName: latest.tagName,
          latestName: latest.name,
          unreadCount,
          unseenReleases,
        })

        if (notifyRef.current && unreadCount > 0 && !alreadyNotified) {
          const title = latest.name?.trim() || latest.tagName
          const repoName = formatRepoName(saved)
          showBrowserNotification(
            `${repoName} ${latest.tagName}`,
            unreadCount === 1
              ? title
              : `${unreadCount} new releases · ${title}`,
            `releases:${repoCompareKey(saved)}:${latest.id}`,
          )
          patchRef.current(saved.owner, saved.repo, {
            lastNotifiedReleaseId: latest.id,
          })
        }
      } catch {
        // Offline / aborted — keep the last snapshot.
      }
    }

    async function refreshAll() {
      if (document.visibilityState === "hidden") return
      const snapshot = reposRef.current
      for (const saved of snapshot) {
        if (cancelled) return
        await refreshOne(saved)
        await new Promise((resolve) => setTimeout(resolve, STAGGER_MS))
      }
    }

    void refreshAll()
    const interval = window.setInterval(() => {
      void refreshAll()
    }, POLL_MS)

    function onVisibility() {
      if (document.visibilityState === "visible") void refreshAll()
    }
    document.addEventListener("visibilitychange", onVisibility)

    return () => {
      cancelled = true
      window.clearInterval(interval)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [repos.map((item) => repoCompareKey(item)).join(",")])
}
